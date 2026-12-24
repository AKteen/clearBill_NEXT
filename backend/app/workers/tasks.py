from app.agents.orchestrator import audit_invoice, mark_failed
from app.services.supabase import set_request_token
from app.workers.celery_app import celery


@celery.task(bind=True, max_retries=2, default_retry_delay=10, name="process_invoice")
def process_invoice(self, invoice_id: str, access_token: str | None = None):
    # Always reset: the solo worker would otherwise reuse the previous task's token.
    set_request_token(access_token)
    try:
        audit_invoice(invoice_id)
    except Exception as exc:
        if self.request.retries >= self.max_retries:
            mark_failed(invoice_id, str(exc))
            return
        raise self.retry(exc=exc)
