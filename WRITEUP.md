# Replay — Technical Writeup

## Problem & Approach

A finance lead considering a tighter auto-approval limit needs to know whether managers can absorb the extra review queue. Counting every purchase above a proposed limit overstates the workload because many purchases already require review due to missing receipts or the existing limit.

Replay applies both the server-owned current policy and a proposed policy to the same 24 weeks of multi-currency purchases (`USD`, `BRL`, `MXN`) and counts outcome transitions. Across the default 12-week window (`1,200` purchases), cutting the limit from `$500` to `$200` adds **`+30.3` reviews per week** (`+363` total), whereas `$300` adds **`+19.8` per week** (`+238` total)—avoiding `125` extra reviews.

## Design Choices & Trade-offs

- **Compact 401-line core:** Contract types (`contract.ts`), single-purchase evaluation (`evaluate.ts`), linear aggregation (`aggregate.ts`), and boundary validation (`validate.ts`) total 401 lines with every function under 40 lines.
- **Single-pass integer FX math:** Foreign amounts convert once into USD cents via `BigInt` half-cent-up division (`floor((minor * rate + 500,000) / 1,000,000)`). Both policies, summary totals, detail views, and CSV rows share that integer. `Blocked` overrides `Review` while preserving all triggered reasons, so `Review → Blocked` removes one item from the human queue.
- **Same-origin `node:http` + React-only runtime:** Production `dependencies` contain only `react` and `react-dom`. In-memory scanning keeps the demo deterministic without a database, trading multi-million-row SQL indexing for zero-infrastructure reproducibility. Replay assumes unchanged cardholder behavior, affected spend measures changed volume rather than savings, and scenarios stay in browser `localStorage` without cross-device sync.

## AI Usage & Verification

- **Author-specified:** Problem framing, business rules R1–R9, integer FX formula, four `Northstar` demo cases, API/error contracts, TypeScript 7, `AGENTS.md`, and the ~400-line core constraint.
- **AI-implemented & decided:** Seeded 2,400-row dataset, `BigInt` conversion and UTC epoch-day bucketing, `node:http` API/CSV handler, modular React/SVG UI with 10-second timeouts and blocked-storage fallback, Biome setup, test suites, and documentation drafts.
- **Automated verification:** Verified with `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:http` (reconciling summary totals across all paginated rows), `npm run build`, and `npm run test:e2e` (including `PLAYWRIGHT_BASE_URL=https://replay-policy-simulator.vercel.app npm run test:e2e`).
- **Author review:** Configured repository and Vercel production deployment, commissioned a second-pass audit that caught and fixed a blank screen when `localStorage` is blocked plus a cold-start `dataVersion` guard, and verified the live production simulator.

## Next Step

Validate weekly average and peak review queues against real manager staffing capacity using an anonymized, read-only ledger snapshot.
