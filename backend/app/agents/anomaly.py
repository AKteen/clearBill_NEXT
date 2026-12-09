import json

from app.schemas.llm import AnomalyResult, parse_model
from app.services.groq_client import UNTRUSTED_RULE, call_groq_text, wrap_untrusted

ANOMALY_PROMPT = """
You are a financial analyst. Read the invoice data and report signals. You do not approve, reject, or score the invoice.

Check for:
1. Round number TOTAL amounts only (exactly 1000, 5000, 10000). Round unit prices are normal.
2. Missing line items despite a large total.
3. Generic vendor names such as "Services Inc" or "Consulting LLC".
4. Placeholder invoice numbers such as INV-001 or INV-1.
5. Subtotal plus tax that does not equal the total, when all three numbers are present.

Do not flag round unit prices or a high amount that the line items explain.

Return ONLY this JSON:
{
  "anomalies_found": true,
  "risk_level": "low",
  "flags": [{"type": "string", "message": "string", "severity": "low"}],
  "reasoning": "string"
}
"""


def detect_anomaly(extracted_data: dict) -> dict:
    payload = wrap_untrusted(json.dumps(extracted_data, default=str))
    prompt = f"{ANOMALY_PROMPT}\n\nInvoice data:\n{payload}"
    tokens = 0
    parsed = None
    for _ in range(2):
        result = call_groq_text(prompt, system=UNTRUSTED_RULE)
        tokens += result["tokens"]
        parsed = parse_model(result["content"], AnomalyResult)
        if parsed:
            break

    if not parsed:
        return {
            "anomalies_found": False,
            "risk_level": "low",
            "signals": [],
            "reasoning": "Anomaly detection returned invalid JSON",
            "tokens": tokens,
            "outcome": "parse_failed",
        }

    signals = [
        {"type": flag.type, "message": flag.message, "severity": flag.severity}
        for flag in parsed.flags
    ]
    return {
        "anomalies_found": parsed.anomalies_found,
        "risk_level": parsed.risk_level,
        "signals": signals,
        "reasoning": parsed.reasoning,
        "tokens": tokens,
        "outcome": "flagged" if signals else "clear",
    }
