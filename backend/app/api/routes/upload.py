import redis
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse

from app.agents.duplicate import file_hash, find_exact
from app.api.deps import require_member
from app.config import ALLOWED_EXTENSIONS, MAX_FILE_SIZE
from app.services.cache import allow_upload
from app.services.cloudinary import upload_file
from app.services.events import log_event
from app.services.supabase import db
from app.workers.tasks import process_invoice

router = APIRouter()


def _file_type(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in (filename or "") else ""


@router.post("/upload")
async def upload_invoice(
    file: UploadFile = File(...),
    user: dict = Depends(require_member),
):
    file_bytes = await file.read()
    file_type = _file_type(file.filename or "")
    if file_type not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type '{file_type}' not allowed")
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File size exceeds 10MB limit")

    try:
        if not allow_upload(user["id"]):
            raise HTTPException(status_code=429, detail="Upload limit reached for this hour")
    except redis.RedisError:
        raise HTTPException(status_code=503, detail="Upload queue is unavailable")

    digest = file_hash(file_bytes)
    existing = find_exact(digest)
    if existing:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "Duplicate invoice — already processed",
                "duplicate_id": existing["id"],
            },
        )

    stored = upload_file(file_bytes, file.filename or "invoice")
    record = {
        "user_id": user["id"],
        "organization_id": user["organization_id"],
        "original_filename": file.filename,
        "file_type": file_type,
        "file_hash": digest,
        "cloudinary_url": stored["url"],
        "cloudinary_public_id": stored["public_id"],
        "cloudinary_resource_type": stored["resource_type"],
        "extracted_data": {},
        "audit_result": {},
        "is_compliant": False,
        "compliance_score": 0,
        "status": "processing",
    }
    try:
        saved = db().table("documents").insert(record).execute()
    except Exception as exc:
        text = str(exc).lower()
        if "cloudinary_public_id" in text or "cloudinary_resource_type" in text:
            record.pop("cloudinary_public_id", None)
            record.pop("cloudinary_resource_type", None)
            try:
                saved = db().table("documents").insert(record).execute()
            except Exception as retry_exc:
                raise HTTPException(status_code=400, detail="Could not store invoice") from retry_exc
        elif "duplicate" in text or "23505" in text:
            existing = find_exact(digest)
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Duplicate invoice — already processed",
                    "duplicate_id": existing["id"] if existing else None,
                },
            ) from exc
        else:
            raise HTTPException(status_code=400, detail="Could not store invoice") from exc
    invoice = (saved.data or [None])[0]
    if not invoice:
        raise HTTPException(status_code=400, detail="Could not store invoice")

    log_event(invoice["id"], user["id"], "uploaded", {"filename": file.filename})
    try:
        process_invoice.delay(invoice["id"], user.get("_access_token"))
    except Exception as exc:
        db().table("documents").update({
            "status": "needs_review",
            "ai_recommendation": "review",
            "audit_result": {
                "violations": [],
                "signals": [],
                "reasoning": "The audit queue is unavailable. The file is saved for review.",
                "low_confidence": True,
            },
        }).eq("id", invoice["id"]).execute()
        raise HTTPException(status_code=503, detail="Audit queue is unavailable") from exc
    return JSONResponse(
        status_code=202,
        content={
            "success": True,
            "invoice_id": invoice["id"],
            "status": "processing",
        },
    )
