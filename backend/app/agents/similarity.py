from app.agents.checks import check_result
from app.config import MIN_EMBEDDED_INVOICES, VECTOR_MATCH_THRESHOLD
from app.services.embeddings import embed_text, invoice_text
from app.services.supabase import db


def check_vector_similarity(org_id: str, invoice_id: str, data: dict) -> dict:
    text = invoice_text(data)
    if not text:
        return {
            "embedding": None,
            "matches": [],
            "result": check_result(
                "vector_similarity",
                "insufficient_data",
                "Extracted invoice text is empty, so no embedding was created.",
            ),
        }

    try:
        stored = embed_text(text, "search_document")
        query = embed_text(text, "search_query")
    except Exception as exc:
        return {
            "embedding": None,
            "matches": [],
            "result": check_result(
                "vector_similarity",
                "insufficient_data",
                f"Vector similarity could not run: {exc}",
            ),
        }

    try:
        db().table("documents").update({"embedding": stored}).eq("id", invoice_id).execute()
        counted = (
            db().table("documents")
            .select("id")
            .eq("organization_id", org_id)
            .neq("id", invoice_id)
            .not_.is_("embedding", "null")
            .execute()
        )
        embedded_count = len(counted.data or [])
        if embedded_count < MIN_EMBEDDED_INVOICES:
            return {
                "embedding": stored,
                "matches": [],
                "result": check_result(
                    "vector_similarity",
                    "insufficient_data",
                    f"Only {embedded_count} other invoices have embeddings. At least {MIN_EMBEDDED_INVOICES} are required.",
                    evidence={"embedded_count": embedded_count},
                ),
            }
        matched = db().rpc(
            "match_invoice_embeddings",
            {
                "query_embedding": query,
                "match_org": org_id,
                "exclude_id": invoice_id,
                "match_threshold": VECTOR_MATCH_THRESHOLD,
                "match_count": 5,
            },
        ).execute()
        matches = [
            {"matched_invoice_id": row["id"], "similarity": round(float(row["similarity"]), 4)}
            for row in (matched.data or [])
        ]
    except Exception as exc:
        return {
            "embedding": stored,
            "matches": [],
            "result": check_result(
                "vector_similarity",
                "insufficient_data",
                f"Vector search could not run: {exc}",
            ),
        }
    if matches:
        best = matches[0]
        result = check_result(
            "vector_similarity",
            "flag",
            "Similar historical invoices were found.",
            evidence={"matches": matches, "threshold": VECTOR_MATCH_THRESHOLD},
            record_ids=[item["matched_invoice_id"] for item in matches],
            score=best["similarity"],
        )
    else:
        result = check_result(
            "vector_similarity",
            "pass",
            "No historical invoice met the similarity threshold.",
            evidence={"embedded_count": embedded_count, "threshold": VECTOR_MATCH_THRESHOLD},
        )
    return {"embedding": stored, "matches": matches, "result": result}
