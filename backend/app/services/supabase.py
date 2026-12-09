from contextvars import ContextVar

from supabase import create_client

from app.config import SUPABASE_KEY, SUPABASE_URL

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)

_token: ContextVar[str | None] = ContextVar("supabase_token", default=None)
_scoped: ContextVar[tuple | None] = ContextVar("supabase_scoped", default=None)


def set_request_token(token: str | None) -> None:
    _token.set(token)
    _scoped.set(None)


def db():
    token = _token.get()
    if not token:
        return supabase
    cached = _scoped.get()
    if cached and cached[0] == token:
        return cached[1]
    client = create_client(SUPABASE_URL, SUPABASE_KEY)
    client.postgrest.auth(token)
    _scoped.set((token, client))
    return client
