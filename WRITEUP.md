# Replay — Technical Writeup

## Problem & Approach

Finance leaders often tighten corporate card controls without knowing the review burden placed on managers. Replay answers a concrete question: *"If auto-approval drops from $500 to $200, how many extra reviews per week hit managers, and how does $300 compare?"*

Replay re-evaluates 24 weeks of deterministic multi-currency purchases (`USD`, `BRL`, `MXN`) against the server-owned current policy and a proposed policy. Over the default 12-week window (`1,200` purchases), lowering only the auto-approval limit from `$500` to `$200` adds **`+30.3` reviews per week** (`+363` total), whereas `$300` adds **`+19.8` per week** (`+238` total).

## Key Engineering Choices & Trade-offs

1. **Compact, auditable core (~401 lines):** Contract types (`contract.ts`), single-purchase evaluation (`evaluate.ts`), linear aggregation (`aggregate.ts`), and request validation (`validate.ts`) total 401 lines with every function under 40 lines.
2. **Single-pass integer FX math:** Foreign amounts convert once via `BigInt` half-cent-up division (`floor((minor * rate + 500,000) / 1,000,000)`). Strict `>` thresholds, spend totals, detail views, and CSV rows share that exact integer, avoiding floating-point drift.
3. **Same-origin `node:http` + React-only runtime:** Using built-in `node:http` and plain SVG charts keeps production dependencies limited to `react` and `react-dom`. Local production (`npm start`), HTTP tests, Playwright, and Vercel functions run the exact same handler.
4. **Trade-offs:** In-memory linear scanning fits thousands of rows cleanly without a database, though multi-million-row ledgers would require indexed SQL pre-aggregation. Replaying historical spend also assumes cardholder behavior does not adapt after rule changes, and `localStorage` scenarios trade cross-device sharing for zero-auth privacy.

## AI Usage & Verification

- **Author-specified:** Problem framing, business rules R1–R9, integer FX formula, four `"Northstar"` demo cases, API/error contracts, ~400-line core budget, TypeScript 7 requirement, and `AGENTS.md` rules.
- **AI-implemented & decided:** Seeded 2,400-row dataset, `BigInt` conversion and UTC epoch-day bucketing, handwritten validator, `node:http` server/CSV exporter, React/SVG UI with monotonic sequence freshness guards, Biome linting (compatible with TypeScript `7.1.2`), test suites, and documentation drafts.
- **Automated verification:** Verified with `npm run typecheck` (TypeScript `7.1.2`), `npm run lint` (`biome lint --error-on-warnings`), `npm test` (Vitest unit boundary calculations and paginated HTTP totals consistency across all pages), and `npm run test:e2e` (Chromium Playwright against production build covering desktop/mobile viewports, CSV export, `localStorage` tampering, errors, and out-of-order responses).
- **Author review:** TODO(author) — Manually verify UI flow at recording resolution, spot-check hand-calculated FX/threshold unit tests in `tests/unit/evaluate.test.ts`, confirm live deployment URL after `npx vercel login`, and record final sign-off here before running `npm run package`.

## Next Step

Connect read-only ledger snapshots with indexed SQL window aggregation and cardholder split-transaction sensitivity bands.
