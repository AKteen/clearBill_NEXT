from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import ADMIN_EMAILS, DEFAULT_ORG_ID
from app.services import membership
from app.services.supabase import set_request_token, supabase

security = HTTPBearer(auto_error=True)


def get_current_user(creds: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    try:
        result = supabase.auth.get_user(creds.credentials)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid session")
    user = getattr(result, "user", None)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid session")
    set_request_token(creds.credentials)
    profile = _ensure_profile(user)
    profile["_access_token"] = creds.credentials
    profile["_email"] = (getattr(user, "email", None) or "").lower()
    return profile


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    return user


def require_member(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") == "admin":
        return user
    if user.get("membership_status") != "approved":
        raise HTTPException(status_code=403, detail="Waiting for admin approval")
    return user


def assert_invoice_access(user: dict, invoice: dict) -> None:
    if not invoice or invoice.get("organization_id") != user["organization_id"]:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if user.get("role") != "admin" and invoice.get("user_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Invoice not found")


def _ensure_profile(user) -> dict:
    email = (getattr(user, "email", None) or "").lower()
    metadata = getattr(user, "user_metadata", None) or {}
    metadata_name = str(metadata.get("full_name") or "").strip() or None
    is_admin = email in ADMIN_EMAILS
    try:
        profile = membership.get_profile(user.id)
        if not profile:
            profile = {
                "id": user.id,
                "organization_id": DEFAULT_ORG_ID,
                "role": "admin" if is_admin else "employee",
                "email": email,
                "full_name": metadata_name,
            }
            profile["membership_status"] = membership.status_for(user, profile)
            membership.save_profile(profile)
        elif is_admin and profile.get("role") != "admin":
            changes = {"role": "admin", "membership_status": "approved"}
            membership.update_profile(user.id, changes)
            profile.update(changes)
        profile["full_name"] = profile.get("full_name") or metadata_name
        profile["membership_status"] = membership.status_for(user, profile)
        if profile["membership_status"] == "pending":
            membership.ensure_request(user.id, profile["organization_id"])
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Could not load the account profile") from exc
    return profile
