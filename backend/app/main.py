from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.account import router as account_router
from app.api.routes.audit import router as audit_router
from app.api.routes.decisions import router as decisions_router
from app.api.routes.documents import router as documents_router
from app.api.routes.policies import router as policies_router
from app.api.routes.upload import router as upload_router

app = FastAPI(title="ClearBill API", version="3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://clear-bill-next.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Type", "Content-Disposition"],
)

app.include_router(account_router, prefix="/api")
app.include_router(upload_router, prefix="/api")
app.include_router(documents_router, prefix="/api")
app.include_router(decisions_router, prefix="/api")
app.include_router(policies_router, prefix="/api")
app.include_router(audit_router, prefix="/api")


@app.get("/health")
def health():
    return {"status": "ok", "version": "3.0"}
