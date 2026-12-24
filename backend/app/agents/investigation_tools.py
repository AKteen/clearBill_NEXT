from datetime import datetime, timedelta, timezone

from app.agents.numbers import safe_float
from app.agents.policy import load_policies
from app.config import MIN_HISTORY_SAMPLE
from app.services.supabase import db


def historical_spending_analysis(ctx: dict, dimension: str) -> dict:
    if dimension not in {"employee", "vendor", "category"}:
        return {"data_status": "error", "reason": "dimension must be employee, vendor, or category"}
    if dimension == "category" and not _category(ctx["extracted"]):
        return {"data_status": "insufficient_data", "reason": "Invoice category could not be determined from the extracted text."}

    rows = _org_invoices(ctx["org_id"], ctx["invoice_id"])
    if dimension == "employee":
        rows = [row for row in rows if row.get("user_id") == ctx["user_id"]]
    elif dimension == "vendor":
        vendor = (ctx["extracted"].get("vendor_name") or "").lower()
        rows = [row for row in rows if vendor and vendor in str((row.get("extracted_data") or {}).get("vendor_name") or "").lower()]
    else:
        category = _category(ctx["extracted"])
        rows = [row for row in rows if _category(row.get("extracted_data") or {}) == category]

    amounts = []
    record_ids = []
    decided = 0
    for row in rows:
        value = safe_float(row.get("amount_usd"))
        if value is None:
            continue
        amounts.append(value)
        record_ids.append(row["id"])
        if row.get("status") in ("approved", "rejected"):
            decided += 1

    if len(amounts) < MIN_HISTORY_SAMPLE:
        return {
            "data_status": "insufficient_data",
            "dimension": dimension,
            "sample_size": len(amounts),
            "decided_count": decided,
            "reason": f"Only {len(amounts)} prior amounts are available. At least {MIN_HISTORY_SAMPLE} are required.",
        }

    ordered = sorted(amounts)
    current = safe_float(ctx["invoice"].get("amount_usd"))
    return {
        "data_status": "ok",
        "dimension": dimension,
        "sample_size": len(amounts),
        "decided_count": decided,
        "median_usd": ordered[len(ordered) // 2],
        "min_usd": ordered[0],
        "max_usd": ordered[-1],
        "current_usd": current,
        "record_ids": record_ids[:10],
    }


def vendor_risk_history(ctx: dict) -> dict:
    vendor = ctx["extracted"].get("vendor_name")
    if not vendor:
        return {"data_status": "insufficient_data", "reason": "Vendor name is missing."}
    rows = [
        row for row in _org_invoices(ctx["org_id"], ctx["invoice_id"])
        if vendor.lower() in str((row.get("extracted_data") or {}).get("vendor_name") or "").lower()
    ]
    decided = [row for row in rows if row.get("status") in ("approved", "rejected")]
    records = [
        {
            "id": row["id"],
            "status": row.get("status"),
            "amount_usd": row.get("amount_usd"),
            "prior_flags": _prior_flags(row),
        }
        for row in rows[:10]
    ]
    if len(decided) < MIN_HISTORY_SAMPLE:
        return {
            "data_status": "insufficient_data",
            "vendor_name": vendor,
            "history_count": len(rows),
            "decided_count": len(decided),
            "records": records,
            "reason": f"Only {len(decided)} decided invoices exist for this vendor. At least {MIN_HISTORY_SAMPLE} are required before counts are reported.",
        }
    rejected = sum(1 for row in decided if row.get("status") == "rejected")
    flagged = sum(1 for row in rows if row.get("status") == "flagged")
    return {
        "data_status": "ok",
        "vendor_name": vendor,
        "history_count": len(rows),
        "decided_count": len(decided),
        "rejected_count": rejected,
        "flagged_count": flagged,
        "records": records,
    }


def related_invoice_investigation(ctx: dict, match_ids: list) -> dict:
    allowed = set(ctx["allowed_match_ids"])
    requested = [str(item) for item in (match_ids or [])]
    if not requested:
        return {"data_status": "error", "reason": "match_ids is required"}
    if any(item not in allowed for item in requested):
        return {"data_status": "error", "reason": "match_ids must come from the Layer 1 similarity results"}

    records = []
    for invoice_id in requested:
        row = _invoice_in_org(ctx["org_id"], invoice_id)
        if not row:
            return {"data_status": "error", "reason": "A matched invoice is outside this organization"}
        extracted = row.get("extracted_data") or {}
        records.append({
            "id": row["id"],
            "user_id": row.get("user_id"),
            "status": row.get("status"),
            "vendor_name": extracted.get("vendor_name"),
            "date": extracted.get("date"),
            "amount_total": extracted.get("amount_total"),
            "amount_usd": row.get("amount_usd"),
            "same_employee": row.get("user_id") == ctx["user_id"],
            "same_vendor": (extracted.get("vendor_name") or "").lower() == (ctx["extracted"].get("vendor_name") or "").lower(),
        })
    return {"data_status": "ok", "records": records}


def employee_expense_pattern_analysis(ctx: dict, window_days: int | None = None) -> dict:
    rows = [row for row in _org_invoices(ctx["org_id"], ctx["invoice_id"]) if row.get("user_id") == ctx["user_id"]]
    if window_days:
        cutoff = datetime.now(timezone.utc) - timedelta(days=int(window_days))
        rows = [row for row in rows if _created(row) and _created(row) >= cutoff]
    if len(rows) < MIN_HISTORY_SAMPLE:
        return {
            "data_status": "insufficient_data",
            "sample_size": len(rows),
            "reason": f"Only {len(rows)} prior invoices exist for this employee. At least {MIN_HISTORY_SAMPLE} are required.",
        }
    totals = {}
    record_ids = []
    for row in rows:
        category = _category(row.get("extracted_data") or {}) or "uncategorized"
        totals[category] = totals.get(category, 0) + (safe_float(row.get("amount_usd")) or 0)
        record_ids.append(row["id"])
    return {
        "data_status": "ok",
        "sample_size": len(rows),
        "totals_usd": totals,
        "record_ids": record_ids[:10],
    }


def supporting_document_comparison(ctx: dict) -> dict:
    return {
        "data_status": "unavailable",
        "reason": "No supporting document is stored for this invoice.",
    }


def policy_context_retrieval(ctx: dict, policy_id: int) -> dict:
    allowed = {int(item) for item in ctx["allowed_policy_ids"]}
    try:
        wanted = int(policy_id)
    except (TypeError, ValueError):
        return {"data_status": "error", "reason": "policy_id must be a cited Layer 1 policy id"}
    if wanted not in allowed:
        return {"data_status": "error", "reason": "policy_id must come from a Layer 1 policy violation"}
    for policy in load_policies(ctx["org_id"]):
        if int(policy["id"]) == wanted:
            return {
                "data_status": "ok",
                "policy": {
                    "id": policy["id"],
                    "category": policy.get("category"),
                    "max_amount": policy.get("max_amount"),
                    "currency": policy.get("currency"),
                    "receipt_required": policy.get("receipt_required"),
                    "blocked_vendors": policy.get("blocked_vendors") or [],
                    "date_window_days": policy.get("date_window_days"),
                },
            }
    return {"data_status": "error", "reason": "Policy was not found in this organization"}


def _org_invoices(org_id: str, exclude_id: str) -> list:
    response = (
        db().table("documents")
        .select("id, user_id, status, amount_usd, extracted_data, audit_result, created_at")
        .eq("organization_id", org_id)
        .neq("id", exclude_id)
        .execute()
    )
    return response.data or []


def _invoice_in_org(org_id: str, invoice_id: str) -> dict | None:
    response = (
        db().table("documents")
        .select("id, user_id, status, amount_usd, extracted_data, organization_id")
        .eq("id", invoice_id)
        .eq("organization_id", org_id)
        .limit(1)
        .execute()
    )
    rows = response.data or []
    return rows[0] if rows else None


def _prior_flags(row: dict) -> list:
    audit = row.get("audit_result") or {}
    validation = audit.get("validation") or []
    return [item.get("check") for item in validation if item.get("status") == "flag"]


def _category(data: dict) -> str | None:
    text = " ".join(
        [str(data.get("vendor_name") or "")]
        + [str(item.get("description") or "") for item in (data.get("line_items") or []) if isinstance(item, dict)]
    ).lower()
    meal_words = ("meal", "lunch", "dinner", "breakfast", "restaurant", "food", "coffee", "catering")
    travel_words = ("flight", "hotel", "uber", "lyft", "taxi", "airfare", "lodging", "train", "mileage", "airline")
    if any(word in text for word in meal_words):
        return "meals"
    if any(word in text for word in travel_words):
        return "travel"
    return None


def _created(row: dict):
    value = row.get("created_at")
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
