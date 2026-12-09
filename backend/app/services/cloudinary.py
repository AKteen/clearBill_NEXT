import uuid
from pathlib import Path

import cloudinary
import cloudinary.uploader

from app.config import CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME

cloudinary.config(
    cloud_name=CLOUDINARY_CLOUD_NAME,
    api_key=CLOUDINARY_API_KEY,
    api_secret=CLOUDINARY_API_SECRET,
)


def upload_file(file_bytes: bytes, filename: str, folder: str = "clearbill") -> dict:
    suffix = Path(filename).suffix.lower()
    resource_type = "raw" if suffix == ".pdf" else "image"
    public_id = f"{uuid.uuid4().hex}_{Path(filename).stem}"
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
    }
