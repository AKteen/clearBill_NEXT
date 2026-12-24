PENALTIES = {"high": 30, "medium": 15, "low": 5}


def calculate_compliance_score(violations: list) -> float:
    deduction = sum(PENALTIES.get(item.get("severity"), 0) for item in violations)
    return max(0.0, 100.0 - deduction)


def recommend(violations: list, low_confidence: bool, near_duplicate: bool, extra_review: bool = False) -> str:
    if any(item.get("severity") == "high" for item in violations):
        return "reject"
    if violations or low_confidence or near_duplicate or extra_review:
        return "review"
    return "approve"
