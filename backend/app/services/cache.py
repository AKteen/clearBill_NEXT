import json
from datetime import datetime, timezone

import redis

from app.config import REDIS_URL, UPLOAD_HOURLY_LIMIT

client = redis.Redis.from_url(REDIS_URL, decode_responses=True)

POLICY_TTL = 60 * 60
VENDOR_TTL = 5 * 60
FX_TTL = 24 * 60 * 60


def cache_get(key: str):
    raw = client.get(key)
    if raw is None:
        return None
    return json.loads(raw)


def cache_set(key: str, value, ttl: int) -> None:
    client.set(key, json.dumps(value, default=str), ex=ttl)


def cache_delete(key: str) -> None:
    client.delete(key)


def allow_upload(user_id: str) -> bool:
    hour = datetime.now(timezone.utc).strftime("%Y%m%d%H")
    key = f"uploads:{user_id}:{hour}"
    count = client.incr(key)
    if count == 1:
        client.expire(key, 60 * 60)
    return count <= UPLOAD_HOURLY_LIMIT
