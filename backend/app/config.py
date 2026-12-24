from dotenv import load_dotenv
import os

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_TEXT_MODEL = os.getenv("GROQ_TEXT_MODEL", "openai/gpt-oss-120b")
GROQ_VISION_MODEL = os.getenv("GROQ_VISION_MODEL", "qwen/qwen3.8-27b")
COHERE_API_KEY = os.getenv("COHERE_API_KEY")
COHERE_EMBED_MODEL = os.getenv("COHERE_EMBED_MODEL", "embed-v4.0")
EMBEDDING_DIMENSIONS = int(os.getenv("EMBEDDING_DIMENSIONS", "1536"))
VECTOR_MATCH_THRESHOLD = float(os.getenv("VECTOR_MATCH_THRESHOLD", "0.82"))
MIN_EMBEDDED_INVOICES = int(os.getenv("MIN_EMBEDDED_INVOICES", "3"))
MIN_HISTORY_SAMPLE = int(os.getenv("MIN_HISTORY_SAMPLE", "5"))
MAX_TOOL_CALLS = int(os.getenv("MAX_TOOL_CALLS", "6"))
INVESTIGATION_TIMEOUT_SECONDS = float(os.getenv("INVESTIGATION_TIMEOUT_SECONDS", "45"))
CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME")
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY")
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET")

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/2")
CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/1")

DEFAULT_ORG_ID = os.getenv("DEFAULT_ORG_ID", "00000000-0000-0000-0000-000000000001")
DEFAULT_JOIN_CODE = os.getenv("DEFAULT_JOIN_CODE", "CLEAR01")
ADMIN_EMAILS = [
    email.strip().lower()
    for email in os.getenv("ADMIN_EMAILS", "").split(",")
    if email.strip()
]

MAX_FILE_SIZE = int(os.getenv("MAX_FILE_SIZE", 10485760))
ALLOWED_EXTENSIONS = [
    ext.strip().lower()
    for ext in os.getenv(
        "ALLOWED_EXTENSIONS", "pdf,png,jpg,jpeg,gif,bmp,tiff"
    ).split(",")
    if ext.strip()
]
UPLOAD_HOURLY_LIMIT = int(os.getenv("UPLOAD_HOURLY_LIMIT", "30"))
GROQ_TIMEOUT_SECONDS = float(os.getenv("GROQ_TIMEOUT_SECONDS", "30"))
