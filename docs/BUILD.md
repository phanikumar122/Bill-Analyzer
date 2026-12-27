# Verification record

This record describes local checks performed with synthetic data. It is not a production deployment certificate and does not claim zero AI extraction errors.

## Current backend checks

- The Python suite passed 25 tests with synthetic data. Nine retrieval prompts matched their expected first bill. Provider responses, tool calls, and embedding responses were simulated.
- In-process HTTP handler tests exercised guest login, five demo statements, chat routes, invalid comparisons, pasted text, and separation of demo and personal spending.
- The five synthetic statements total ₹5,804.28. Itemized fees total ₹325.00 and taxes total ₹658.28. Horizon Power increased by ₹250.00 (17.9%) from May to June. The sample line changes reconcile.
- The mobile, medical, and internet sample PDFs were extracted with Poppler. Parsed line sums matched their sample statement totals.
- The TypeScript check and Vite production build passed. Playwright exercised built chat screens with intercepted synthetic responses at 1300 × 850 and 375 × 812. Checks included source navigation, keyboard interaction, reduced motion, and horizontal overflow.
- No live provider response was available in that verification run. Live AI extraction, live AI chat, live embeddings, axe, and Lighthouse were not verified.

## Deployment and data limitations

- The active Python API uses SQLite. PostgreSQL support and a migration from either current SQLite data or historical Node/Prisma PostgreSQL data are not implemented or verified.
- The Cloudflare Pages + VPS target requires a Pages Function `/api/*` proxy. That proxy is not implemented in this repository, so a Cloudflare deployment is not yet an end-to-end production deployment.
- Full browser-to-API production integration, persistent database restore, a production deployment, and the full live OCR-binary matrix have not been tested.
- Historical Node backend checks do not validate the active Python API and are not treated as current verification.

## Accuracy scope

Tests verify known synthetic examples and defensive behavior. They cannot prove that a provider model is perfect or accurately extracts arbitrary real-world bills. Establish extraction accuracy with a reviewed, representative, privacy-approved labeled set. Track field-level exact match for provider/type, dates, currency, total, and charges; measure missed/extra charge rates and amount error; inspect failures by file quality and bill type. Do not use real sensitive statements in an external evaluation unless the provider and data handling have been approved.
