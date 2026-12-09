from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse

from app.api.deps import get_current_user
from app.config import ALLOWED_EXTENSIONS, MAX_FILE_SIZE
from app.services.supabase import db

router = APIRouter()


def _file_type(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in (filename or "") else ""


@router.post("/upload")
async def upload_invoice(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    file_bytes = await file.read()
    file_type = _file_type(file.filename or "")
    if file_type not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type '{file_type}' not allowed")
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File size exceeds 10MB limit")

    record = {
        "user_id": user["id"],
        "organization_id": user["organization_id"],
        "original_filename": file.filename,
        "file_type": file_type,
        "status": "uploaded",
    }
    try:
        saved = db().table("documents").insert(record).execute()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not store invoice") from exc
    invoice = (saved.data or [None])[0]
    if not invoice:
        raise HTTPException(status_code=400, detail="Could not store invoice")
    return JSONResponse(
        status_code=201,
        content={"success": True, "invoice_id": invoice["id"], "status": "uploaded"},
    )
