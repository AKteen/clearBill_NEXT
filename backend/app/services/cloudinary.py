import time
import uuid
from pathlib import Path
from urllib.parse import unquote, urlparse

import cloudinary
import cloudinary.uploader
import cloudinary.utils
import httpx

from app.config import CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME

cloudinary.config(
    cloud_name=CLOUDINARY_CLOUD_NAME,
    api_key=CLOUDINARY_API_KEY,
    api_secret=CLOUDINARY_API_SECRET,
)


def upload_file(file_bytes: bytes, filename: str, folder: str = "clearbill") -> dict:
    suffix = Path(filename).suffix.lower()
    resource_type = "raw" if suffix == ".pdf" else "image"
    stem = Path(filename).stem or "invoice"
    public_id = f"{uuid.uuid4().hex}_{stem}{suffix}"
    result = cloudinary.uploader.upload(
        file_bytes,
        public_id=public_id,
        folder=folder,
        resource_type=resource_type,
        overwrite=False,
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"],
        "resource_type": result.get("resource_type") or resource_type,
    }


def download_stored(invoice: dict) -> bytes:
    public_id = invoice.get("cloudinary_public_id")
    resource_type = invoice.get("cloudinary_resource_type")
    if not public_id:
        parsed = _from_url(invoice.get("cloudinary_url") or "")
        if not parsed:
            raise ValueError("Invoice file is missing")
        public_id, resource_type = parsed
    resource_type = resource_type or ("raw" if (invoice.get("file_type") or "").lower() == "pdf" else "image")
    file_type = (invoice.get("file_type") or "").lower()
    download_format = "" if resource_type == "raw" else file_type
    signed = cloudinary.utils.private_download_url(
        public_id,
        download_format,
        resource_type=resource_type,
        type="upload",
        expires_at=int(time.time()) + 120,
    )
    response = httpx.get(signed, timeout=30, follow_redirects=True)
    response.raise_for_status()
    return response.content


def download_file(url: str) -> bytes:
    return download_stored({"cloudinary_url": url})


def _from_url(url: str) -> tuple[str, str] | None:
    path = unquote(urlparse(url).path).strip("/")
    parts = path.split("/")
    if "upload" not in parts:
        return None
    index = parts.index("upload")
    resource_type = parts[index - 1] if index >= 1 else "image"
    rest = parts[index + 1 :]
    if rest and rest[0].startswith("v") and rest[0][1:].isdigit():
        rest = rest[1:]
    if not rest:
        return None
    return "/".join(rest), resource_type
