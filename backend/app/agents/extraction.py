from datetime import datetime

import fitz

from app.agents.currency import resolve_currency
from app.agents.numbers import safe_float
from app.schemas.llm import InvoiceExtraction, parse_model
from app.services.groq_client import UNTRUSTED_RULE, call_groq_text, call_groq_vision, wrap_untrusted

CONFIDENCE_FLOOR = 0.6

EXTRACTION_PROMPT = """
You are an invoice data extractor. Return ONLY a JSON object.

{
  "invoice_number": "string or null",
  "vendor_name": "string or null",
  "vendor_address": "string or null",
  "date": "YYYY-MM-DD or null",
  "due_date": "YYYY-MM-DD or null",
  "amount_subtotal": 0,
  "amount_tax": 0,
  "amount_total": 0,
  "currency": "three-letter code or null",
  "currency_mark": "string or null",
  "currency_clues": ["string"],
  "line_items": [{"description": "string", "quantity": 0, "unit_price": 0, "total": 0}],
  "payment_method": "string or null",
  "is_invoice": true,
  "confidence": 0.0
}

Rules:
- vendor_name comes only from FROM, Seller, Vendor, or Issued By. Never from Bill To, Customer, Client, or Ship To.
- If a field is missing or unclear, return null. Do not guess.
- currency comes only from a currency symbol, code, or word printed on the document. If none is printed, return null. Never work it out from an address or tax.
- currency_mark is that symbol, code, or word exactly as printed, or null.
- currency_clues are exact quotes that show the seller's country: tax labels and numbers, bank codes, and phone numbers. Leave out Bill To details. Use [] if there are none.
- Amounts are numbers. confidence is your own 0 to 1 estimate that the fields are correct.
- is_invoice describes the type of document only. It is true for any invoice, bill, or receipt, even one marked sample, test, or draft. It is false for other documents, such as a resume, letter, or contract.
"""


def extract_invoice(file_bytes: bytes, file_type: str) -> dict:
    file_type = (file_type or "").lower()
    tokens = 0
    text = ""
    if file_type == "pdf":
        text = _pdf_text(file_bytes)
        parsed, used_tokens, raw = _extract_text(text)
        tokens += used_tokens
        branch = "text"
    else:
        parsed, used_tokens, raw = _extract_vision(file_bytes, _mime(file_type))
        tokens += used_tokens
        branch = "vision"
    from_image = file_type != "pdf"

    issues = _sanity_issues(parsed)
    confidence = _confidence(parsed, issues)
    # "Not an invoice" ends the audit, so it needs a second reading that agrees.
    if parsed is None or confidence < CONFIDENCE_FLOOR or issues or not parsed.is_invoice:
        image = _pdf_png(file_bytes) if file_type == "pdf" else file_bytes
        mime = "image/png" if file_type == "pdf" else _mime(file_type)
        if image:
            retry, used_tokens, raw = _extract_vision(image, mime)
            tokens += used_tokens
            branch = "vision_retry"
            retry_issues = _sanity_issues(retry)
            retry_confidence = _confidence(retry, retry_issues)
            is_invoice = any(item.is_invoice for item in (parsed, retry) if item is not None)
            if retry is not None and (parsed is None or retry_confidence >= confidence):
                parsed = retry
                from_image = True
                issues = retry_issues
                confidence = retry_confidence
            if parsed is not None:
                parsed.is_invoice = is_invoice

    data = parsed.model_dump() if parsed else {}
    if data:
        data.update(resolve_currency(data, text, from_image))
    low_confidence = parsed is None or confidence < CONFIDENCE_FLOOR or bool(issues)
    outcome = "low_confidence" if low_confidence else "ok"
    if parsed and not parsed.is_invoice:
        outcome = "not_invoice"
        low_confidence = True
    return {
        "data": data,
        "confidence": confidence,
        "low_confidence": low_confidence,
        "sanity_issues": issues,
        "raw_response": raw,
        "tokens": tokens,
        "branch": branch,
        "outcome": outcome,
    }


def _extract_text(text: str):
    prompt = f"{EXTRACTION_PROMPT}\n\nDocument:\n{wrap_untrusted(text)}"
    return _complete(lambda: call_groq_text(prompt, system=UNTRUSTED_RULE))


def _extract_vision(image_bytes: bytes, mime: str):
    prompt = f"{EXTRACTION_PROMPT}\n\nRead the attached document image."
    return _complete(lambda: call_groq_vision(image_bytes, prompt, mime, system=UNTRUSTED_RULE))


def _complete(call):
    tokens = 0
    raw = ""
    parsed = None
    for _ in range(2):
        result = call()
        raw = result["content"]
        tokens += result["tokens"]
        parsed = parse_model(raw, InvoiceExtraction)
        if parsed:
            break
    return parsed, tokens, raw


def _pdf_text(file_bytes: bytes) -> str:
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    try:
        return "\n".join(page.get_text() for page in doc).strip()
    finally:
        doc.close()


def _pdf_png(file_bytes: bytes) -> bytes | None:
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    try:
        if doc.page_count == 0:
            return None
        pixmap = doc[0].get_pixmap(matrix=fitz.Matrix(2, 2))
        return pixmap.tobytes("png")
    finally:
        doc.close()


def _mime(file_type: str) -> str:
    if file_type == "png":
        return "image/png"
    if file_type == "gif":
        return "image/gif"
    if file_type in ("jpg", "jpeg"):
        return "image/jpeg"
    return "image/png"


def _confidence(parsed: InvoiceExtraction | None, issues: list) -> float:
    if parsed is None:
        return 0.0
    model_value = parsed.confidence
    if model_value is None:
        model_value = 0.9 if not issues else 0.4
    model_value = max(0.0, min(1.0, float(model_value)))
    if issues:
        return min(model_value, 0.4)
    return model_value


def _sanity_issues(parsed: InvoiceExtraction | None) -> list:
    if parsed is None:
        return ["unreadable"]
    data = parsed.model_dump()
    issues = []
    for field in ("invoice_number", "vendor_name", "date", "amount_total"):
        if data.get(field) in (None, ""):
            issues.append(f"missing {field}")
    if data.get("date") and not _valid_date(data["date"]):
        issues.append("invalid date")
    if data.get("due_date") and not _valid_date(data["due_date"]):
        issues.append("invalid due date")
    total = safe_float(data.get("amount_total"))
    subtotal = safe_float(data.get("amount_subtotal"))
    tax = safe_float(data.get("amount_tax"))
    if total is not None and subtotal is not None and tax is not None:
        if abs((subtotal + tax) - total) > _tolerance(total):
            issues.append("tax math does not match total")
    items = data.get("line_items") or []
    item_totals = [safe_float(item.get("total")) for item in items if isinstance(item, dict)]
    item_totals = [value for value in item_totals if value is not None]
    # Line items are usually before tax, so they match the subtotal. They match the
    # grand total only when prices already include tax.
    expected = [value for value in (subtotal, total) if value is not None]
    if subtotal is None and total is not None and tax is not None:
        expected.append(total - tax)
    if expected and item_totals:
        items_sum = sum(item_totals)
        if not any(abs(items_sum - value) <= _tolerance(value) for value in expected):
            issues.append("line items do not match the subtotal or total")
    return issues


def _valid_date(value: str) -> bool:
    try:
        datetime.strptime(str(value)[:10], "%Y-%m-%d")
        return True
    except ValueError:
        return False


def _tolerance(total: float) -> float:
    return max(0.05, abs(total) * 0.01)
