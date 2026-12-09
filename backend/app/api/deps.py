from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import ADMIN_EMAILS, DEFAULT_ORG_ID
from app.services.supabase import db, set_request_token, supabase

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
    return profile


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    return user


def assert_invoice_access(user: dict, invoice: dict) -> None:
    if not invoice or invoice.get("organization_id") != user["organization_id"]:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if user.get("role") != "admin" and invoice.get("user_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Invoice not found")


def _ensure_profile(user) -> dict:
    email = (getattr(user, "email", None) or "").lower()
    wanted_role = "admin" if email in ADMIN_EMAILS else None
    try:
        existing = db().table("profiles").select("*").eq("id", user.id).limit(1).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Profiles are unavailable. In the Supabase SQL editor, grant anon and authenticated access to public tables, then reload.",
        ) from exc

    if not existing.data:
        profile = {
            "id": user.id,
            "organization_id": DEFAULT_ORG_ID,
            "role": "employee",
            "email": email,
        }
        try:
            db().table("profiles").insert(profile).execute()
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail="Could not create a profile. Run the grants at the bottom of backend/app/db/schema.sql.",
            ) from exc
        return profile

    profile = existing.data[0]
    if wanted_role == "admin" and profile.get("role") != "admin":
        db().table("profiles").update({"role": "admin", "email": email}).eq("id", user.id).execute()
        profile["role"] = "admin"
        profile["email"] = email
    return profile
