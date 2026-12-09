# ClearBill — review build

Sign-in, employee and admin pages, and invoice upload. Uploaded files are saved as records. This build does not extract, score, or audit them.

## Run locally

Backend, from `backend/`:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Copy `backend/.env.example` to `backend/.env` and set `SUPABASE_URL` and `SUPABASE_KEY`.

Frontend, from `frontend/`:

```bash
npm install
npm run dev
```

Copy `frontend/.env.local` with:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

Open http://localhost:3000. Sign up creates an employee. Add an email to `ADMIN_EMAILS` and sign in again to open the admin page.

## What works

- Supabase sign up and sign in
- Employee page at `/dashboard` and admin page at `/admin`
- `POST /api/upload` stores a document row with status `uploaded`
- `GET /api/me`, `GET /api/documents`, and `GET /api/documents/{id}`

## Database

`backend/app/db/schema.sql` defines organizations, profiles, and documents. Run it on an empty Supabase project. Do not drop tables on a database that the full app still uses.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Process check |
| GET | `/api/me` | Current profile |
| POST | `/api/upload` | Save a PDF, PNG, or JPG record |
| GET | `/api/documents` | List saved records |
| GET | `/api/documents/{id}` | One record |
