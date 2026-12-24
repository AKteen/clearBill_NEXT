from datetime import datetime, timezone

import httpx

from app.services.cache import FX_TTL, cache_get, cache_set

FALLBACK_TO_USD = {
    "USD": 1.0,
    "INR": 0.012,
    "EUR": 1.08,
    "GBP": 1.27,
    "AED": 0.27,
}


def _load_rates() -> dict | None:
    today = datetime.now(timezone.utc).date().isoformat()
    cached = cache_get(f"fx:{today}")
    if isinstance(cached, dict) and cached:
        return cached
    try:
        response = httpx.get("https://api.frankfurter.dev/v1/latest?base=USD", timeout=10)
        response.raise_for_status()
        payload = response.json()
        rates = payload.get("rates") or {}
        rates["USD"] = 1.0
        day = payload.get("date") or today
        cache_set(f"fx:{day}", rates, FX_TTL)
        if day != today:
            cache_set(f"fx:{today}", rates, FX_TTL)
        return rates
    except (httpx.HTTPError, ValueError):
        return None


def to_usd(amount: float, currency: str | None) -> float | None:
    """Return None when the currency is missing or has no known rate."""
    code = (currency or "").strip().upper()
    if not code:
        return None
    if code == "USD":
        return round(float(amount), 2)
    rates = _load_rates()
    per_usd = rates.get(code) if rates else None
    if per_usd:
        return round(float(amount) / float(per_usd), 2)
    multiplier = FALLBACK_TO_USD.get(code)
    if multiplier is None:
        return None
    return round(float(amount) * multiplier, 2)
