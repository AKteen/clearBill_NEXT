import hashlib

from app.agents.checks import check_result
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


def exact_duplicate_result() -> dict:
    return check_result(
        "exact_duplicate",
        "pass",
        "File hash is unique. Exact duplicates are rejected at upload.",
    )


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


def near_duplicate_result(org_id: str, vendor: str | None, amount: float | None, invoice_date: str | None, exclude_id: str) -> tuple[dict, dict | None]:
    if not vendor or amount is None or not invoice_date:
        result = check_result(
            "near_duplicate",
            "insufficient_data",
            "Vendor, amount, or date is missing, so the near-duplicate rule cannot run.",
        )
        return result, None
    match = find_near(org_id, vendor, amount, invoice_date, exclude_id)
    if match:
        result = check_result(
            "near_duplicate",
            "flag",
            "Same vendor, date, and amount as an existing invoice.",
            evidence=match,
            record_ids=[match["matched_invoice_id"]],
            score=match["similarity"],
        )
        return result, match
    return check_result("near_duplicate", "pass", "No invoice matched the same vendor, date, and amount."), None
