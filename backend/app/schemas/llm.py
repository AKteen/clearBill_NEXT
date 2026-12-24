import json
import re

from pydantic import BaseModel, Field, ValidationError


class LineItem(BaseModel):
    description: str | None = None
    quantity: float | None = None
    unit_price: float | None = None
    total: float | None = None


class InvoiceExtraction(BaseModel):
    invoice_number: str | None = None
    vendor_name: str | None = None
    vendor_address: str | None = None
    date: str | None = None
    due_date: str | None = None
    amount_subtotal: float | None = None
    amount_tax: float | None = None
    amount_total: float | None = None
    currency: str | None = None
    currency_mark: str | None = None
    currency_clues: list[str] | None = None
    line_items: list[LineItem] = Field(default_factory=list)
    payment_method: str | None = None
    is_invoice: bool = False
    confidence: float | None = None


class AnomalyFlag(BaseModel):
    type: str = "unknown"
    message: str = ""
    severity: str = "low"


class AnomalyResult(BaseModel):
    anomalies_found: bool = False
    risk_level: str = "low"
    flags: list[AnomalyFlag] = Field(default_factory=list)
    reasoning: str = ""


def parse_model(raw: str, model_cls):
    cleaned = re.sub(r"```json|```", "", raw or "").strip()
    try:
        payload = json.loads(cleaned)
    except json.JSONDecodeError:
        return None
    try:
        return model_cls.model_validate(payload)
    except ValidationError:
        return None
