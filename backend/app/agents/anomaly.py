from datetime import datetime, timezone

from app.agents.checks import check_result
from app.agents.numbers import safe_float
from app.services.fx import to_usd
from app.services.supabase import db

MIN_AMOUNT_SAMPLE = 5
ROUND_TOTALS = {1000.0, 5000.0, 10000.0}
GENERIC_VENDORS = ("services inc", "consulting llc", "company", "vendor", "supplier")
PLACEHOLDER_NUMBERS = {"inv-001", "inv-1", "invoice", "n/a", "na", "test", "0001"}


def check_anomalies(data: dict, org_id: str, invoice_id: str) -> dict:
    signals = []
    amount = safe_float(data.get("amount_total"))
    if amount is not None and float(amount) in ROUND_TOTALS:
        signals.append(_signal("round_total", f"Total amount is exactly {amount:g}", "low"))

    items = [item for item in (data.get("line_items") or []) if isinstance(item, dict)]
    if amount is not None and amount >= 1000 and not items:
        signals.append(_signal("missing_line_items", "Large total has no line items", "medium"))

    vendor = (data.get("vendor_name") or "").strip().lower()
    if vendor and any(vendor == name or vendor.startswith(name) for name in GENERIC_VENDORS):
        signals.append(_signal("generic_vendor", f"Vendor name '{data.get('vendor_name')}' is generic", "low"))

    number = (data.get("invoice_number") or "").strip().lower()
    if number and number in PLACEHOLDER_NUMBERS:
        signals.append(_signal("placeholder_number", f"Invoice number '{data.get('invoice_number')}' looks like a placeholder", "low"))

    for item in items:
        quantity = safe_float(item.get("quantity"))
        if quantity is not None and (quantity < 0 or quantity > 100):
            signals.append(_signal("quantity_outlier", f"Line item quantity {quantity:g} is outside the usual range", "medium"))
            break

    invoice_date = _parse_date(data.get("date"))
    if data.get("date") and invoice_date is None:
        signals.append(_signal("impossible_date", "Invoice date is not a real calendar date", "medium"))
    elif invoice_date and invoice_date > datetime.now(timezone.utc).date():
        signals.append(_signal("future_date", "Invoice date is in the future", "medium"))

    amount_check = _amount_baseline(data, org_id, invoice_id, amount)
    if amount_check["status"] == "flag":
        signals.append(_signal("unusual_amount", amount_check["reason"], "medium"))

    if signals:
        status = "flag"
        reason = "; ".join(item["message"] for item in signals)
    elif amount_check["status"] == "insufficient_data":
        status = "insufficient_data"
        reason = amount_check["reason"]
    else:
        status = "pass"
        reason = "No rule or statistical anomaly was found."

    result = check_result(
        "anomaly",
        status,
        reason,
        evidence={
            "signals": signals,
            "amount_baseline": amount_check.get("evidence") or {},
        },
        record_ids=amount_check.get("record_ids") or [],
        score=amount_check.get("score"),
    )
    violations = [
        {
            "rule": f"anomaly_{item['type']}",
            "field": "amount_total" if item["type"] in {"round_total", "unusual_amount", "missing_line_items"} else item["type"],
            "message": item["message"],
            "severity": item["severity"],
        }
        for item in signals
    ]
    return {
        "anomalies_found": bool(signals),
        "signals": signals,
        "reasoning": reason,
        "violations": violations,
        "result": result,
        "tokens": 0,
        "outcome": status,
    }


def _amount_baseline(data: dict, org_id: str, invoice_id: str, amount: float | None) -> dict:
    if amount is None:
        return {
            "status": "insufficient_data",
            "reason": "Amount is missing, so it cannot be compared with prior invoices.",
            "evidence": {},
            "record_ids": [],
            "score": None,
        }
    amount_usd = to_usd(amount, data.get("currency"))
    if amount_usd is None:
        return {
            "status": "insufficient_data",
            "reason": "Currency is unknown, so the amount cannot be compared with prior invoices.",
            "evidence": {},
            "record_ids": [],
            "score": None,
        }
    response = (
        db().table("documents")
        .select("id, amount_usd")
        .eq("organization_id", org_id)
        .neq("id", invoice_id)
        .execute()
    )
    sample = []
    record_ids = []
    for row in response.data or []:
        value = safe_float(row.get("amount_usd"))
        if value is None:
            continue
        sample.append(value)
        record_ids.append(row["id"])
    if len(sample) < MIN_AMOUNT_SAMPLE:
        return {
            "status": "insufficient_data",
            "reason": f"Only {len(sample)} prior amounts are available. At least {MIN_AMOUNT_SAMPLE} are required.",
            "evidence": {"sample_size": len(sample), "amount_usd": amount_usd},
            "record_ids": [],
            "score": None,
        }
    ordered = sorted(sample)
    median = ordered[len(ordered) // 2]
    unusual = median > 0 and amount_usd > median * 3
    return {
        "status": "flag" if unusual else "pass",
        "reason": (
            f"Amount {amount_usd:g} USD is more than three times the median prior amount {median:g} USD."
            if unusual
            else f"Amount {amount_usd:g} USD is within three times the median prior amount {median:g} USD."
        ),
        "evidence": {"sample_size": len(sample), "median_usd": median, "amount_usd": amount_usd},
        "record_ids": record_ids[:10] if unusual else [],
        "score": None,
    }


def _signal(kind: str, message: str, severity: str) -> dict:
    return {"type": kind, "message": message, "severity": severity}


def _parse_date(value):
    if not value:
        return None
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None
