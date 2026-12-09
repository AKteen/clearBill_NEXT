from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.deps import get_current_user, require_admin
from app.services.cache import cache_delete
from app.services.supabase import db

router = APIRouter()


class PolicyUpdate(BaseModel):
    category: str | None = None
    max_amount: float | None = None
    currency: str | None = None
    receipt_required: bool | None = None
    blocked_vendors: list[str] | None = None
    date_window_days: int | None = None
    enabled: bool | None = None


@router.get("/policies")
def list_policies(user: dict = Depends(get_current_user)):
    response = (
        db().table("policies")
        .select("*")
        .eq("organization_id", user["organization_id"])
        .order("id")
        .execute()
    )
    return {"success": True, "data": response.data or []}


@router.put("/policies/{policy_id}")
def update_policy(policy_id: int, body: PolicyUpdate, user: dict = Depends(require_admin)):
    existing = (
        db().table("policies")
        .select("*")
        .eq("id", policy_id)
        .eq("organization_id", user["organization_id"])
        .limit(1)
        .execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="Policy not found")
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        return {"success": True, "data": existing.data[0]}
    db().table("policies").update(changes).eq("id", policy_id).execute()
    cache_delete(f"policies:{user['organization_id']}")
    updated = db().table("policies").select("*").eq("id", policy_id).limit(1).execute()
    return {"success": True, "data": (updated.data or [None])[0]}
