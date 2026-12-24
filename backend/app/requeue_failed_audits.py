from app.services.supabase import db
from app.workers.tasks import process_invoice


def failed_with_unauthorized(invoice: dict) -> bool:
    trace = invoice.get("agent_trace") or []
    text = " ".join(str(item.get("outcome") or "") for item in trace if isinstance(item, dict))
    stop = ((invoice.get("audit_result") or {}).get("investigation") or {}).get("stop_reason") or ""
    blob = f"{text} {stop}".lower()
    return "401" in blob or "unauthorized" in blob


def main() -> None:
    rows = (
        db()
        .table("documents")
        .select("id, status, agent_trace, audit_result")
        .in_("status", ["needs_review", "processing"])
        .execute()
        .data
        or []
    )
    queued = 0
    for row in rows:
        if row.get("status") != "processing" and not failed_with_unauthorized(row):
            continue
        db().table("documents").update({
            "status": "processing",
            "audit_result": {},
            "agent_trace": [],
            "extracted_data": {},
        }).eq("id", row["id"]).execute()
        process_invoice.delay(row["id"])
        queued += 1
    print(f"requeued {queued}")


if __name__ == "__main__":
    main()
