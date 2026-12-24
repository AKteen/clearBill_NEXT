from app.agents.checks import check_result
from app.services.supabase import db


def check_vendor(org_id: str, vendor_name: str | None, exclude_id: str) -> dict:
    if not vendor_name:
        result = check_result(
            "vendor",
            "flag",
            "Vendor name is missing.",
            evidence={"branch": "missing_vendor"},
        )
        return {
            "branch": "missing_vendor",
            "violations": [{
                "rule": "vendor_missing",
                "field": "vendor_name",
                "message": "Vendor name is missing",
                "severity": "medium",
            }],
            "vendor_history": {"found": False, "history_count": 0},
            "result": result,
        }

    records = _load_records(org_id, vendor_name, exclude_id)
    record_ids = [row["id"] for row in records]
    flagged_ids = [
        row["id"] for row in records
        if row.get("status") in ("rejected", "flagged")
    ]
    history = {
        "found": bool(records),
        "history_count": len(records),
        "prior_flagged_ids": flagged_ids,
    }

    if not records:
        result = check_result(
            "vendor",
            "flag",
            f"Vendor '{vendor_name}' has not appeared on a prior invoice in this organization.",
            evidence={"branch": "new_vendor"},
        )
        return {
            "branch": "new_vendor",
            "violations": [{
                "rule": "vendor_new",
                "field": "vendor_name",
                "message": f"Vendor '{vendor_name}' is new to this organization",
                "severity": "low",
            }],
            "vendor_history": history,
            "result": result,
        }

    if flagged_ids:
        result = check_result(
            "vendor",
            "flag",
            f"Vendor '{vendor_name}' has a prior rejected or flagged invoice.",
            evidence={"branch": "prior_flag", "history_count": len(records)},
            record_ids=flagged_ids,
        )
        return {
            "branch": "prior_flag",
            "violations": [{
                "rule": "vendor_prior_flag",
                "field": "vendor_name",
                "message": f"Vendor '{vendor_name}' has a prior rejected or flagged invoice",
                "severity": "high",
            }],
            "vendor_history": history,
            "result": result,
        }

    result = check_result(
        "vendor",
        "pass",
        f"Vendor '{vendor_name}' was seen before and has no prior rejected or flagged invoice.",
        evidence={"branch": "known", "history_count": len(records)},
        record_ids=record_ids,
    )
    return {
        "branch": "known",
        "violations": [],
        "vendor_history": history,
        "result": result,
    }


def _load_records(org_id: str, vendor_name: str, exclude_id: str) -> list:
    response = (
        db().table("documents")
        .select("id, status")
        .eq("organization_id", org_id)
        .ilike("extracted_data->>vendor_name", f"%{vendor_name}%")
        .neq("id", exclude_id)
        .order("created_at", desc=True)
        .limit(20)
        .execute()
    )
    return response.data or []
