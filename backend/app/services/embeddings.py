import httpx

from app.config import COHERE_API_KEY, COHERE_EMBED_MODEL, EMBEDDING_DIMENSIONS


def invoice_text(data: dict) -> str:
    parts = [
        str(data.get("vendor_name") or ""),
        str(data.get("invoice_number") or ""),
        str(data.get("date") or ""),
        str(data.get("amount_total") or ""),
        str(data.get("currency") or ""),
    ]
    for item in data.get("line_items") or []:
        if isinstance(item, dict):
            parts.append(str(item.get("description") or ""))
            parts.append(str(item.get("quantity") or ""))
            parts.append(str(item.get("total") or ""))
    return " ".join(part for part in parts if part).strip()


def embed_text(text: str, input_type: str) -> list[float]:
    if not COHERE_API_KEY:
        raise RuntimeError("COHERE_API_KEY is not set")
    if not text:
        raise RuntimeError("Invoice text is empty")
    response = httpx.post(
        "https://api.cohere.com/v2/embed",
        headers={
            "Authorization": f"Bearer {COHERE_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": COHERE_EMBED_MODEL,
            "texts": [text],
            "input_type": input_type,
            "embedding_types": ["float"],
            "output_dimension": EMBEDDING_DIMENSIONS,
        },
        timeout=30,
    )
    response.raise_for_status()
    payload = response.json()
    embeddings = ((payload.get("embeddings") or {}).get("float")) or []
    if not embeddings or len(embeddings[0]) != EMBEDDING_DIMENSIONS:
        raise RuntimeError("Cohere returned an unexpected embedding")
    return embeddings[0]
