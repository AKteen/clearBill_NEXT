import hashlib

from app.services.supabase import db


def file_hash(file_bytes: bytes) -> str:
    return hashlib.sha256(file_bytes).hexdigest()


def find_exact(digest: str) -> dict | None:
    response = (
        db().table("documents")
        .select("id, original_filename, status")
        .eq("file_hash", digest)
        .limit(1)
        .execute()
    )
    rows = response.data or []
    return rows[0] if rows else None


def find_near(org_id: str, vendor: str | None, amount: float | None, invoice_date: str | None, exclude_id: str) -> dict | None:
    if not vendor or amount is None or not invoice_date:
        return None
    response = (
        db().table("documents")
        .select("id, extracted_data")
        .eq("organization_id", org_id)
        .neq("id", exclude_id)
        .ilike("extracted_data->>vendor_name", vendor)
        .eq("extracted_data->>date", invoice_date)
        .limit(20)
        .execute()
    )
    for row in response.data or []:
        extracted = row.get("extracted_data") or {}
        try:
            other = float(extracted.get("amount_total"))
        except (TypeError, ValueError):
            continue
        if abs(other - float(amount)) < 0.01:
            return {"matched_invoice_id": row["id"], "similarity": 1.0}
    return None
