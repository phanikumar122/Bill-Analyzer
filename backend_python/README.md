# Smart Bill Analyzer Python API

The dependency-free Python 3 API preserves the frontend's `/api` contract. It is the active backend. Its current persistence implementation is SQLite; PostgreSQL support has not yet been implemented.

## Local setup

From the repository root:

```sh
python3 backend_python/server.py
```

The API listens on `http://127.0.0.1:4000`. Vite proxies `/api` to it during local development. Configure `PORT` and `HOST` if needed. SQLite defaults to `backend/bills.sqlite`; set `SQLITE_PATH` to a private writable file path, or `:memory:` for tests.

Install Poppler (`pdftotext`) for digital PDF extraction. ImageMagick and Tesseract are optional tools for scanned documents/images. Original uploads are parsed in memory and are not retained as files by the current API; extracted bill text and structured records are stored in SQLite.

## SQLite deployment and optional PostgreSQL migration

`Store` in `server.py` uses Python's standard `sqlite3` module and SQLite-specific SQL. SQLite is the selected storage for the initial deployment. Run one API instance on the VPS and set `SQLITE_PATH` to a private, persistent local disk path outside the static frontend directory. Back up the file and test restoration. Cloudflare Pages does not store or serve this database file; the Python API on the VPS reads and writes it.

PostgreSQL is not required for the initial deployment. If the project later needs multiple API instances or a managed relational database, add a PostgreSQL adapter and schema migrations first. Preserve transactionality, user isolation, foreign keys, unique email behavior, account deletion, bill retention, and comparisons. Add tests that run against an actual PostgreSQL service. The former Node/Prisma PostgreSQL setup is not used by this Python API and is not automatically migrated. See [deployment and storage guidance](../docs/DEPLOYMENT.md).

## AI feature and privacy

AI is optional and server-side. Local deterministic parsing, anomaly rules, comparisons, and fallback chat continue to work without provider credentials. The app uses an OpenAI-compatible chat-completions provider when configured. Current defaults are NousAI at `https://nousai.site/api/v1` with model `openai/gpt-oss-120b`; confirm provider availability, terms, pricing, and data handling before production use.

Optional environment variables:

| Variable | Purpose |
| --- | --- |
| `NOUS_API_KEY` | Provider secret, read only by the Python API. `AI_API_KEY` is a compatibility fallback. |
| `AI_BASE_URL` | OpenAI-compatible provider endpoint. |
| `AI_MODEL` | Model name available at the configured endpoint. |
| `AI_CONFIG_PATH` | Local AI configuration path; protect it as a secret. |
| `AI_ADMIN_USER_ID` | Optional user ID allowed to manage saved AI settings. |
| `LOCAL_EMBEDDING_MODEL` | Optional installed model served by a trusted local OpenAI-compatible embedding endpoint. |
| `LOCAL_EMBEDDING_PORT` | Local embedding endpoint port, defaults to `11434`. |

Never put provider credentials in frontend variables, Pages configuration exposed to browsers, source control, or logs. Use your VPS secret manager or a root-readable service environment file. `APP_ORIGIN` is currently not enforced; configure a stable random `JWT_SECRET` of at least 32 characters. Production startup requires that secret and uses secure session cookies.

When a user enables **Use NousAI for this bill**, the backend sends extracted statement text (up to the configured prompt limit) and local parse context to the provider for parsing. The checkbox is only offered when AI is configured; the API also requires AI parsing to be enabled. Provider chat may send bill details and relevant statement passages. Review the provider's data retention, training, location, and processing terms before use with financial or medical documents. Users must review extracted fields against the original. Model output is not guaranteed accurate.

A provider failure or invalid response falls back to local analysis. Tests verify that fallback using mocks, not a live model. The response/analysis engine fields indicate provider versus local behavior where surfaced by the UI. Use synthetic data for live-provider smoke checks first.

## Live model tool-call check

For a trusted local OpenAI-compatible server with tool-calling support, set `AI_BASE_URL` to its loopback `/v1` endpoint and `AI_MODEL` to an installed model:

```sh
export AI_BASE_URL=http://127.0.0.1:11434/v1
export AI_MODEL=llama3.2
python3 -m backend_python.check_local_agent
```

The check uses synthetic statements in memory and requires a real model call to the spending tool, INR 983.28 in the answer, and all four supporting bill citations. It tests chat/tool use, not bill extraction quality. No model is downloaded by the script. Do not expose a local model server to the public internet.

## Retrieval and evaluations

`retrieval.py` ranks statement, charge, overview, and finding passages using BM25 plus cosine similarity of sparse vectors built from a finite billing vocabulary. Optional dense embeddings can augment the offline ranking when `LOCAL_EMBEDDING_MODEL` is set and an installed trusted local server is available. The backend sends the query and scoped passages in batches to `http://127.0.0.1:11434/v1/embeddings`; no provider key is attached. Dense vectors are recomputed per query and discarded. Large queries, service failures, and invalid vectors fall back to offline ranking.

Run the offline suite from the repository root:

```sh
SQLITE_PATH=:memory: LOCAL_EMBEDDING_MODEL="" python3 -m unittest discover -s backend_python -v
```

The suite checks deterministic amounts, charge categories, expected retrieval hits, source IDs, simulated provider tool calls, fallback behavior, and HTTP handler routes. It uses SQLite, synthetic data and mocked provider responses. A passing suite does not establish live-model accuracy, compatibility with a future PostgreSQL adapter, or zero extraction errors. Build a labeled evaluation set of representative documents before making accuracy claims.

## API deployment

For the planned Cloudflare Pages + VPS layout, a Pages Function must proxy same-origin `/api/*` requests to the API and preserve session cookie headers. That proxy is not included in this repository yet. `APP_ORIGIN` is currently declared but not enforced by the Python API, so it is not a CORS or access-control mechanism. Keep the Python listener private behind TLS reverse proxying and enforce origin/network policy in the proxy layer until API-side origin validation is implemented.

For the initial deployment, use the current API with a private persistent SQLite file and a single API instance. Set `SQLITE_PATH` to a service-owned directory on the VPS, back up the database file, and test restoration. Do not place the database in the static frontend directory. A PostgreSQL adapter and migrations are only needed if you choose to migrate later.

The planned API can keep AI enabled: the Python process on the VPS calls the provider directly. Keep provider keys on the VPS. Keep browser-to-API routing, database migration, authentication cookies, upload limits, backups, and data retention in the release checklist; see [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).

## Grafana and metrics

Grafana can run on the VPS with Prometheus and `node_exporter` to monitor host health. The API currently provides only `/api/health`, not Prometheus metrics. Add a protected metrics endpoint and bounded-cardinality instrumentation before expecting Grafana dashboards for API request rates, errors, latency, or AI provider usage. Never put bill/user identifiers, filenames, or prompt text into metric labels. See the [Grafana monitoring checklist](../docs/DEPLOYMENT.md#grafana-monitoring).
