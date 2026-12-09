from celery import Celery

from app.config import CELERY_BROKER_URL, CELERY_RESULT_BACKEND

celery = Celery(
    "clearbill",
    broker=CELERY_BROKER_URL,
    backend=CELERY_RESULT_BACKEND,
)

app = celery

celery.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    task_track_started=True,
    broker_connection_retry_on_startup=True,
    timezone="UTC",
)

import app.workers.tasks  # noqa: E402,F401
