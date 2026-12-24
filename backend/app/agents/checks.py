def check_result(
    check: str,
    status: str,
    reason: str,
    evidence: dict | None = None,
    record_ids: list | None = None,
    score: float | None = None,
) -> dict:
    return {
        "check": check,
        "status": status,
        "reason": reason,
        "evidence": evidence or {},
        "record_ids": record_ids or [],
        "score": score,
    }


def needs_investigation(results: list[dict], low_confidence: bool) -> bool:
    if low_confidence:
        return True
    for item in results:
        if item.get("status") == "flag":
            return True
        if item.get("status") == "insufficient_data" and item.get("check") in {
            "policy",
            "anomaly",
            "vector_similarity",
            "near_duplicate",
        }:
            return True
    return False
