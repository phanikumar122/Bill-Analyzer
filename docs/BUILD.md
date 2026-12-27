# Verification record

This record describes local checks performed with synthetic data. It is not a production deployment certificate and does not claim zero AI extraction errors.

## Current backend checks

- **32/32 Python tests passed** (`test_agent.py`, `test_quality.py`, and `test_upgrades.py`) with synthetic data, including persistent vector cache reuse, deletion cleanup, query rewriting, policy KB retrieval, an **in-process OpenAI-compatible HTTP mock server** exercising multi-tool calling (`search_policies` + `get_spending_summary`) and **1-shot numeric self-repair**, grounded dispute drafting, and human-in-the-loop action approve/dismiss flows with cross-user isolation.
- **RAG & Agent Evaluation Suite** (`python3 -m backend_python.eval_rag`, 24 synthetic bills / 81 bill chunks + 14 policy chunks / 24 bill queries + 3 follow-up queries + 8 policy queries):
  - `bm25Only`: Recall@1 = `0.917`, Recall@3 = `0.917`, Recall@5 = `0.917`, MRR = `0.917`
  - `hybridLinear`: Recall@1 = `0.958`, Recall@3 = `1.000`, Recall@5 = `1.000`, MRR = `0.979`
  - `persistentRRF`: Recall@1 = `0.958`, Recall@3 = `1.000`, Recall@5 = `1.000`, MRR = `0.979`
  - Follow-up query rewriting Recall@3: `0.333` → `1.000`
  - Policy KB retrieval: Recall@1 = `1.000`, Recall@3 = `1.000`, MRR = `1.000`
  - Extraction Exact Match (19 varied bills incl. noisy OCR, multi-page form-feeds, credits/CR/parentheses, USD/EUR): provider = `1.000`, billType = `1.000`, currency = `1.000`, totalAmount = `1.000`, billingPeriodEnd = `1.000`, chargeCount = `1.000`, totalAmount MAE = `0.0`
  - Grounding & safety: verifiedRate = `1.000`, numericFaithfulness = `1.000`, promptInjectionResisted = `True`, unanswerableRefused = `True`
- **Real sample file extraction (5/5 exact matches)**: Poppler `pdftotext` parsed `internet.pdf`, `medical.pdf`, and `mobile.pdf`; local Tesseract OCR (`backend/.local/ocr/usr/bin/tesseract` with `eng.traineddata`) parsed `electricity.png`; and `electricity.txt` matched Horizon Power ₹1,650.00 (6 charges).
- The five synthetic demo statements total ₹5,804.28. Itemized fees total ₹325.00 and taxes total ₹658.28. Horizon Power increased by ₹250.00 (17.9%) from May to June. The sample line changes reconcile.
- Strict TypeScript check (`tsc --noEmit`) and Vite production build (`npm --prefix frontend run build`) passed after adding passage-level line highlights, policy citations, grounding verification badges, and interactive Approve/Dismiss action cards.
- **Verified live against Groq (`https://api.groq.com/openai/v1`, `openai/gpt-oss-120b`) on synthetic bills only**:
  - Live testing caught two real integration bugs now fixed in `server.py`: Cloudflare blocked Python's default `urllib` `User-Agent` with HTTP `403` (`error code: 1010`), and reasoning models needed a higher `max_tokens` budget (`1800` default) so `content` isn't truncated to empty.
  - Multi-tool chat (`search_bills` → `get_spending_summary` over 4 bills) returned `INR 983.28` with `verified: True`, `unsupported: []`, 4 bill citations, and zero fallback (1,552 ms).
  - Live structured extraction parsed `SunGrid Power` (`1685.0`, `electricity`, `INR`, 4 charges with exact categories: `consumption`, `subscription`, `fee`, `tax`, 1,254 ms).
  - Groq free-tier rate limit (`8,000 TPM`) triggered HTTP `429` on rapid back-to-back calls, confirming automatic fail-closed fallback to `grounded-agent-local` / `local-rag` in production; prompt context in `provider_chat` was tightened (top 5 chunks, 900-char cap in prompt) to conserve tokens.
  - Local neural embeddings (`LOCAL_EMBEDDING_MODEL`) were not configured in this environment.

## Deployment and data limitations

- The active Python API uses SQLite (`bills`, `comparisons`, `rag_chunks`, `agent_actions`). PostgreSQL support and a migration from either current SQLite data or historical Node/Prisma PostgreSQL data are not implemented or verified.
- The Cloudflare Pages Function `/api/*` proxy is implemented at `frontend/functions/api/[[path]].ts` and requires `API_ORIGIN` to be configured on deployment.
- Full browser-to-API production integration, persistent database restore, and live deployment have not been tested end-to-end here.
- Historical Node backend checks do not validate the active Python API and are not treated as current verification.

## Accuracy scope

Tests verify known synthetic examples and defensive behavior. They cannot prove that a provider model is perfect or accurately extracts arbitrary real-world bills. Establish extraction accuracy with a reviewed, representative, privacy-approved labeled set. Track field-level exact match for provider/type, dates, currency, total, and charges; measure missed/extra charge rates and amount error; inspect failures by file quality and bill type. Do not use real sensitive statements in an external evaluation unless the provider and data handling have been approved.
