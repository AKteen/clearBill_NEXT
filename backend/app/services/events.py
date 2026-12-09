from app.services.supabase import db


def log_event(invoice_id: str, actor: str | None, action: str, metadata: dict | None = None) -> None:
    db().table("audit_events").insert({
        "invoice_id": invoice_id,
        "actor": actor,
        "action": action,
        "metadata": metadata or {},
    }).execute()
