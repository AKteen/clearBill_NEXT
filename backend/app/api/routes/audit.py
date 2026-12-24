from fastapi import APIRouter, Depends

from app.api.deps import get_current_user, require_member
from app.services.supabase import db

router = APIRouter()


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {
        "success": True,
        "data": {
            "id": user["id"],
            "full_name": user.get("full_name"),
            "role": user.get("role"),
            "organization_id": user.get("organization_id"),
            "membership_status": user.get("membership_status") or "approved",
        },
    }


@router.get("/audit/stats")
def get_audit_stats(user: dict = Depends(require_member)):
    query = (
        db().table("documents")
        .select("status, compliance_score, is_compliant")
        .eq("organization_id", user["organization_id"])
    )
    if user.get("role") != "admin":
        query = query.eq("user_id", user["id"])
    records = query.execute().data or []
    total = len(records)
    counts = {"processing": 0, "needs_review": 0, "approved": 0, "rejected": 0, "flagged": 0}
    score_total = 0.0
    scored = 0
    for row in records:
        status = row.get("status")
        if status in counts:
            counts[status] += 1
        score = row.get("compliance_score")
        if isinstance(score, (int, float)) and status != "processing":
            score_total += score
            scored += 1
    avg = round(score_total / scored, 1) if scored else 0
    flagged_pct = round((counts["flagged"] / total) * 100, 1) if total else 0
    return {
        "success": True,
        "data": {
            "total": total,
            "processing": counts["processing"],
            "needs_review": counts["needs_review"],
            "approved": counts["approved"],
            "rejected": counts["rejected"],
            "flagged": counts["flagged"],
            "flagged_pct": flagged_pct,
            "avg_compliance_score": avg,
        },
    }
