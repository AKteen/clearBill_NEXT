from datetime import datetime, timedelta, timezone

from app.agents.checks import check_result
from app.agents.numbers import safe_float
from app.services.cache import POLICY_TTL, cache_get, cache_set
from app.services.fx import to_usd
from app.services.supabase import db

MEAL_WORDS = ("meal", "lunch", "dinner", "breakfast", "restaurant", "food", "coffee", "catering")
TRAVEL_WORDS = ("flight", "hotel", "uber", "lyft", "taxi", "airfare", "lodging", "train", "mileage", "airline")


def load_policies(org_id: str) -> list:
    key = f"policies:{org_id}"
    cached = cache_get(key)
    if isinstance(cached, list):
        return cached
    response = (
        db().table("policies")
        .select("*")
        .eq("organization_id", org_id)
        .eq("enabled", True)
        .order("id")
        .execute()
    )
    rows = response.data or []
    cache_set(key, rows, POLICY_TTL)
    return rows


def _search_text(data: dict) -> str:
    parts = [str(data.get("vendor_name") or "")]
    for item in data.get("line_items") or []:
        if isinstance(item, dict):
            parts.append(str(item.get("description") or ""))
    return " ".join(parts).lower()


def _matches(policy: dict, data: dict, text: str) -> bool:
    category = (policy.get("category") or "").lower()
    if category == "meals":
        return any(word in text for word in MEAL_WORDS)
    if category == "travel":
        return any(word in text for word in TRAVEL_WORDS)
    return True


def _cite(policy: dict, detail: str) -> str:
    return f"Policy #{policy['id']}: {detail}"


def check_policies(data: dict, org_id: str) -> dict:
    policies = load_policies(org_id)
    text = _search_text(data)
    violations = []
    gaps = []
    amount = safe_float(data.get("amount_total"))
    amount_usd = to_usd(amount, data.get("currency")) if amount is not None else None
    general_max = None

    for policy in policies:
        if not _matches(policy, data, text):
            continue
        category = (policy.get("category") or "").lower()
        max_amount = safe_float(policy.get("max_amount"))
        policy_currency = policy.get("currency") or "USD"
        cap_usd = to_usd(max_amount, policy_currency) if max_amount is not None else None
        if category == "general" and cap_usd is not None:
            general_max = cap_usd

        if max_amount is not None and cap_usd is None:
            gaps.append(f"Policy #{policy['id']} uses an unknown currency '{policy_currency}'")
        elif cap_usd is not None and amount_usd is None:
            missing = "an amount" if amount is None else "a known currency"
            gaps.append(f"Policy #{policy['id']} needs {missing}")
        elif cap_usd is not None and amount_usd is not None and amount_usd > cap_usd:
            label = category or "amount"
            violations.append({
                "rule": "policy_amount",
                "policy_id": policy["id"],
                "field": "amount_total",
                "message": _cite(policy, f"{label} > {policy_currency} {max_amount:g}"),
                "severity": "high",
            })

        if policy.get("receipt_required"):
            items = data.get("line_items") or []
            if not items:
                violations.append({
                    "rule": "policy_receipt",
                    "policy_id": policy["id"],
                    "field": "line_items",
                    "message": _cite(policy, "receipt required"),
                    "severity": "medium",
                })

        vendor = (data.get("vendor_name") or "").lower()
        for blocked in policy.get("blocked_vendors") or []:
            if blocked and blocked.lower() in vendor:
                violations.append({
                    "rule": "policy_vendor",
                    "policy_id": policy["id"],
                    "field": "vendor_name",
                    "message": _cite(policy, f"vendor '{data.get('vendor_name')}' is blocked"),
                    "severity": "high",
                })
                break

        window = policy.get("date_window_days")
        invoice_date = _parse_date(data.get("date"))
        if window and not invoice_date:
            gaps.append(f"Policy #{policy['id']} needs a date")
        elif window and invoice_date:
            oldest = datetime.now(timezone.utc).date() - timedelta(days=int(window))
            if invoice_date < oldest:
                violations.append({
                    "rule": "policy_date",
                    "policy_id": policy["id"],
                    "field": "date",
                    "message": _cite(policy, f"invoice older than {window} days"),
                    "severity": "medium",
                })

    if violations:
        status = "flag"
        reason = "; ".join(item["message"] for item in violations)
    elif gaps:
        status = "insufficient_data"
        reason = "; ".join(gaps)
    else:
        status = "pass"
        reason = "Invoice matches the enabled company policies."

    return {
        "violations": violations,
        "amount_usd": amount_usd,
        "general_max": general_max,
        "policies_checked": len(policies),
        "result": check_result(
            "policy",
            status,
            reason,
            evidence={"policies_checked": len(policies), "gaps": gaps},
            record_ids=[item["policy_id"] for item in violations if item.get("policy_id") is not None],
        ),
    }


def _parse_date(value):
    if not value:
        return None
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None
