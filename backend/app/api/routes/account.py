from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.deps import get_current_user, require_admin
from app.config import ADMIN_EMAILS, SUPABASE_KEY, SUPABASE_URL
from app.services import membership
from app.services.supabase import supabase
from supabase import create_client

router = APIRouter()


class RegisterBody(BaseModel):
    full_name: str = Field(min_length=1, max_length=80)
    email: str
    password: str = Field(min_length=8)
    join_code: str = Field(min_length=4, max_length=16)


class NameBody(BaseModel):
    full_name: str = Field(min_length=1, max_length=80)


class PasswordBody(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


class JoinBody(BaseModel):
    join_code: str = Field(min_length=4, max_length=16)


def _clean_name(value: str) -> str:
    name = value.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Enter a name")
    return name


@router.post("/register")
def register(body: RegisterBody):
    email = body.email.strip().lower()
    full_name = _clean_name(body.full_name)
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Enter a valid email address")
    # This route does not verify email ownership, so it must never create an admin.
    if email in ADMIN_EMAILS:
        raise HTTPException(status_code=403, detail="This email cannot be used to sign up here")
    organization_id = membership.org_for_code(body.join_code.strip().upper())
    try:
        created = supabase.auth.admin.create_user({
            "email": email,
            "password": body.password,
            "email_confirm": True,
            "user_metadata": {"full_name": full_name},
            "app_metadata": {"membership_status": "pending"},
        })
    except Exception as exc:
        text = str(exc).lower()
        if "already" in text or "registered" in text:
            raise HTTPException(status_code=409, detail="An account with this email already exists") from exc
        raise HTTPException(status_code=400, detail="Could not create the account") from exc
    user = getattr(created, "user", None)
    if not user:
        raise HTTPException(status_code=400, detail="Could not create the account")
    membership.save_profile({
        "id": user.id,
        "organization_id": organization_id,
        "role": "employee",
        "email": email,
        "full_name": full_name,
        "membership_status": "pending",
    })
    membership.ensure_request(user.id, organization_id)
    return {"success": True, "data": {"membership_status": "pending"}}


@router.patch("/me")
def update_name(body: NameBody, user: dict = Depends(get_current_user)):
    full_name = _clean_name(body.full_name)
    try:
        membership.update_profile(user["id"], {"full_name": full_name})
        supabase.auth.admin.update_user_by_id(user["id"], {"user_metadata": {"full_name": full_name}})
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not save the name") from exc
    return {"success": True, "data": {"full_name": full_name}}


@router.post("/me/password")
def change_password(body: PasswordBody, user: dict = Depends(get_current_user)):
    email = user.get("_email")
    if not email:
        raise HTTPException(status_code=400, detail="Could not verify the current password")
    checker = create_client(SUPABASE_URL, SUPABASE_KEY)
    try:
        signed = checker.auth.sign_in_with_password({"email": email, "password": body.current_password})
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Current password is incorrect") from exc
    if not getattr(signed, "user", None):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    try:
        supabase.auth.admin.update_user_by_id(user["id"], {"password": body.new_password})
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not change the password") from exc
    return {"success": True}


@router.get("/join/status")
def join_status(user: dict = Depends(get_current_user)):
    status = user["membership_status"]
    return {"success": True, "data": {"membership_status": status, "request_status": status}}


@router.post("/join/request")
def request_join(body: JoinBody, user: dict = Depends(get_current_user)):
    if user["membership_status"] == "approved":
        raise HTTPException(status_code=400, detail="This account is already approved")
    if user["membership_status"] == "pending":
        raise HTTPException(status_code=409, detail="A join request is already waiting for approval")
    organization_id = membership.org_for_code(body.join_code.strip().upper())
    membership.update_profile(user["id"], {"organization_id": organization_id})
    membership.save_status(user["id"], "pending")
    membership.ensure_request(user["id"], organization_id)
    return {"success": True, "data": {"membership_status": "pending"}}


@router.get("/organization")
def organization(user: dict = Depends(require_admin)):
    row = membership.get_organization(user["organization_id"])
    if not row:
        raise HTTPException(status_code=404, detail="Organization not found")
    return {"success": True, "data": row}


@router.get("/join-requests")
def list_join_requests(user: dict = Depends(require_admin)):
    return {
        "success": True,
        "data": [
            {
                "id": row["id"],
                "full_name": row.get("full_name") or "Employee",
                "created_at": row.get("created_at"),
            }
            for row in membership.pending_requests(user["organization_id"])
        ],
    }


@router.post("/join-requests/{request_id}/approve")
def approve_join(request_id: str, user: dict = Depends(require_admin)):
    return _decide_join(request_id, user, "approved")


@router.post("/join-requests/{request_id}/reject")
def reject_join(request_id: str, user: dict = Depends(require_admin)):
    return _decide_join(request_id, user, "rejected")


def _decide_join(request_id: str, user: dict, status: str) -> dict:
    pending = membership.pending_requests(user["organization_id"])
    request = next((row for row in pending if row["id"] == request_id), None)
    if not request:
        raise HTTPException(status_code=404, detail="Join request not found")
    membership.save_status(request["user_id"], status)
    membership.close_request(request_id, status)
    return {"success": True, "data": {"status": status}}
