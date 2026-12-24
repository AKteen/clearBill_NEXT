from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from typing import Literal

from pydantic import BaseModel

from app.api.deps import assert_invoice_access, require_admin
from app.services.events import log_event
from app.api.routes.documents import DOCUMENT_COLUMNS
from app.services.supabase import db

router = APIRouter()

AGREEMENT = {
    "approved": "approve",
    "rejected": "reject",
    "flagged": "review",
}


class DecisionBody(BaseModel):
    action: Literal["approved", "rejected", "flagged"]
    notes: str = ""


@router.post("/invoices/{invoice_id}/decision")
def decide(invoice_id: str, body: DecisionBody, user: dict = Depends(require_admin)):
    response = db().table("documents").select(DOCUMENT_COLUMNS).eq("id", invoice_id).limit(1).execute()
    invoice = (response.data or [None])[0]
    assert_invoice_access(user, invoice)
    if invoice.get("status") == "processing":
        raise HTTPException(status_code=409, detail="Invoice is still processing")

    recommendation = invoice.get("ai_recommendation")
    overrode = AGREEMENT.get(body.action) != recommendation
    update = {
        "status": body.action,
        "reviewed_by": user["id"],
        "reviewed_at": datetime.now(timezone.utc).isoformat(),
        "admin_notes": body.notes,
        "admin_overrode_ai": overrode,
        "is_compliant": body.action == "approved",
    }
    db().table("documents").update(update).eq("id", invoice_id).execute()
    log_event(invoice_id, user["id"], body.action, {
        "notes": body.notes,
        "ai_recommendation": recommendation,
        "admin_overrode_ai": overrode,
    })
    updated = db().table("documents").select(DOCUMENT_COLUMNS).eq("id", invoice_id).limit(1).execute()
    return {"success": True, "data": (updated.data or [update])[0]}
