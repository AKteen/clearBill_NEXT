"""Decide which currency an invoice uses.

printed: a currency mark is on the invoice.
assumed: no mark, but the seller's tax, bank, and address details agree on one.
unknown: no mark, and the clues are weak or disagree. Never fall back to USD.
"""

import re

# Marks that name one currency. Letter codes must sit next to an amount or a
# currency label, so words such as "CAD drawings" do not count.
_SYMBOLS = {
    "INR": r"₹|\bRs\.?(?=\s*[\d(])|\bRupees?\b",
    "EUR": r"€|\bEuros?\b",
    "GBP": r"£|\bPounds? Sterling\b",
    "AED": r"\bDhs?\.?(?=\s*\d)|\bDirhams?\b",
    "USD": r"\bUS\s?\$|\bUS Dollars?\b",
    "AUD": r"\bAU?\$|\bAustralian Dollars?\b",
    "CAD": r"\bCA?\$|\bCanadian Dollars?\b",
    "SGD": r"\bS\$|\bSingapore Dollars?\b",
}
CODES = tuple(_SYMBOLS)
DOLLARS = {"USD", "AUD", "CAD", "SGD"}
_PLAIN_DOLLAR = re.compile(r"(?<![A-Za-z])\$")

# (currency, label, points, pattern). An assumption needs 2 points.
_TEXT_CLUES = [
    ("INR", "GSTIN", 2, r"\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b"),
    ("INR", "CGST/SGST/IGST", 2, r"\b[CSI]GST\b"),
    ("INR", "IFSC", 2, r"\bIFSC\b"),
    ("INR", "HSN/SAC code", 1, r"\bHSN\b"),
    ("INR", "+91 phone number", 1, r"\+91[\s-]?\d"),
    ("GBP", "UK VAT number", 2, r"\bGB\s?\d{3}\s?\d{4}\s?\d{2}\b"),
    ("GBP", "sort code", 2, r"\bsort code\b"),
    ("GBP", "+44 phone number", 1, r"\+44[\s-]?\d"),
    ("AED", "+971 phone number", 1, r"\+971[\s-]?\d"),
    ("AED", "UAE tax number", 1, r"\bTRN\b\W*\d{15}\b"),
    ("EUR", "EU VAT number", 2, r"\b(?:DE\d{9}|FR[A-Z\d]{2}\d{9}|IT\d{11}|ES[A-Z]\d{8}|NL\d{9}B\d{2})\b"),
    ("USD", "US tax number", 2, r"\bEIN\b\W*\d{2}-\d{7}\b"),
    ("USD", "US bank routing number", 2, r"\b(?:ABA|routing (?:number|no\.?))\b"),
    ("AUD", "ABN", 2, r"\bABN\b\W*\d{2}\s?\d{3}\s?\d{3}\s?\d{3}\b"),
    ("AUD", "+61 phone number", 1, r"\+61[\s-]?\d"),
    ("CAD", "HST", 2, r"\bHST\b"),
    ("SGD", "+65 phone number", 1, r"\+65[\s-]?\d"),
]
# Only the seller's address is used. The buyer may be in another country.
_ADDRESS_CLUES = [
    ("INR", "seller address", 1, r"\bIndia\b|(?-i:[A-Za-z]{3,})\s*[-,]?\s*[1-9]\d{2}\s?\d{3}\s*$"),
    ("GBP", "seller address", 1, r"\b(?:United Kingdom|England|Scotland|Wales|UK)\b"),
    ("AED", "seller address", 1, r"\b(?:United Arab Emirates|UAE|Dubai|Abu Dhabi)\b"),
    ("EUR", "seller address", 1, r"\b(?:Germany|France|Spain|Italy|Netherlands|Ireland|Belgium|Austria|Portugal|Finland|Greece)\b"),
    ("USD", "seller address", 1, r"\b(?:United States|USA|U\.S\.A\.)|(?-i:\b[A-Z]{2}),?\s+\d{5}(?:-\d{4})?\b"),
    ("AUD", "seller address", 1, r"\bAustralia\b"),
    ("CAD", "seller address", 1, r"\bCanada\b|\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b"),
    ("SGD", "seller address", 1, r"\bSingapore\b"),
]


def resolve_currency(data: dict, text: str = "", from_image: bool = False) -> dict:
    """The model's own quotes count only when it read an image. PDF text is checked directly."""
    evidence = text
    if from_image:
        # The added digit lets a mark quoted alone, such as "Rs.", match like "Rs. 100".
        quotes = [f"{data.get('currency_mark') or ''} 1", *(data.get("currency_clues") or [])]
        evidence = "\n".join([text, *(str(item) for item in quotes)])
    address = str(data.get("vendor_address") or "").strip()
    said = str(data.get("currency") or "").strip()

    marks = _printed(evidence)
    if len(marks) == 1:
        return _result(marks.pop(), "printed")
    said_code = next(iter(_printed(f"{said} 1")), None)
    if said_code in marks:
        return _result(said_code, "printed")
    if marks:
        return _result(None, "unknown", f"Several currencies are printed ({', '.join(sorted(marks))}), so the total's currency is not clear.")

    points, labels = _clues(evidence, address)
    if _PLAIN_DOLLAR.search(evidence):
        others = {code for code in points if code in DOLLARS and code != "USD"}
        if not others:
            return _result("USD", "printed")
        if len(others) == 1 and "USD" not in points:
            code = others.pop()
            return _result(code, "assumed", f"The invoice shows only $. {code} was assumed from: {', '.join(labels[code])}.")
        return _result(None, "unknown", "The invoice shows only $, and its details point to more than one country.")

    if len(points) == 1:
        code, total = next(iter(points.items()))
        if total >= 2:
            return _result(code, "assumed", f"No currency is printed. {code} was assumed from: {', '.join(labels[code])}.")
    if len(points) > 1:
        return _result(None, "unknown", f"Currency not found. The invoice's details point to more than one ({', '.join(sorted(points))}).")
    return _result(None, "unknown", "Currency not found on the invoice.")


def _printed(text: str) -> set:
    found = set()
    for code, symbol in _SYMBOLS.items():
        by_code = (
            rf"\b{code}\b\s*[\d(]|\d\s*{code}\b|\(\s*{code}\s*\)"
            rf"|\b(?:currency|amounts?|total|prices?)\b[^\w\n]*(?:in\s+)?{code}\b"
        )
        if re.search(symbol, text, re.IGNORECASE) or re.search(by_code, text, re.IGNORECASE):
            found.add(code)
    return found


def _clues(text: str, address: str) -> tuple[dict, dict]:
    points, labels = {}, {}
    for source, clues in ((text, _TEXT_CLUES), (address, _ADDRESS_CLUES)):
        for code, label, value, pattern in clues:
            if re.search(pattern, source, re.IGNORECASE):
                points[code] = points.get(code, 0) + value
                labels.setdefault(code, []).append(label)
    return points, labels


def _result(code: str | None, source: str, note: str = "") -> dict:
    return {"currency": code, "currency_source": source, "currency_note": note}
