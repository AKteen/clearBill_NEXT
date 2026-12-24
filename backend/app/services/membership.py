"""Organization membership.

All reads and writes here use the service-role client. Status lives in
profiles.membership_status, with a copy in auth app_metadata, which only the
service role can change. Never read status from user_metadata: users can edit it.

Until backend/app/db/apply_once.sql has run, the new columns and table are
missing and the app_metadata copy is used on its own.
"""

from datetime import datetime, timezone

from fastapi import HTTPException

from app.config import DEFAULT_JOIN_CODE, DEFAULT_ORG_ID
from app.services.supabase import supabase

STATUSES = ("pending", "approved", "rejected")
NEW_PROFILE_COLUMNS = ("full_name", "membership_status")

# Accounts older than the join flow stay approved. apply_once.sql uses the same time.
JOIN_FLOW_STARTED = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)

# Postgres undefined column, PostgREST unknown column, PostgREST unknown table.
MISSING_SCHEMA_CODES = {"42703", "PGRST204", "PGRST205"}


def missing_schema(exc: Exception) -> bool:
    return getattr(exc, "code", None) in MISSING_SCHEMA_CODES


def status_for(user, profile: dict | None) -> str:
    profile = profile or {}
    if profile.get("role") == "admin":
        return "approved"
    if profile.get("membership_status") in STATUSES:
        return profile["membership_status"]
    saved = (getattr(user, "app_metadata", None) or {}).get("membership_status")
    if saved in STATUSES:
        return saved
    created = _as_datetime(getattr(user, "created_at", None))
    return "approved" if created and created < JOIN_FLOW_STARTED else "pending"


def get_profile(user_id: str) -> dict | None:
    rows = supabase.table("profiles").select("*").eq("id", user_id).limit(1).execute().data
    return (rows or [None])[0]


def save_profile(profile: dict) -> None:
    """Insert or update a full profile row."""
    _write(profile, lambda row: supabase.table("profiles").upsert(row).execute())


def update_profile(user_id: str, changes: dict) -> None:
    _write(changes, lambda row: supabase.table("profiles").update(row).eq("id", user_id).execute())


def _write(row: dict, send) -> None:
    try:
        send(row)
    except Exception as exc:
        if not missing_schema(exc):
            raise
        older = {key: value for key, value in row.items() if key not in NEW_PROFILE_COLUMNS}
        if older:
            send(older)


def save_status(user_id: str, status: str) -> None:
    supabase.auth.admin.update_user_by_id(user_id, {"app_metadata": {"membership_status": status}})
    update_profile(user_id, {"membership_status": status})


def org_for_code(join_code: str) -> str:
    try:
        rows = supabase.table("organizations").select("id").eq("join_code", join_code).limit(1).execute().data
        if rows:
            return rows[0]["id"]
    except Exception as exc:
        if not missing_schema(exc):
            raise
        if join_code == DEFAULT_JOIN_CODE:
            return DEFAULT_ORG_ID
    raise HTTPException(status_code=400, detail="Organization join code was not found")


def get_organization(organization_id: str) -> dict | None:
    try:
        rows = supabase.table("organizations").select("id, name, join_code").eq("id", organization_id).limit(1).execute().data
    except Exception as exc:
        if not missing_schema(exc):
            raise
        rows = supabase.table("organizations").select("id, name").eq("id", organization_id).limit(1).execute().data
        if rows and organization_id == DEFAULT_ORG_ID:
            rows[0]["join_code"] = DEFAULT_JOIN_CODE
    return (rows or [None])[0]


def ensure_request(user_id: str, organization_id: str) -> None:
    """Make sure one pending request exists for this employee and organization."""
    try:
        existing = (
            supabase.table("join_requests")
            .select("id")
            .eq("user_id", user_id)
            .eq("organization_id", organization_id)
            .eq("status", "pending")
            .limit(1)
            .execute()
        )
        if not existing.data:
            supabase.table("join_requests").insert({
                "user_id": user_id,
                "organization_id": organization_id,
                "status": "pending",
            }).execute()
    except Exception as exc:
        if not missing_schema(exc):
            raise


def pending_requests(organization_id: str) -> list[dict]:
    try:
        rows = (
            supabase.table("join_requests")
            .select("id, user_id, created_at")
            .eq("organization_id", organization_id)
            .eq("status", "pending")
            .order("created_at")
            .execute()
        ).data or []
    except Exception as exc:
        if not missing_schema(exc):
            raise
        return _pending_from_accounts(organization_id)
    if not rows:
        return []
    ids = [row["user_id"] for row in rows]
    profiles = supabase.table("profiles").select("id, full_name").in_("id", ids).execute().data or []
    names = {row["id"]: row.get("full_name") for row in profiles}
    return [{**row, "full_name": names.get(row["user_id"])} for row in rows]


def close_request(request_id: str, status: str) -> None:
    try:
        supabase.table("join_requests").update({"status": status}).eq("id", request_id).execute()
    except Exception as exc:
        if not missing_schema(exc):
            raise


def _pending_from_accounts(organization_id: str) -> list[dict]:
    profiles = (
        supabase.table("profiles").select("*").eq("organization_id", organization_id).execute().data or []
    )
    rows = []
    for profile in profiles:
        user = supabase.auth.admin.get_user_by_id(profile["id"]).user
        if status_for(user, profile) != "pending":
            continue
        rows.append({
            "id": profile["id"],
            "user_id": profile["id"],
            "full_name": (user.user_metadata or {}).get("full_name"),
            "created_at": profile.get("created_at"),
        })
    return rows


def _as_datetime(value) -> datetime | None:
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if not isinstance(value, datetime):
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
