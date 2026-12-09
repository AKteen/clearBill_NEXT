import time
import urllib.request

from app.agents.anomaly import detect_anomaly
from app.agents.duplicate import find_near
from app.agents.extraction import extract_invoice
from app.agents.numbers import safe_float
from app.agents.policy import check_policies
from app.agents.scoring import calculate_compliance_score, recommend
from app.agents.vendor import check_vendor
from app.services.events import log_event
from app.services.supabase import db


def audit_invoice(invoice_id: str) -> None:
    row = (
        db().table("documents")
        .select("*")
        .eq("id", invoice_id)
        .limit(1)
        .execute()
    )
    invoice = (row.data or [None])[0]
    if not invoice:
        return
    if invoice.get("status") not in (None, "processing"):
        return

    file_bytes = _download(invoice["cloudinary_url"])
    trace = []
    started = time.perf_counter()
    extraction = _step(trace, "extraction", lambda: extract_invoice(file_bytes, invoice.get("file_type") or ""))
    data = extraction["data"] or {}
    org_id = invoice["organization_id"]

    def _near():
        match = find_near(
            org_id,
            data.get("vendor_name"),
            safe_float(data.get("amount_total")),
            data.get("date"),
            invoice_id,
        )
        return {
            "match": match,
            "branch": "near_duplicate" if match else "none",
            "tokens": 0,
            "outcome": match["matched_invoice_id"] if match else "clear",
        }

    near = _step(trace, "duplicate", _near)["match"]

    policy = _step(trace, "policy", lambda: {
        **check_policies(data, org_id),
        "tokens": 0,
        "branch": "db",
        "outcome": "checked",
    })
    vendor = _step(trace, "vendor", lambda: {
        **check_vendor(org_id, data.get("vendor_name"), invoice_id),
        "tokens": 0,
        "outcome": "checked",
    })

    run_anomaly = bool(
        vendor["force_anomaly"]
        or near
        or (
            policy.get("general_max") is not None
            and policy.get("amount_usd") is not None
            and policy["amount_usd"] > policy["general_max"]
        )
    )
    if run_anomaly:
        anomaly = _step(trace, "anomaly", lambda: {
            **detect_anomaly(data),
            "branch": _anomaly_branch(vendor, near, policy),
        })
    else:
        anomaly = {
            "anomalies_found": False,
            "risk_level": "low",
            "signals": [],
            "reasoning": "Skipped",
            "tokens": 0,
        }
        trace.append({
            "step": "anomaly",
            "branch": "skipped",
            "latency_ms": 0,
            "tokens": 0,
            "outcome": "skipped",
        })

    violations = policy["violations"] + vendor["violations"]
    score = calculate_compliance_score(violations)
    ai_recommendation = recommend(violations, extraction["low_confidence"], bool(near))
    reasoning = _reasoning(policy, vendor, anomaly, extraction, near)

    update = {
        "extracted_data": data,
        "groq_response": extraction.get("raw_response"),
        "extraction_confidence": extraction["confidence"],
        "amount_original": safe_float(data.get("amount_total")),
        "currency": data.get("currency"),
        "amount_usd": policy.get("amount_usd"),
        "compliance_score": score,
        "is_compliant": False,
        "ai_recommendation": ai_recommendation,
        "status": "needs_review",
        "agent_trace": trace,
        "audit_result": {
            "violations": violations,
            "signals": anomaly.get("signals") or [],
            "reasoning": reasoning,
            "anomaly": {
                "anomalies_found": anomaly.get("anomalies_found", False),
                "risk_level": anomaly.get("risk_level", "low"),
                "reasoning": anomaly.get("reasoning", ""),
            },
            "vendor": vendor["vendor_history"],
            "near_duplicate": near,
            "sanity_issues": extraction["sanity_issues"],
            "low_confidence": extraction["low_confidence"],
        },
    }
    db().table("documents").update(update).eq("id", invoice_id).execute()
    log_event(invoice_id, invoice.get("user_id"), "processing_completed", {
        "ai_recommendation": ai_recommendation,
        "compliance_score": score,
        "latency_ms": int((time.perf_counter() - started) * 1000),
    })


def mark_failed(invoice_id: str, error: str) -> None:
    db().table("documents").update({
        "status": "needs_review",
        "ai_recommendation": "review",
        "is_compliant": False,
        "agent_trace": [{
            "step": "pipeline",
            "branch": "retry_exhausted",
            "latency_ms": 0,
            "tokens": 0,
            "outcome": error[:500],
        }],
        "audit_result": {
            "violations": [],
            "signals": [],
            "reasoning": "Audit could not finish. A reviewer needs to read the file.",
            "low_confidence": True,
        },
    }).eq("id", invoice_id).execute()


def _step(trace: list, name: str, fn):
    started = time.perf_counter()
    result = fn()
    trace.append({
        "step": name,
        "branch": result.get("branch", name),
        "latency_ms": int((time.perf_counter() - started) * 1000),
        "tokens": result.get("tokens") or 0,
        "outcome": result.get("outcome", "ok"),
    })
    return result


def _anomaly_branch(vendor: dict, near: dict | None, policy: dict) -> str:
    if near:
        return "near_duplicate"
    if vendor.get("branch") == "new_vendor":
        return "new_vendor"
    if vendor.get("branch") == "risky":
        return "risky_vendor"
    return "over_threshold"


def _reasoning(policy, vendor, anomaly, extraction, near) -> str:
    parts = []
    if extraction["sanity_issues"]:
        parts.append("Extraction needs a look: " + ", ".join(extraction["sanity_issues"]))
    if policy["violations"]:
        parts.append("; ".join(item["message"] for item in policy["violations"]))
    if vendor["violations"]:
        parts.append(vendor["violations"][0]["message"])
    elif vendor["branch"] == "new_vendor":
        parts.append("New vendor, so anomaly checks ran")
    if near:
        parts.append(f"Near duplicate of invoice {near['matched_invoice_id']}")
    if anomaly.get("reasoning") and anomaly.get("reasoning") != "Skipped":
        parts.append(f"Anomaly check: {anomaly['reasoning']}")
    if not parts:
        return "No policy or vendor issues. Waiting for an admin decision."
    return " | ".join(parts)


def _download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read()
