from app.services.cache import VENDOR_TTL, cache_get, cache_set
from app.services.supabase import db


def check_vendor(org_id: str, vendor_name: str | None, exclude_id: str) -> dict:
    if not vendor_name:
        return {
            "branch": "missing_vendor",
            "force_anomaly": False,
            "violations": [],
            "vendor_history": {"found": False},
        }

    key = f"vendor:{org_id}:{vendor_name.strip().lower()}"
    history = cache_get(key)
    if not isinstance(history, dict):
        history = _load_history(org_id, vendor_name, exclude_id)
        cache_set(key, history, VENDOR_TTL)
    else:
        history = dict(history)

    violations = []
    if history.get("found") and history.get("is_risky_vendor"):
        violations.append({
            "rule": "vendor_risk",
            "field": "vendor_name",
            "message": f"Vendor '{vendor_name}' has {history['rejection_rate']}% rejection rate",
            "severity": "high",
        })
        branch = "risky"
        force_anomaly = True
    elif history.get("found"):
        branch = "known"
        force_anomaly = False
    else:
        branch = "new_vendor"
        force_anomaly = True

    return {
        "branch": branch,
        "force_anomaly": force_anomaly,
        "violations": violations,
        "vendor_history": history,
    }


def _load_history(org_id: str, vendor_name: str, exclude_id: str) -> dict:
    response = (
        db().table("documents")
        .select("id, status, is_compliant")
        .eq("organization_id", org_id)
        .ilike("extracted_data->>vendor_name", f"%{vendor_name}%")
        .neq("id", exclude_id)
        .order("created_at", desc=True)
        .limit(10)
        .execute()
    )
    records = response.data or []
    if not records:
        return {"found": False, "history_count": 0}

    decided = [row for row in records if row.get("status") in ("approved", "rejected")]
    sample = decided or records
    rejected = sum(1 for row in sample if row.get("status") == "rejected")
    rate = round(rejected / len(sample) * 100, 1) if sample else 0
    return {
        "found": True,
        "history_count": len(records),
        "rejection_rate": rate,
        "is_risky_vendor": rate > 50,
    }
