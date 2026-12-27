# Cloudflare Pages + VPS Deployment

## Recommended layout

```text
Browser
  | same origin requests
Cloudflare Pages static site + Pages Function proxy
  | HTTPS request
Python API on VPS (Caddy/Nginx, systemd, firewall)
  | local file access
SQLite database on persistent VPS storage
  | optional outbound HTTPS
AI provider (only if enabled)
```

Planned monitoring alongside the VPS:

```text
VPS host -> node_exporter -> Prometheus -> Grafana dashboards and alerts
Python API -> protected metrics endpoint (planned)
```

Cloudflare serves the built React and Vite files. The Pages Function forwards API requests to the VPS so the browser keeps a same-origin session cookie and the Python API does not need broad cross-origin access. The API reads and writes its SQLite file on the VPS. Keep that file outside the static frontend directory and keep provider secrets on the VPS.

## Important current-state gaps

The repository now includes the Cloudflare Pages `/api/*` proxy function (`frontend/functions/api/[[path]].ts`) and Option A VPS templates under `deploy/` (`Caddyfile`, `api.env.example`, `smart-bill-api.service`, and `backup-sqlite.sh`), but they still need to be configured with your domains, secrets, and hosting accounts and verified end-to-end:

- The frontend uses relative `/api` URLs and Vite's proxy only works during local development. In production on Cloudflare Pages (with Root directory set to `frontend`), `frontend/functions/api/[[path]].ts` forwards method, path, query, buffered request body with explicit `Content-Length`, and required headers to `API_ORIGIN`, and returns status, body, and `Set-Cookie` headers while enforcing same-origin checks on unsafe methods. Do not put an API key in Pages/browser configuration.
- The active Python `Store` uses SQLite (`sqlite3` and `SQLITE_PATH`). This is the selected database for the initial deployment. Use one API instance and persistent local VPS storage. PostgreSQL is an optional future migration, not a deployment prerequisite.
- `backend/` may contain an old database/configuration. The former Node/Prisma PostgreSQL setup is not used by the current Python API. No migration path is currently implemented.
- Grafana/Prometheus application metrics are not implemented yet; the API only exposes `/api/health`.

Before treating production as ready, deploy the templates with real credentials, run the release verification checks against the live Pages and VPS domains, and test live AI calls with synthetic statements first. Do not put the SQLite file in the static frontend output or rely on an ephemeral filesystem.

## SQLite storage

SQLite is suitable for the current prototype and initial small deployment. The API defaults to `backend/bills.sqlite`; for a VPS service, set `SQLITE_PATH` to a dedicated path such as `/var/lib/smart-bill-analyzer/bills.sqlite`, create the directory with permissions for the service account, and keep it outside the deployed frontend files.

This deployment assumes one API instance and a local persistent filesystem. Do not share the SQLite file across multiple API replicas or place it on a network filesystem. Back up the file on a schedule, retain copies separately from the VPS, and test a restore before depending on it. Protect the file because it contains private account and bill data.

Cloudflare Pages is not a SQLite host. Cloudflare D1 is a separate storage service and is not used by this application; adopting it would require a different data-access implementation.

PostgreSQL remains an optional future migration if the workload needs multiple API instances, higher write concurrency, or managed database operations. The current API cannot connect to PostgreSQL. A future migration requires an adapter, migrations, tests against PostgreSQL, and a verified backup and rollback plan; changing hosting providers or setting `DATABASE_URL` alone will not enable it.

## Cloudflare Pages setup (after adding the proxy)

1. Push the repository to the Git provider connected to Cloudflare Pages.
2. Create a Pages project with the repository root set to `frontend`.
3. Set the production build command to `npm run build` and output directory to `dist`. The build includes TypeScript checking through the existing npm script.
4. Add a Pages Function at the `/api/*` route. Configure its server-side `API_ORIGIN` to the HTTPS VPS API origin, for example `https://api.example.com`. The proxy must preserve the session cookie and must not log request bodies. Test login, logout, upload, PDF download, and deep-link navigation through the Pages hostname.
5. Set a custom site domain. `APP_ORIGIN` is currently declared but not enforced by the Python API; do not treat it as CORS protection. The same-origin Pages Function should forward the required cookie and request headers without adding broad CORS permissions. If direct browser-to-API calls are introduced later, implement exact-origin credentialed CORS and test cookie behavior first.
6. Keep deploy previews from accessing production records. Use a separate test SQLite file and test AI credentials, or disable provider calls on previews.

Cloudflare product configuration changes over time. Review the official [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [Pages Functions](https://developers.cloudflare.com/pages/functions/) documentation during setup.

## VPS API setup

1. Create a dedicated unprivileged Linux user. Install Python 3.10 or newer, Caddy or Nginx, and the OCR tools needed by the document formats you accept: Poppler (`pdftotext`), and optionally ImageMagick and Tesseract. Apply operating-system security updates.
2. Configure a process manager such as systemd to run `python3 backend_python/server.py`, restart on failure, and load secrets from a root-readable environment file or secret manager. Do not put secrets in the repo or under the static web root.
3. Set `NODE_ENV=production`, `HOST=127.0.0.1` (or a private interface reachable only by the proxy), `PORT=4000`, and a persistent `JWT_SECRET` of at least 32 characters, plus appropriate upload/retention settings. `APP_ORIGIN` currently has no enforcement effect. The current server will fail production startup without a valid JWT secret.
4. Set `SQLITE_PATH` to a persistent path such as `/var/lib/smart-bill-analyzer/bills.sqlite`. Create the parent directory and restrict ownership and permissions to the API service account. Do not place the database in the repository's frontend directory.
5. Put the API behind TLS at the reverse proxy. Allow inbound HTTPS only and keep the Python port private. If the API hostname is proxied by Cloudflare, also restrict origin access where practical. The API must accept forwarded `/api` paths from the Pages Function.
6. Configure upload limits and request timeouts at both the edge and VPS proxy consistently. Do not assume an edge upload limit will match the API's 10 MB default.
7. Back up the SQLite database file to storage independent of the VPS and periodically test restoring it. Coordinate backups with writes or use SQLite's supported backup mechanism; do not assume copying an active database file is always a consistent backup.

## AI feature

AI can remain enabled with the frontend on Cloudflare and API on the VPS. The browser calls the VPS only through the same-origin Pages Function; the Python API makes the model request. Configure the provider URL, model, and key on the VPS (for example `AI_BASE_URL`, `AI_MODEL`, and `NOUS_API_KEY`). Never put provider secrets in `VITE_*` variables or Pages client-side code.

AI is optional. Local deterministic extraction, totals, comparisons, and anomaly checks continue to work without it. The upload's **Use NousAI for this bill** option is available only when the API reports AI configured; the backend must also have AI parsing enabled. AI parsing sends extracted bill text to the configured provider. Chat requests can send bill details and relevant text as well. Check the provider's retention, training, region, and data-processing terms before sending sensitive, financial, or medical statements. The application is not a guarantee of correct extraction; review each result against the source document.

Before enabling live AI, use synthetic statements and test: correct field extraction, duplicate line items, negative credits, missing fields, provider timeout/error fallback, prompt-injection text in a statement, and provider outage. Confirm the UI identifies local fallback versus provider output where applicable.

## Optional PostgreSQL migration later

PostgreSQL is not needed for the initial SQLite deployment. If the project later chooses to migrate, the current API does not support PostgreSQL. Before migration:

1. Inventory the current SQLite database and any old PostgreSQL data. Identify which dataset is authoritative; do not assume they match.
2. Design a PostgreSQL schema and adapter preserving account ownership, bill JSON/document data, comparisons, uniqueness, foreign-key behavior, account deletion, retention cleanup, and transactions.
3. Create migrations and adapter tests against PostgreSQL. Keep the current SQLite test path if useful, but do not claim PostgreSQL support based only on SQLite tests.
4. Export a protected backup, migrate into a staging database, validate row counts and representative account/bill records, and test login, isolation, uploads, edits, delete, expiry, and restore.
5. Plan a maintenance window and rollback. Do not dual-write unless an explicit reconciliation strategy is implemented. Keep the source database untouched until the new system has been verified and backed up.

## Release verification

Run local checks before each release:

```sh
python3 -m py_compile backend_python/*.py
SQLITE_PATH=:memory: LOCAL_EMBEDDING_MODEL="" python3 -m unittest discover -s backend_python -v
npm --prefix frontend ci
npm --prefix frontend run build
```

These backend tests use SQLite and synthetic data; they do not verify live AI. Once deployed, verify `GET /api/health`, deep links, registration/login/logout, session persistence, guest demo, bill upload, pasted text, PDF report download, account deletion, upload errors, and server-side ownership isolation. Test phone and desktop layouts, keyboard focus, zoom/reflow, reduced motion, console errors, and horizontal overflow. Run axe/Lighthouse against the trusted deployment with synthetic data. Do not claim full accessibility from automated results alone.

## Operations and security

- Keep database files and backups protected. Keep AI keys, JWT secrets, and service configuration out of Git and logs, and rotate exposed credentials.
- Do not log raw bill text, chat history, account numbers, passwords, or provider authorization headers.
- Restrict API/database network access; keep dependencies and OCR binaries patched.
- Back up the SQLite database file to storage independent of the VPS, define retention and restore objectives, and test restores. If PostgreSQL is adopted later, back it up independently as well.
- Monitor API errors, storage, provider usage, rate limits, and failed uploads. Apply rate limiting and concurrency limits before public launch.
- Keep only the data needed for the product. Set and test deletion/retention behavior across the app and provider.

## Grafana monitoring

Grafana can be part of this project, but it is an operations dashboard and alerting service, not application storage. A practical low-cost setup is Grafana OSS plus Prometheus and `node_exporter` on the VPS. Grafana OSS has no license charge, but you operate and pay for its host and maintenance. Grafana Cloud currently advertises a free tier with usage limits, including 10k metrics, 50 GB each of logs and traces, 3 users, and 14-day retention; verify the live pricing page and account-specific terms before relying on those limits.

**Current limitation:** the Python API exposes `/api/health` only. It does not currently expose Prometheus metrics, structured operational logs, or AI token/cost metrics. `node_exporter` can report host CPU, memory, disk, and network, but it cannot provide application request latency/error rates or AI usage without additional instrumentation. Do not use bill content, account numbers, user emails, or raw request bodies as metric labels or log fields.

Recommended staged setup:

1. Install Prometheus, Grafana OSS, and `node_exporter` on the VPS, or configure a private Prometheus-compatible remote-write path to Grafana Cloud. Pin and update supported releases. Bind Prometheus and exporter ports to loopback/private networking; do not expose them publicly.
2. Scrape `node_exporter` for VPS health. Keep its listener private (commonly port 9100) and allow scraping only from Prometheus. Add dashboards for CPU, memory, filesystem capacity, disk IO, network, and host availability.
3. Instrument the API with a Prometheus client and add a dedicated metrics endpoint before building application dashboards. Track request counts by bounded route/method/status class, request duration histograms, active requests, process health, and provider-call outcome/latency. Do not label metrics with bill IDs, user IDs, filenames, arbitrary paths, or model prompts. Protect the metrics endpoint so it is reachable only by Prometheus.
4. Add alerts for API target down, sustained 5xx rate, high request latency, disk nearing capacity, memory pressure, database connection errors, and backup/restore job failures. Alert to a channel that is actually monitored and test delivery.
5. Configure Grafana authentication, TLS, least-privilege access, and backups of dashboards/provisioning. Keep Grafana admin credentials separate from app credentials. Do not publish dashboards that reveal internal hostnames, customer data, or secrets.
6. Test dashboards with synthetic traffic and verify that no sensitive data appears in metrics, labels, logs, alerts, or screenshots.

Grafana OSS can be run as a service or container on the VPS, but a single VPS remains a shared failure domain: if it is down, its local Grafana and Prometheus may be unavailable too. For external alert visibility, use a remote monitoring service or send alerts off-host. See the official [Grafana installation docs](https://grafana.com/docs/grafana/latest/setup-grafana/installation/), [Prometheus exporter docs](https://prometheus.io/docs/instrumenting/exporters/), [Grafana Cloud pricing](https://grafana.com/pricing/), and [Grafana Cloud free tier overview](https://grafana.com/products/cloud/).
