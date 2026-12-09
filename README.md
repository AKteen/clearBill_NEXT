# ClearBill — Agentic AI Invoice Auditor

> AI-powered invoice processing and compliance auditing. Upload an invoice, get instant extraction, validation, fraud detection, and a compliance score — with explainable AI reasoning.

<img width="866" height="1032" alt="Create a clean, modern flow diagram for an AI Invoice Auditing system called ClearBill  - visual selection (1)" src="https://github.com/user-attachments/assets/37115132-0656-4b8e-be87-dc8b48197ca1" />


---

## What is ClearBill?

ClearBill is an agentic AI system that processes invoices the way a smart accountant would — not just running fixed checks, but *reasoning* about each invoice and deciding which validations to run based on what it finds.

Think SAP Concur, but AI-native.

---

## How it works

### Pipeline v1 (old)
```
Upload → Extract → Validate → Store
```
Fixed order, no intelligence.

### Agentic v2 (this project)
```
Upload → Extract → Agent reasons → Decides tools → Score → Store
```
The AI decides which tools to call based on intermediate results.

---

## Architecture

### Model Routing
| File Type | Model | Why |
|---|---|---|
| PDF | `llama-3.3-70b-versatile` | Text model — reads PyMuPDF extracted text |
| Image / Scan | `llama-4-scout-17b` | Vision model — reads pixels directly |

### Agent Tools
| Tool | Triggers | Purpose |
|---|---|---|
| `extract` | Always | OCR + structured field parsing |
| `validate` | Always | Policy rules, amount limits, date checks |
| `check_vendor` | Always | Past rejection rate from DB |
| `detect_anomaly` | Amount > $1000 OR risky vendor | LLM fraud signal detection |

### Compliance Scoring
```
Start: 100 points
High severity violation:   -30
Medium severity violation: -15
Low severity violation:    -5

Approved: score ≥ 70 AND no high violations AND no content warnings
```

---

## Tech Stack

### Backend
| Layer | Tech |
|---|---|
| Framework | FastAPI + Python |
| AI Models | Groq (Llama 3.3 70B + Llama 4 Scout) |
| Database | Supabase (PostgreSQL) |
| File Storage | Cloudinary |
| PDF Processing | PyMuPDF |

### Frontend
| Layer | Tech |
|---|---|
| Framework | Next.js 13 (App Router) |
| Styling | Inline styles + Tailwind |
| Auth | Supabase Auth |
| HTTP | Axios |

---

## Features

- **Smart model routing** — PDF vs image → different Groq LLM automatically
- **Agentic tool selection** — anomaly detection only runs when needed
- **Currency aware** — INR, EUR, GBP, AED converted to USD before limit checks
- **Duplicate detection** — SHA-256 hashing prevents reprocessing
- **Explainable AI** — every decision comes with plain English reasoning
- **Chat interface** — upload triggers inline audit result cards
- **Full audit trail** — rejected invoices saved for compliance history
- **Responsive** — works on mobile with bottom navigation

---

## Project Structure
```
clearbill-v2/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── agents/          # orchestrator, extraction, duplicate, policy, vendor, anomaly
│   │   ├── api/routes/      # upload, documents, decisions, policies
│   │   ├── services/        # groq, cache, fx, cloudinary
│   │   └── workers/         # Celery process_invoice
│   └── Dockerfile
├── frontend/
│   └── app/
│       ├── dashboard/page.js
│       └── admin/page.js
└── docker-compose.yml       # api, worker, redis, frontend
```

---

## Database Schema
```sql
documents (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES auth.users,
  original_filename text,
  file_type text,
  file_hash text UNIQUE,        -- duplicate detection
  cloudinary_url text,          -- kept for every invoice
  status text,                  -- processing | needs_review | approved | rejected | flagged
  created_at timestamptz
)
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/upload` | Store the file and return 202 plus invoice id |
| GET | `/api/documents` | Employee sees own invoices; admin sees the org |
| GET | `/api/documents/{id}` | Invoice detail, polled while status is processing |
| POST | `/api/invoices/{id}/decision` | Admin approve, reject, or flag |
| GET | `/api/policies` | Org policies |
| PUT | `/api/policies/{id}` | Admin edits a policy and clears the cache |
| GET | `/api/me` | Current role |
| GET | `/api/audit/stats` | Scores for the caller's scope |
| GET | `/health` | Health check |

---

## Local Setup

Apply [backend/app/db/schema.sql](backend/app/db/schema.sql) once in the Supabase SQL editor. Put an admin address in `ADMIN_EMAILS`.

### Docker
```bash
docker compose up --build
```
API on port 8000, worker, Redis, and the frontend on port 3000. The API and worker read `backend/.env` through the mounted folder.

### Backend
```bash
cd backend
python -m venv clearbill
clearbill\Scripts\activate
pip install -r requirements.txt
copy .env.example .env

uvicorn app.main:app --reload
celery -A app.workers.celery_app worker --loglevel=info --pool=solo
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### Environment Variables

**Backend `.env`**
```
SUPABASE_URL=
SUPABASE_KEY=
GROQ_API_KEY=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
REDIS_URL=redis://localhost:6379/2
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/1
ADMIN_EMAILS=
```

**Frontend `.env.local`**
```
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

---

## Deployment

| Service | Platform |
|---|---|
| Backend | Render |
| Frontend | Vercel |
| Database | Supabase |
| Storage | Cloudinary |

---


## Built with
- [Groq](https://groq.com) — LLM inference
- [Supabase](https://supabase.com) — Database + Auth
- [Cloudinary](https://cloudinary.com) — File storage
- [PyMuPDF](https://pymupdf.readthedocs.io) — PDF processing
