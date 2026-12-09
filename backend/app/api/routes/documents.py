from fastapi import APIRouter, Depends

from app.api.deps import assert_invoice_access, get_current_user
from app.services.supabase import db

router = APIRouter()


def _scoped(user: dict):
    query = db().table("documents").select("*").eq("organization_id", user["organization_id"])
    if user.get("role") != "admin":
        query = query.eq("user_id", user["id"])
    return query


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {
        "success": True,
        "data": {
            "id": user["id"],
            "email": user.get("email"),
            "role": user.get("role"),
            "organization_id": user.get("organization_id"),
        },
    }


@router.get("/documents")
def get_documents(user: dict = Depends(get_current_user)):
    response = _scoped(user).order("created_at", desc=True).execute()
    return {"success": True, "data": response.data or []}


@router.get("/documents/{document_id}")
def get_document(document_id: str, user: dict = Depends(get_current_user)):
    response = db().table("documents").select("*").eq("id", document_id).limit(1).execute()
    invoice = (response.data or [None])[0]
    assert_invoice_access(user, invoice)
    return {"success": True, "data": invoice}
