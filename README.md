# Smart Bill Analyzer

Upload an electricity, mobile, internet or medical bill, review extracted charges, and check for possible billing issues. The five-statement demo uses synthetic data and works without an AI provider. See the [demo walkthrough](docs/DEMO.md), [sample report](docs/SAMPLE-REPORT.pdf), and [verification record](docs/BUILD.md).

Project presentation: [Smart Bill Analyzer — GenAI & Agentic AI (8 slides)](docs/Smart-Bill-Analyzer-GenAI-Agentic-AI.pptx).

Rebuild the presentation with `npm --prefix docs install` followed by `npm --prefix docs run build:presentation`.

## Target deployment

The intended production layout is:

```text
Browser -> Cloudflare Pages (React static files)
       -> same-origin Pages Function /api/* proxy
       -> Python API on your VPS
       -> SQLite database file on persistent VPS storage
       -> optional AI provider called only by the Python API
VPS/Prometheus metrics -> Grafana dashboards and alerts
```

This is the target layout. The current Python API already uses SQLite and the same-origin Cloudflare Pages Function proxy is now present at `frontend/functions/api/[[path]].ts` (set `API_ORIGIN` in Pages environment variables when deploying). For the initial deployment, keep one API instance and put the SQLite file on persistent VPS storage outside the frontend build directory. Back it up and test restores. PostgreSQL is an optional future migration if the project outgrows this setup; it is not required for the initial deployment.

See [deployment and storage guidance](docs/DEPLOYMENT.md) before creating production data. Cloudflare Pages serves static files; the SQLite database stays on the VPS and is accessed by the Python API. Cloudflare D1 is a separate service and is not used by this application.

## Local development

Requirements: Python 3.10+, Node.js/npm, Poppler (`pdftotext`) for digital PDF extraction. ImageMagick (`magick`) is optional for scanned PDFs; Tesseract may be used for image OCR.

Run from the repository root in two terminals:

```sh
# Terminal 1: API
python3 backend_python/server.py
```

```sh
# Terminal 2: frontend
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://localhost:5173` and select **Try demo**. Vite proxies `/api` to `127.0.0.1:4000`. The active API uses SQLite at `backend/bills.sqlite` by default; use `SQLITE_PATH` to select a private file path. Set `SQLITE_PATH=:memory:` for tests. Existing PostgreSQL data from the former Node/Prisma application is not read or migrated by the current Python API.

## Configuration

| Variable | Purpose |
| --- | --- |
| `HOST` | API bind address; defaults to `127.0.0.1`. |
| `PORT` | API port; defaults to `4000`. |
| `SQLITE_PATH` | SQLite file path; current storage implementation only. |
| `NODE_ENV` | Set to `production` on the VPS. |
| `APP_ORIGIN` | Legacy/configuration value with local default `http://localhost:5173`; currently not enforced by the Python API. Do not rely on it as a CORS or access-control setting. |
| `JWT_SECRET` | Stable random secret, at least 32 characters in production. |
| `MAX_UPLOAD_MB` | Upload limit, defaults to 10 MB (maximum 25 MB). |
| `RETENTION_DAYS` | Retention window for bill records. |
| `NOUS_API_KEY` | Optional provider key, backend only. `AI_API_KEY` is a compatibility fallback. |
| `AI_BASE_URL` | Optional OpenAI-compatible primary provider URL (e.g., `https://api.groq.com/openai/v1`). |
| `AI_MODEL` | Optional primary provider model name (e.g., `openai/gpt-oss-120b`). |
| `GEMINI_API_KEY` | Optional Google Gemini fallback key, used automatically when the primary hits HTTP 429/5xx/timeout. |
| `AI_FALLBACK_BASE_URL` | Optional fallback OpenAI-compatible URL; defaults to `https://generativelanguage.googleapis.com/v1beta/openai`. |
| `AI_FALLBACK_MODEL` | Optional fallback model name; defaults to `gemini-2.5-flash`. |
| `AI_FALLBACK_API_KEY` | Optional explicit fallback key overriding `GEMINI_API_KEY`. |
| `AI_CONFIG_PATH` | Optional local AI settings file path. Protect it as a secret. |
| `AI_ADMIN_USER_ID` | Optional user allowed to manage AI settings. |
| `LOCAL_EMBEDDING_MODEL` | Optional model already served by a trusted loopback embedding server. |
| `LOCAL_EMBEDDING_PORT` | Local embedding server port; defaults to `11434`. |

Never put provider credentials in frontend variables, source control, browser requests, or logs. AI is optional: deterministic local parsing and analysis remain available without a provider. The upload checkbox sends extracted statement text to the configured provider when AI parsing is enabled. See [AI privacy and setup](backend_python/README.md#ai-feature-and-privacy).

## Architecture and checks

- `frontend/src` is the React/Vite application. `frontend/src/lib/api.ts` calls `/api`; local development routing is in `frontend/vite.config.ts`.
- `backend_python/server.py` is the active Python API. It uses SQLite (`bills`, `comparisons`, `rag_chunks`, `agent_actions`), local deterministic parsing/anomaly rules, OCR utilities, and optional OpenAI-compatible AI calls.
- `backend_python/retrieval.py` implements persistent SQLite vector indexing (384-dim local n-gram/concept float32 vectors + cached optional local neural embeddings), Reciprocal Rank Fusion (RRF), fuzzy typo expansion, conversational query rewriting, and passage-level line/page citations.
- `backend_python/knowledge_base.py` provides a 14-entry educational reference policy corpus (`[P-...]`) indexed into the same SQLite store for billing explanations, GST/tax notes, and dispute checklists (`GET /api/knowledge` and the `search_policies` agent tool).
- `backend_python/agent.py` provides numeric & citation grounding verification (with 1-shot LLM self-repair), evidence- and policy-grounded dispute drafting, and human-in-the-loop action proposals (`GET /api/actions`, `POST /api/actions/{id}/approve|dismiss`).
- Grafana can monitor VPS and application health. The current API only exposes `/api/health`; Prometheus instrumentation is needed for request/error/latency and AI usage dashboards. See the Grafana section in [deployment guidance](docs/DEPLOYMENT.md).
- `backend/` may contain data or settings from prior development. Do not expose it through static hosting. The old Node/Prisma PostgreSQL setup is not active.
- `docs/DEPLOYMENT.md` describes the Cloudflare Pages + VPS target, SQLite operations, optional future PostgreSQL migration, and AI setup.

Run local checks and the RAG evaluation benchmark with synthetic data:

```sh
python3 -m py_compile backend_python/*.py
SQLITE_PATH=:memory: LOCAL_EMBEDDING_MODEL="" python3 -m unittest discover -s backend_python -v
python3 -m backend_python.eval_rag
frontend/node_modules/.bin/tsc -p frontend/tsconfig.json --noEmit
npm --prefix frontend run build
```

The API health endpoint is `GET /api/health`. Tests use synthetic data and simulated provider responses (including an in-process HTTP mock server for the tool-call self-repair loop); they do not prove live external model accuracy. Do not send real customer or medical records to an unapproved provider.
