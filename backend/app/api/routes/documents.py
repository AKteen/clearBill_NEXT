from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from app.api.deps import assert_invoice_access, require_member
from app.services.cloudinary import download_stored
from app.services.supabase import db

router = APIRouter()

DOCUMENT_COLUMNS = (
    "id, user_id, organization_id, original_filename, file_type, file_hash, cloudinary_url, "
    "cloudinary_public_id, cloudinary_resource_type, "
    "extracted_data, groq_response, audit_result, is_compliant, compliance_score, status, "
    "created_at, reviewed_by, reviewed_at, admin_notes, ai_recommendation, admin_overrode_ai, "
    "extraction_confidence, agent_trace, amount_original, currency, amount_usd"
)
DOCUMENT_COLUMNS_LEGACY = DOCUMENT_COLUMNS.replace(
    "cloudinary_public_id, cloudinary_resource_type, ",
    "",
)

FILE_TYPES = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "bmp": "image/bmp",
    "tiff": "image/tiff",
}


def _missing_cloudinary_columns(exc: Exception) -> bool:
    text = str(exc).lower()
    return "cloudinary_public_id" in text or "cloudinary_resource_type" in text


def _select_documents(columns: str):
    return db().table("documents").select(columns)


def _scoped(user: dict, columns: str = DOCUMENT_COLUMNS):
    query = _select_documents(columns).eq("organization_id", user["organization_id"])
    if user.get("role") != "admin":
        query = query.eq("user_id", user["id"])
    return query


def _employee_reasoning(invoice: dict) -> str:
    audit = invoice.get("audit_result") or {}
    if audit.get("not_invoice"):
        return "The uploaded file is not an invoice, so the audit stopped."
    stored = audit.get("reasoning") or ""
    if stored == "Audit could not finish. A reviewer needs to read the file.":
        return "The audit could not finish. An admin will review the file."
    if stored == "The audit queue is unavailable. The file is saved for review.":
        return "The audit queue is unavailable. An admin will review the file."
    status = invoice.get("status")
    if status == "processing":
        return "Your invoice is still being reviewed."
    if status == "approved":
        return "An admin approved this invoice."
    if status == "rejected":
        return "An admin rejected this invoice."
    if status == "flagged":
        return "An admin flagged this invoice for follow-up."
    return "Your invoice is waiting for an admin decision."


def _for_viewer(invoice: dict, user: dict) -> dict:
    if user.get("role") == "admin":
        return invoice
    visible = dict(invoice)
    visible.pop("groq_response", None)
    visible.pop("agent_trace", None)
    visible.pop("extraction_confidence", None)
    visible.pop("audit_events", None)
    visible["audit_result"] = {
        "reasoning": _employee_reasoning(invoice),
        "not_invoice": bool((invoice.get("audit_result") or {}).get("not_invoice")),
    }
    return visible


def _safe_filename(name: str | None, file_type: str) -> str:
    cleaned = (name or "invoice").replace('"', "").replace("\\", "_").replace("/", "_").strip()
    if not cleaned:
        cleaned = "invoice"
    suffix = f".{file_type}" if file_type else ""
    if suffix and not cleaned.lower().endswith(suffix):
        cleaned = f"{cleaned}{suffix}"
    return cleaned


@router.get("/documents")
def get_documents(user: dict = Depends(require_member)):
    try:
        response = _scoped(user).order("created_at", desc=True).execute()
    except Exception as exc:
        if not _missing_cloudinary_columns(exc):
            raise
        response = _scoped(user, DOCUMENT_COLUMNS_LEGACY).order("created_at", desc=True).execute()
    rows = [_for_viewer(row, user) for row in (response.data or [])]
    return {"success": True, "data": rows}


@router.get("/documents/{document_id}/file")
def get_document_file(document_id: str, user: dict = Depends(require_member)):
    columns = "id, user_id, organization_id, original_filename, file_type, cloudinary_url, cloudinary_public_id, cloudinary_resource_type"
    try:
        response = db().table("documents").select(columns).eq("id", document_id).limit(1).execute()
    except Exception as exc:
        if not _missing_cloudinary_columns(exc):
            raise
        response = (
            db()
            .table("documents")
            .select("id, user_id, organization_id, original_filename, file_type, cloudinary_url")
            .eq("id", document_id)
            .limit(1)
            .execute()
        )
    invoice = (response.data or [None])[0]
    assert_invoice_access(user, invoice)
    if not invoice.get("cloudinary_url") and not invoice.get("cloudinary_public_id"):
        raise HTTPException(status_code=404, detail="Invoice file not found")
    try:
        content = download_stored(invoice)
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not open the invoice file") from exc
    file_type = (invoice.get("file_type") or "").lower()
    filename = _safe_filename(invoice.get("original_filename"), file_type)
    media_type = FILE_TYPES.get(file_type, "application/octet-stream")
    ascii_name = filename.encode("ascii", "ignore").decode("ascii") or f"invoice.{file_type or 'bin'}"
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f"inline; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=60",
        },
    )


@router.get("/documents/{document_id}")
def get_document(document_id: str, user: dict = Depends(require_member)):
    try:
        response = db().table("documents").select(DOCUMENT_COLUMNS).eq("id", document_id).limit(1).execute()
    except Exception as exc:
        if not _missing_cloudinary_columns(exc):
            raise
        response = db().table("documents").select(DOCUMENT_COLUMNS_LEGACY).eq("id", document_id).limit(1).execute()
    invoice = (response.data or [None])[0]
    assert_invoice_access(user, invoice)
    if user.get("role") == "admin":
        events = (
            db().table("audit_events")
            .select("*")
            .eq("invoice_id", document_id)
            .order("created_at", desc=True)
            .execute()
        )
        invoice["audit_events"] = events.data or []
    return {"success": True, "data": _for_viewer(invoice, user)}
