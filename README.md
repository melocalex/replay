# <img src="public/replay.svg" width="28" height="28" alt="" align="absmiddle" /> Replay — Historical Expense Policy Simulator

**Live Demo:** [https://replay-policy-simulator.vercel.app](https://replay-policy-simulator.vercel.app/) · **Design Writeup:** [WRITEUP.md](WRITEUP.md) · **5-Minute Walkthrough:** [DEMO.md](DEMO.md)

Replay answers a concrete operational finance question before a corporate card policy change goes live:

> *"If we lower the auto-approval limit from $500 to $200, how many additional purchases per week will managers have to review? What if we choose $300 instead?"*

Naive threshold queries overstate manager workload because many high-dollar purchases already require review under existing rules (missing receipts or the current limit). Replay evaluates both the **server-owned current policy** and a **proposed policy** against the exact same 24 weeks of multi-currency historical purchases (`USD`, `BRL`, `MXN`), computing exact per-transaction transitions and weekly review queues.

![Replay desktop simulator showing +30.3 additional reviews per week at a $200 auto-approval limit and the four Northstar demonstration transactions](docs/images/simulator-overview.png)

---

## Policy Comparison Snapshot (12-Week Window · `1,200` Purchases)

| Scenario (`2026-09-21` to `2026-12-13`) | Rules (`Limit / Receipt / Weekend / Gambling`) | Headline Weekly Queue Impact | Net Reviews | Changed Decisions | New Blocks |
| --- | --- | --- | ---: | ---: | ---: |
| **Current policy (baseline)** | `$500` / `$100` / `Off` / `Off` | `0.0 per week` (`0 over 12 weeks`) | `0` | `0` | `0` |
| **CFO option A — $200 limit** | `$200` / `$100` / `Off` / `Off` | **`+30.3 per week`** (`+363 over 12 weeks`) | `+363` | `363` | `0` |
| **CFO option B — $300 limit** | `$300` / `$100` / `Off` / `Off` | **`+19.8 per week`** (`+238 over 12 weeks`) | `+238` | `238` | `0` |
| **Gambling block only** | `$500` / `$100` / `Off` / `On` | **`−0.8 per week`** (`−9 over 12 weeks`) | `−9` | `42` | `42` |
| **Full demo proposal (initial load)** | `$250` / `$50` / `On` / `On` | **`+32.8 per week`** (`+393 over 12 weeks`) | `+393` | `444` | `42` |

---

## Interface Highlights

### Rule Precedence & Multi-Reason Inspection

Selecting any transaction opens a side-by-side audit drawer showing original minor units, the applied monthly FX rate, the once-rounded USD value, and every rule triggered under each policy. When gambling is blocked on `TX-DEMO-04` (`$650.00`), **`Blocked` takes precedence over `Review`** (`Review → Blocked`, removing one item from the human review queue) while preserving both `OVER_LIMIT` and `GAMBLING_BLOCKED`.

![Purchase detail drawer for TX-DEMO-04 showing Blocked overriding Review while preserving both OVER_LIMIT and GAMBLING_BLOCKED](docs/images/purchase-detail-blocked.png)

### Responsive Mobile Layout (`390×844`) & Browser Resilience

On narrow screens, controls, impact metrics, and the transaction ledger stack cleanly into a single column without horizontal page overflow. Saved scenarios stay scoped to `localStorage` (`Saved in this browser only`), validated on read, with graceful degradation if browser storage is blocked (`SecurityError`) or full (`QuotaExceededError`).

<p align="center">
  <img src="docs/images/mobile-responsive.png" width="320" alt="Replay single-column mobile layout at 390x844 viewport" />
</p>

---

## Architecture & Single-Pass Data Flow

```text
replay/
├── client/                  # React frontend (components/, lib/, App.tsx, main.tsx, styles.css)
├── server/                  # Node HTTP API (api.ts, csv.ts, data.ts, index.ts) + pure domain/
│   └── domain/              # Single-purchase evaluation (evaluate.ts) & period aggregation (aggregate.ts)
├── shared/                  # Shared wire contract (contract.ts) & boundary validator (validate.ts)
├── api/                     # Thin 6-line Vercel serverless adapter (handler.ts -> server/api.ts)
└── tests/                   # Unified verification suites (unit/, http/, e2e/)
```

```mermaid
flowchart LR
  UI["React Client (client/*)\n150ms debounce + AbortController\n10s timeout + sequence guard"]
  VAL["Shared Contract & Validator\nshared/contract.ts\nshared/validate.ts"]
  API["Node HTTP Handler\nserver/api.ts\n10 KB limit · structured errors"]
  DATA["Server-Owned Ledger\nserver/data.ts\nCURRENT_POLICY + 2,400 rows"]
  EVAL["Single-Purchase Engine\nserver/domain/evaluate.ts\nBigInt FX + R3–R6 rules"]
  AGG["Period Aggregator\nserver/domain/aggregate.ts\nUTC week buckets + CSV/page slice"]

  UI -- "POST /api/simulate\nPOST /api/export" --> API
  API --> VAL
  API --> DATA
  DATA --> AGG
  AGG --> EVAL
  API -- "Typed JSON page or\n20-column RFC 4180 CSV" --> UI
```

1. **Decoupled `client/`, `server/`, and `shared/` boundaries:** Frontend (`client/`) and backend (`server/`) never import from each other—an invariant enforced both by `tsconfig.server.json` (which excludes DOM/React and `client/`) and by `tests/unit/architecture.test.ts`. Both local production (`server/index.ts`) and Vercel serverless hosting (`api/handler.ts`) forward `/api/*` requests to the exact same `node:http` handler (`server/api.ts`), while runtime `dependencies` contain only `react` and `react-dom`.
2. **Server-owned baseline & ledger:** `CURRENT_POLICY` and the 2,400 historical transactions live exclusively on the server (`server/data.ts`). The browser sends only the proposed rules, replay window (`4`, `12`, or `24` weeks), and table filters, receiving the echoed `currentPolicy`, global summary, weekly series, and one bounded page (`<= 100` rows).
3. **Defended 401-line core (`contract.ts` + `evaluate.ts` + `aggregate.ts` + `validate.ts`):**
   - **Single-pass integer FX conversion (`R9`):** `convertToUsdCents` converts foreign minor units **once per purchase** via `BigInt` half-cent-up integer division:
     $$\text{usdCents} = \left\lfloor \frac{\text{amountMinor} \times \text{fxRateMicros} + 500{,}000}{1{,}000{,}000} \right\rfloor$$
     USD purchases skip conversion. Threshold checks, affected spend totals, detail inspection, and CSV export all consume that single `usdCents` integer without re-rounding.
   - **Strict thresholds & precedence (`R3–R6`):** Comparisons are strict `>` on rounded USD cents (`$500.00` with receipt is `Approved`; `$500.01` triggers `OVER_LIMIT`; `$100.00` without receipt is `Approved`; `$100.01` without receipt triggers `MISSING_RECEIPT`). `isWeekendLocalDate` parses `YYYY-MM-DD` in UTC calendar math so Saturday/Sunday detection never depends on server timezone or system clock.
   - **Transition accounting (`R7–R8`):** A purchase counts as changed only when `current.status !== proposed.status`. `changedDecisions` sums the four transitions (`Approved → Review`, `Approved → Blocked`, `Review → Approved`, `Review → Blocked`). `newReviews = Approved → Review`, `removedReviews = (Review → Approved) + (Review → Blocked)`, and `netReviewChange = newReviews - removedReviews`, matching $\sum (\text{proposedReviews} - \text{currentReviews})$ across every week in the window.

---

## Requirements & Quickstart

- **Node.js:** `24.x` (verified on `v24.1.0`; declared in `package.json` `engines.node`)
- **TypeScript:** `7.1.2`

```bash
npm ci
npm run build
npm start
```

`npm start` serves the production static client (`dist/client`) and the HTTP API (`dist/backend`) on `http://127.0.0.1:3000` (override with `PORT`).

To run the Chromium Playwright suite against the built production server (starts an isolated instance on port `4173`):

```bash
npx playwright install chromium
npm run test:e2e
```

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server with same-origin `/api/*` middleware |
| `npm run typecheck` | Run TypeScript 7 (`tsc --noEmit`) across client, server, tests, and E2E |
| `npm run lint` | Run Biome linter with `--error-on-warnings` (`noExplicitAny`, unused checks, a11y) |
| `npm test` | Run all Vitest unit and HTTP integration suites |
| `npm run test:unit` | Run hand-calculated domain, dataset, and scenario unit tests |
| `npm run test:http` | Run HTTP contract, validation, paginated totals consistency, and CSV tests |
| `npm run test:e2e` | Run Chromium Playwright tests against the built production server (`npm start`) |
| `npm run build` | Build production client (`sourcemap: false`) and server with injected Git `buildId` |
| `npm start` | Start single-origin production server (`node dist/backend/server/index.js`) |
| `npm run package` | Verify clean Git tree and zero pending author-review markers, then archive `replay/` ZIP |
| `npm run deploy:prod` | Deploy production build to Vercel with `BUILD_ID` set to the current short Git SHA |

---

## Simulated Dataset & Monthly FX Table

- **Data version:** `2026.24w.v1`
- **Fixed window:** 24 complete Monday–Sunday weeks (`2026-06-29` through fixed reference Sunday `2026-12-13`), 2,400 deterministic purchases across the United States (`USD`), Brazil (`BRL`), and Mexico (`MXN`), generated with a fixed PRNG seed (`20261213`) and zero system-clock reads.
- **Four demonstration purchases (`Northstar`):** Four weekday USD purchases with receipts in week 24, searchable together via `"Northstar"` in `All transactions`:
  - `TX-DEMO-01`: `$280.00` on Tuesday `2026-12-08` (`Northstar Travel Desk`, `travel`) — `Approved` at `$500` and `$300`, `Review` at `$200` and Demo.
  - `TX-DEMO-02`: `$700.00` on Wednesday `2026-12-09` (`Northstar Travel Desk`, `travel`) — `Review` across all four columns.
  - `TX-DEMO-03`: `$150.00` on Thursday `2026-12-10` (`Northstar Travel Desk`, `travel`) — `Approved` across all four columns.
  - `TX-DEMO-04`: `$650.00` on Friday `2026-12-11` (`Northstar Gaming Lounge`, `gambling`) — `Review` when gambling block is off; `Blocked` with `['OVER_LIMIT', 'GAMBLING_BLOCKED']` when gambling block is on.

### Calendar-Month FX Rates (`FX_RATES_MICROS`, scale = `1,000,000` per 1 local unit)

| Calendar Month (`YYYY-MM`) | `USD` (`fxRateMicros`) | `BRL` (`fxRateMicros` / USD per 1 BRL) | `MXN` (`fxRateMicros` / USD per 1 MXN) |
| --- | ---: | ---: | ---: |
| `2026-06` | `1,000,000` (`1.000000`) | `198,000` (`0.198000`) | `54,500` (`0.054500`) |
| `2026-07` | `1,000,000` (`1.000000`) | `195,000` (`0.195000`) | `54,000` (`0.054000`) |
| `2026-08` | `1,000,000` (`1.000000`) | `192,000` (`0.192000`) | `53,200` (`0.053200`) |
| `2026-09` | `1,000,000` (`1.000000`) | `190,000` (`0.190000`) | `52,500` (`0.052500`) |
| `2026-10` | `1,000,000` (`1.000000`) | `188,000` (`0.188000`) | `51,800` (`0.051800`) |
| `2026-11` | `1,000,000` (`1.000000`) | `186,000` (`0.186000`) | `51,200` (`0.051200`) |
| `2026-12` | `1,000,000` (`1.000000`) | `185,000` (`0.185000`) | `50,800` (`0.050800`) |

---

## HTTP API Contract

All errors return `{ "error": { "code": string, "message": string, "details": unknown } }` with HTTP `400` (invalid JSON or failed validation), `404` (unknown endpoint), `405` (wrong method), `413` (body `> 10,240` bytes), or `500` (generic error without stack traces or file paths). Unknown request fields are rejected at every object level.

### `GET /api/health`

Returns `{ "status": "ok", "dataVersion": "2026.24w.v1", "buildId": "<7-char-git-sha>" }`.

### `POST /api/simulate`

- `proposal.autoApprovalLimitCents`: integer `0..100000`, step `5000` (`$0..$1,000`, step `$50`).
- `proposal.receiptThresholdCents`: integer `0..20000`, step `1000` (`$0..$200`, step `$10`).
- `proposal.flagWeekend`, `proposal.blockGambling`: booleans.
- `periodWeeks`: `4 | 12 | 24`.
- Optional table parameters (never alter global `summary` or `weeklySeries`): `view` (`"changed"` default or `"all"`), `proposedStatus` (`"Approved" | "Review" | "Blocked"`), `search` (case-insensitive substring up to `64` chars on ID, merchant, or employee name), `page` (`1..1000000`), `pageSize` (`1..100`, default `25`). Results sort by `localDate` descending, then `id` ascending.

#### Real Verified Request & Response Example

Request (`POST /api/simulate`):

```json
{
  "proposal": {
    "autoApprovalLimitCents": 20000,
    "receiptThresholdCents": 10000,
    "flagWeekend": false,
    "blockGambling": false
  },
  "periodWeeks": 12,
  "view": "changed",
  "search": "Northstar",
  "page": 1,
  "pageSize": 25
}
```

Response (`200 OK`, `weeklySeries` abbreviated after week 1 for brevity):

```json
{
  "dataVersion": "2026.24w.v1",
  "referenceEndDate": "2026-12-13",
  "periodWeeks": 12,
  "periodStart": "2026-09-21",
  "periodEnd": "2026-12-13",
  "currentPolicy": {
    "autoApprovalLimitCents": 50000,
    "receiptThresholdCents": 10000,
    "flagWeekend": false,
    "blockGambling": false
  },
  "proposal": {
    "autoApprovalLimitCents": 20000,
    "receiptThresholdCents": 10000,
    "flagWeekend": false,
    "blockGambling": false
  },
  "summary": {
    "transitions": {
      "approvedToReview": 363,
      "approvedToBlocked": 0,
      "reviewToApproved": 0,
      "reviewToBlocked": 0
    },
    "changedDecisions": 363,
    "newReviews": 363,
    "removedReviews": 0,
    "newBlocks": 0,
    "netReviewChange": 363,
    "weeklyReviewDelta": 30.3,
    "affectedEmployees": 60,
    "affectedSpendUsdCents": 12396539,
    "totalTransactionsInPeriod": 1200
  },
  "weeklySeries": [
    {
      "weekIndex": 1,
      "weekStart": "2026-09-21",
      "weekEnd": "2026-09-27",
      "currentReviews": 28,
      "proposedReviews": 55,
      "netDelta": 27
    }
  ],
  "totalFiltered": 1,
  "page": 1,
  "pageSize": 25,
  "items": [
    {
      "id": "TX-DEMO-01",
      "localDate": "2026-12-08",
      "merchant": "Northstar Travel Desk",
      "category": "travel",
      "currency": "USD",
      "amountMinor": 28000,
      "fxRateMicros": 1000000,
      "fxMonth": "2026-12",
      "hasReceipt": true,
      "employeeId": "EMP-001",
      "employeeName": "Elena Rostova",
      "team": "Sales",
      "country": "US",
      "usdCents": 28000,
      "current": { "status": "Approved", "reasons": [] },
      "proposed": { "status": "Review", "reasons": ["OVER_LIMIT"] },
      "changed": true
    }
  ]
}
```

### `POST /api/export`

Accepts `{ proposal, periodWeeks, view?, proposedStatus?, search? }` (without `page` or `pageSize`) and returns `text/csv` as an attachment containing all matching rows in `(localDate DESC, id ASC)` order with 20 fixed columns:

`id,localDate,merchant,category,country,employeeId,employeeName,team,currency,amountMinor,fxMonth,fxRateMicros,usdCents,usdFormatted,hasReceipt,currentStatus,currentReasons,proposedStatus,proposedReasons,changed`

---

## Assumptions & Limitations

- **Static historical behavior:** Replaying past transactions assumes cardholder purchasing behavior does not shift after new limits take effect (for example, splitting a `$280` purchase into two `$140` charges below a `$200` limit).
- **Affected spend is not savings:** `affectedSpendUsdCents` sums the USD value of purchases whose status changed; it does not measure cost savings or prevented fraud.
- **In-memory linear scan:** Scanning 2,400 rows per request runs in sub-millisecond time without a database or cache, whereas multi-million-row ledgers would require indexed SQL window queries and precomputed summaries.
- **Browser-scoped scenarios:** Named scenarios are stored only in the visitor's `localStorage` (`Saved in this browser only`) with read-time schema validation; there are no user accounts or shareable links.

---

## Verification Suites

- **Unit (`tests/unit/`, 19 tests):** Hand-calculated boundary tests for `$500.00`/`$500.01`, `$100.00`/`$100.01`, BRL and MXN exact half-cent rounding, once-rounded FX equality at `$200.00`, Saturday/Sunday detection, `Blocked` precedence keeping all 4 reasons, 9-row 2-week aggregation fixture covering all 4 transitions and employee/reason deduplication, system-clock independence, dataset coverage, `localStorage` tampering validation, and automated `client/`–`server/`–`shared/` module boundary checks.
- **HTTP Integration (`tests/http/api.test.ts`, 5 tests):** Exercises `handleApiRequest` over a real local socket, testing `200`/`400`/`404`/`405`/`413`, walking all `All transactions` pages across two proposals to recompute summary and weekly totals from raw items, and verifying CSV row counts equal `totalFiltered`.
- **Playwright E2E (`tests/e2e/`, 10 tests):** Chromium-only against the built production server (`npm start`, or any target via `PLAYWRIGHT_BASE_URL`), covering the full demo walkthrough, `1440×900` and `1280×800` above-the-fold layout, `390×844` single-column mobile layout, saved scenarios across reload, blocked-`localStorage` and quota-failure resilience, 10-second network timeout recovery, CSV download, delayed out-of-order response discard, and keyboard accessibility.

---

## Production Deployment

Deploy from a clean Git checkout via the Vercel CLI (passes the short Git SHA as `BUILD_ID` for `/api/health`):

```bash
npx vercel login
npx vercel link
npm run deploy:prod
```

Verify the live deployment end-to-end with Playwright:

```bash
PLAYWRIGHT_BASE_URL=https://replay-policy-simulator.vercel.app npm run test:e2e
```

---

## Reading Order (Production Files)

| Order | File | Lines | Primary Engineering Decision |
| ---: | --- | ---: | --- |
| 1 | `shared/contract.ts` | 127 | Centralizes slider bounds/steps, `DEMO_PROPOSAL`, and wire types while keeping `CURRENT_POLICY` off the client. |
| 2 | `server/domain/evaluate.ts` | 52 | Converts FX once via `BigInt` half-cent-up integer division and applies strict `>` rules with `Blocked` precedence. |
| 3 | `server/domain/aggregate.ts` | 119 | Buckets weeks via UTC epoch-day math and computes all transition counters in one predictable linear pass. |
| 4 | `shared/validate.ts` | 103 | Enforces stepped integer bounds, enums, search cap, and unknown-key rejection for both HTTP and `localStorage`. |
| 5 | `server/api.ts` | 125 | Serves `/api/health`, `/api/simulate`, and `/api/export` on `node:http` with a 10 KB body limit and safe error envelopes. |
| 6 | `server/csv.ts` | 68 | Serializes all unpaginated filtered rows into a fixed 20-column RFC 4180 CSV reusing integer `usdCents`. |
| 7 | `server/data.ts` | 247 | Holds server-owned `CURRENT_POLICY`, monthly FX table, 4 `"Northstar"` demo rows, and 2,400 seeded purchases. |
| 8 | `server/buildId.ts` | 31 | Resolves injected Git short commit hash (`BUILD_ID`, `build-info.json`, or `git archive` `export-subst`). |
| 9 | `server/index.ts` | 94 | Serves `dist/client` and `/api/*` in one command while blocking dotfiles and missing source/map files (`404`). |
| 10 | `api/handler.ts` | 6 | Thin Vercel serverless entrypoint delegating `/api/*` directly to `handleApiRequest`. |
| 11 | `client/lib/format.ts` | 86 | Formats USD cents, local minor units, FX rates, and signed deltas with integer math and zero re-rounding. |
| 12 | `client/lib/useSimulation.ts` | 160 | Coordinates 150 ms debounce, `AbortController`, 10 s fetch timeout, monotonic sequence IDs, and freshness guards. |
| 13 | `client/lib/scenarios.ts` | 138 | Reads, validates, saves, and deletes browser-only scenarios without ever storing calculated results. |
| 14 | `client/components/SavedScenarios.tsx` | 142 | Isolates `localStorage` access behind `try/catch` and waits for server `dataVersion` before saving or loading. |
| 15 | `client/components/PolicyControls.tsx` | 194 | Renders native accessible range sliders, boolean toggles, and replay period selector referenced to `currentPolicy`. |
| 16 | `client/components/ImpactSummary.tsx` | 96 | Renders the dynamic weekly review headline, transition KPIs, spend disclaimer, and weekly review chart. |
| 17 | `client/components/WeeklyChart.tsx` | 171 | Renders dependency-free accessible SVG grouped bars with pointer hover readout and a collapsible HTML data table. |
| 18 | `client/components/PurchaseDetail.tsx` | 106 | Displays original/converted amounts, monthly FX rate, metadata, and all triggered rules on both policies. |
| 19 | `client/components/TransactionsTable.tsx` | 382 | Renders view/outcome/search filters, paginated ledger rows, and 10 s-timeout CSV export with retry snapshot. |
| 20 | `client/App.tsx` | 182 | Composes controls, impact summary, selection notices, detail drawer, and transactions table. |
| 21 | `client/main.tsx` | 15 | Mounts React root (`client/vite-env.d.ts`: 1 line; `client/styles.css`: 763 lines). |
