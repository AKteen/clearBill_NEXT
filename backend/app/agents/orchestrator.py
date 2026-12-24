import time

from app.agents.anomaly import check_anomalies
from app.agents.checks import needs_investigation
from app.agents.duplicate import exact_duplicate_result, near_duplicate_result
from app.agents.extraction import extract_invoice
from app.agents.investigation import investigate
from app.agents.numbers import safe_float
from app.agents.policy import check_policies
from app.agents.scoring import calculate_compliance_score, recommend
from app.agents.similarity import check_vector_similarity
from app.agents.vendor import check_vendor
from app.services.cloudinary import download_stored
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

    file_bytes = download_stored(invoice)
    trace = []
    started = time.perf_counter()
    extraction = _step(trace, "extraction", lambda: extract_invoice(file_bytes, invoice.get("file_type") or ""))
    data = extraction["data"] or {}
    if data.get("is_invoice") is False:
        _save_not_invoice(invoice, extraction, data, trace, started)
        return
    org_id = invoice["organization_id"]

    exact = exact_duplicate_result()
    near_result, near = near_duplicate_result(
        org_id,
        data.get("vendor_name"),
        safe_float(data.get("amount_total")),
        data.get("date"),
        invoice_id,
    )
    _trace_result(trace, near_result)

    vector = _step(trace, "vector_similarity", lambda: {
        **check_vector_similarity(org_id, invoice_id, data),
        "tokens": 0,
        "branch": "cohere",
        "outcome": "checked",
    })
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
    anomaly = _step(trace, "anomaly", lambda: {
        **check_anomalies(data, org_id, invoice_id),
        "branch": "rules",
    })

    layer1 = [
        exact,
        near_result,
        vector["result"],
        anomaly["result"],
        vendor["result"],
        policy["result"],
    ]
    for item in (exact, vector["result"], anomaly["result"], vendor["result"], policy["result"]):
        if item is not near_result:
            _trace_result(trace, item)

    invoice_for_agent = {**invoice, "amount_usd": policy.get("amount_usd")}
    investigation = {
        "status": "skipped",
        "findings": [],
        "tools_called": [],
        "tools_skipped": [],
        "data_gaps": [],
        "unresolved": False,
        "recommendation": None,
        "stop_reason": "Layer 1 passed, so no investigation ran.",
        "tool_calls_used": 0,
    }
    if needs_investigation(layer1, extraction["low_confidence"]):
        investigated = _step(trace, "investigation", lambda: {
            **investigate(invoice_for_agent, data, layer1),
            "tokens": 0,
            "branch": "langgraph",
        })
        investigation = {
            key: investigated.get(key)
            for key in (
                "status", "findings", "tools_called", "tools_skipped", "data_gaps",
                "unresolved", "recommendation", "stop_reason", "tool_calls_used",
            )
        }

    violations = policy["violations"] + vendor["violations"] + anomaly["violations"]
    score = calculate_compliance_score(violations)
    extra_review = bool(
        near
        or vector["result"]["status"] == "flag"
        or investigation.get("unresolved")
        or investigation.get("status") == "failed"
        or any(item["status"] == "insufficient_data" for item in layer1)
        or data.get("currency_source") != "printed"
    )
    ai_recommendation = recommend(violations, extraction["low_confidence"], bool(near), extra_review)
    if investigation.get("recommendation") == "review" and ai_recommendation == "approve":
        ai_recommendation = "review"
    if investigation.get("recommendation") == "reject" and ai_recommendation != "reject":
        ai_recommendation = "review"

    data_gaps = [
        item["reason"] for item in layer1 if item["status"] == "insufficient_data"
    ] + list(investigation.get("data_gaps") or [])
    if data.get("currency_source") == "unknown":
        data_gaps.insert(0, data["currency_note"])
    reasoning = _reasoning(layer1, extraction, investigation)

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
            "validation": layer1,
            "investigation": investigation,
            "data_gaps": data_gaps,
            "anomaly": {
                "anomalies_found": anomaly.get("anomalies_found", False),
                "reasoning": anomaly.get("reasoning", ""),
            },
            "vendor": vendor["vendor_history"],
            "near_duplicate": near,
            "vector_matches": vector.get("matches") or [],
            "sanity_issues": extraction["sanity_issues"],
            "low_confidence": extraction["low_confidence"],
            "confidence": {
                "extraction": extraction["confidence"],
                "data_available": not data_gaps,
            },
        },
    }
    db().table("documents").update(update).eq("id", invoice_id).execute()
    log_event(invoice_id, invoice.get("user_id"), "processing_completed", {
        "ai_recommendation": ai_recommendation,
        "compliance_score": score,
        "latency_ms": int((time.perf_counter() - started) * 1000),
    })


def _save_not_invoice(invoice: dict, extraction: dict, data: dict, trace: list, started: float) -> None:
    reasoning = "The uploaded file is not an invoice, so the audit stopped."
    db().table("documents").update({
        "extracted_data": data,
        "groq_response": extraction.get("raw_response"),
        "extraction_confidence": extraction["confidence"],
        "amount_original": safe_float(data.get("amount_total")),
        "currency": data.get("currency"),
        "compliance_score": None,
        "is_compliant": False,
        "ai_recommendation": "review",
        "status": "needs_review",
        "agent_trace": trace,
        "audit_result": {
            "violations": [],
            "signals": [],
            "reasoning": reasoning,
            "not_invoice": True,
            "validation": [],
            "investigation": {
                "status": "skipped",
                "findings": [],
                "tools_called": [],
                "tools_skipped": [],
                "data_gaps": [],
                "unresolved": False,
                "recommendation": None,
                "stop_reason": reasoning,
                "tool_calls_used": 0,
            },
            "data_gaps": [],
            "sanity_issues": extraction["sanity_issues"],
            "low_confidence": True,
            "confidence": {
                "extraction": extraction["confidence"],
                "data_available": False,
            },
        },
    }).eq("id", invoice["id"]).execute()
    log_event(invoice["id"], invoice.get("user_id"), "processing_completed", {
        "ai_recommendation": "review",
        "not_invoice": True,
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
            "validation": [],
            "investigation": {"status": "failed", "stop_reason": error[:500]},
            "data_gaps": ["Audit could not finish."],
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
        "outcome": result.get("outcome", result.get("status", "ok")),
    })
    return result


def _trace_result(trace: list, result: dict) -> None:
    trace.append({
        "step": result["check"],
        "branch": result["status"],
        "latency_ms": 0,
        "tokens": 0,
        "outcome": result["reason"],
    })


def _reasoning(layer1: list[dict], extraction: dict, investigation: dict) -> str:
    parts = []
    if extraction["sanity_issues"]:
        parts.append("Extraction needs a look: " + ", ".join(extraction["sanity_issues"]))
    if extraction["data"].get("currency_note"):
        parts.append(extraction["data"]["currency_note"])
    for item in layer1:
        if item["status"] != "pass":
            parts.append(f"{item['check']}: {item['reason']}")
    if investigation.get("status") == "skipped":
        parts.append("Layer 1 passed. Waiting for an admin decision.")
    elif investigation.get("findings"):
        parts.append("Investigation: " + "; ".join(
            finding.get("summary") or finding.get("concern") or ""
            for finding in investigation["findings"]
        ))
    elif investigation.get("stop_reason"):
        parts.append("Investigation: " + investigation["stop_reason"])
    if not parts:
        return "No policy or vendor issues. Waiting for an admin decision."
    return " | ".join(part for part in parts if part)


