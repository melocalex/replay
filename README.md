# Replay — Historical Expense Policy Simulator

**Public URL:** `DEPLOY PENDING` (see [Production Deployment](#production-deployment) for the single deploy command once CLI authentication is refreshed).

Replay answers an operational finance question before a policy change goes live:

> *"If we lower the auto-approval limit from $500 to $200, how many additional purchases per week will managers have to review? What if we choose $300 instead?"*

The application replays both the server-owned current policy and a proposed policy across the same historical corporate card purchases, computing exact transaction-level transitions and weekly manager review queues.

---

## Requirements & Installation

- **Node.js:** `24.x` (verified on `v24.1.0`; declared in `package.json` `engines.node`)
- **TypeScript:** `7.1.2`

```bash
npm ci
npm run build
npm start
```

`npm start` serves the production static client (`dist/client`) and the HTTP API (`dist/server`) on `http://127.0.0.1:3000` (override with `PORT`).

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
| `npm start` | Start single-origin production server (`node dist/server/server/index.js`) |
| `npm run package` | Verify clean Git tree and zero pending author-review markers, then archive `replay/` ZIP |
| `npm run deploy:prod` | Deploy production build to Vercel (`npx vercel deploy --prod`) |

---

## Architecture & Data Flow

1. **Single-origin Node + Vite architecture:** Both local production (`src/server/index.ts`) and Vercel serverless hosting (`api/handler.ts`) delegate `/api/*` requests to the exact same `node:http` handler (`src/server/api.ts`). Running on one origin eliminates CORS, avoids framework dependencies (`react` and `react-dom` are the only runtime dependencies), and ensures unit/HTTP tests, Playwright, and production execute identical server code.
2. **Server-owned state:** `CURRENT_POLICY` and the 2,400 historical purchases live exclusively on the server (`src/server/data.ts`). The browser sends only the proposed rules, replay period (`4`, `12`, or `24` weeks), and table query parameters, and never stores a local copy of the current policy or raw dataset.
3. **Pure single-pass domain core:**
   - `convertToUsdCents` (`src/domain/evaluate.ts`) converts foreign minor units **once per purchase** using integer half-cent-up arithmetic:
     $$\text{usdCents} = \left\lfloor \frac{\text{amountMinor} \times \text{fxRateMicros} + 500{,}000}{1{,}000{,}000} \right\rfloor$$
     USD purchases bypass conversion. Rules, summary spend, detail drawer, and CSV export reuse this single integer without re-rounding.
   - `evaluatePurchase` evaluates strict `>` comparisons on rounded USD cents (`$500.00` is Approved; `$500.01` triggers `OVER_LIMIT`), missing receipts above threshold, Saturday/Sunday local dates via UTC calendar math (independent of server timezone and system clock), and gambling blocks (`Blocked` overrides `Review` while preserving all triggered reasons).
   - `aggregatePeriod` (`src/domain/aggregate.ts`) performs one linear pass over the selected $N$-week window to compute the four transition counters (`Approved → Review`, `Approved → Blocked`, `Review → Approved`, `Review → Blocked`), weekly review series, unique affected employees, and affected USD spend.

---

## Simulated Dataset & Monthly FX Table

- **Data version:** `2026.24w.v1`
- **Fixed window:** 24 complete Monday–Sunday weeks (`2026-06-29` through fixed reference Sunday `2026-12-13`), 2,400 deterministic purchases across the United States (`USD`), Brazil (`BRL`), and Mexico (`MXN`), generated with a fixed PRNG seed and zero system-clock reads.
- **Demo purchases:** Four stable USD weekday purchases in week 24 (`TX-DEMO-01` at `$280.00` on Tuesday `2026-12-08`, `TX-DEMO-02` at `$700.00`, `TX-DEMO-03` at `$150.00` at `Northstar Travel Desk`, and `TX-DEMO-04` at `$650.00` at `Northstar Gaming Lounge`), searchable together via `"Northstar"` in `All transactions`.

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

All errors return `{ "error": { "code": string, "message": string, "details": unknown } }` with HTTP `400` (invalid JSON or failed validation), `404` (unknown endpoint), `405` (wrong method), `413` (body `> 10,240` bytes), or `500` (generic error without stack traces or file paths). Unknown request fields are rejected.

### `GET /api/health`

Returns `{ "status": "ok", "dataVersion": "2026.24w.v1", "buildId": "<7-char-git-sha>" }`.

### `POST /api/simulate`

- `proposal.autoApprovalLimitCents`: integer `0..100000`, step `5000` (`$0..$1,000`, step `$50`).
- `proposal.receiptThresholdCents`: integer `0..20000`, step `1000` (`$0..$200`, step `$10`).
- `proposal.flagWeekend`, `proposal.blockGambling`: booleans.
- `periodWeeks`: `4 | 12 | 24`.
- Optional table parameters (do not alter `summary` or `weeklySeries`): `view` (`"changed"` default or `"all"`), `proposedStatus` (`"Approved" | "Review" | "Blocked"`), `search` (case-insensitive substring up to `64` chars on ID, merchant, or employee name), `page` (`>= 1`), `pageSize` (`1..100`, default `25`). Results sort by `localDate` descending, then `id` ascending.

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

Response (`200 OK`, `weeklySeries` abbreviated after week 2 for brevity):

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

- **Static historical behavior:** Replaying past transactions assumes cardholder purchasing behavior does not shift after new limits take effect (for example, splitting purchases below a lower threshold).
- **Affected spend is not savings:** `affectedSpendUsdCents` sums the USD value of purchases whose status changed; it does not measure money saved or fraud prevented.
- **In-memory linear scan:** Scanning 2,400 rows per request runs in sub-millisecond time without caching or a database, but scaling to millions of historical rows would require indexed database aggregation or pre-bucketed summaries.
- **Browser-scoped scenarios:** Named scenarios are stored only in the visitor's `localStorage` (`Saved in this browser only`) with read-time schema validation; there are no user accounts or shareable links.

---

## Verification Suites

- **Unit (`tests/unit/`):** Hand-calculated boundary tests for `$500.00`/`$500.01`, `$100.00`/`$100.01`, BRL and MXN exact half-cent rounding, once-rounded FX equality at `$200.00`, Saturday/Sunday detection, `Blocked` precedence keeping all 4 reasons, 9-row 2-week aggregation fixture covering all 4 transitions and employee/reason deduplication, system-clock independence, dataset coverage, and `localStorage` tampering validation.
- **HTTP Integration (`tests/http/api.test.ts`):** Exercises `handleApiRequest` over a real local socket, testing `200`/`400`/`404`/`405`/`413`, walking all `All transactions` pages across two proposals to recompute summary and weekly totals from raw items, and verifying CSV row counts equal `totalFiltered`.
- **Playwright E2E (`e2e/`):** Chromium-only against the production server (`npm start`, or any target via `PLAYWRIGHT_BASE_URL`), covering the full demo walkthrough, `1440×900` and `1280×800` above-the-fold layout, `390×844` single-column mobile layout, saved scenarios across reload, CSV download, error recovery, delayed out-of-order response discard, and keyboard accessibility.

---

## Production Deployment

Authenticate the Vercel CLI once, then deploy from the project directory:

```bash
npx vercel login
npm run deploy:prod
```

To run Playwright against the live production URL:

```bash
PLAYWRIGHT_BASE_URL=https://replay-policy-simulator.vercel.app npm run test:e2e
```

---

## Reading Order

| Order | File | Lines | Key Engineering Decision |
| ---: | --- | ---: | --- |
| 1 | `src/shared/contract.ts` | 127 | Centralizes slider steps, `DEMO_PROPOSAL`, and API types while keeping `CURRENT_POLICY` off the client. |
| 2 | `src/domain/evaluate.ts` | 52 | Converts FX once via `BigInt` half-cent-up integer division and applies strict `>` rules with `Blocked` precedence. |
| 3 | `src/domain/aggregate.ts` | 119 | Buckets weeks via UTC epoch-day math and computes all transition counters in one predictable linear pass. |
| 4 | `src/shared/validate.ts` | 103 | Enforces stepped integer bounds, enums, search cap, and unknown-key rejection for both HTTP and `localStorage`. |
| 5 | `src/server/api.ts` | 125 | Serves `/api/health`, `/api/simulate`, and `/api/export` on `node:http` with a 10 KB body limit and safe error envelopes. |
| 6 | `src/server/csv.ts` | 68 | Serializes all unpaginated filtered rows into a fixed 20-column RFC 4180 CSV reusing integer `usdCents`. |
| 7 | `src/server/data.ts` | 247 | Holds server-owned `CURRENT_POLICY`, monthly FX table, 4 `"Northstar"` demo rows, and 2,400 seeded purchases. |
| 8 | `src/server/buildId.ts` | 29 | Resolves injected Git short commit hash (`build-info.json` or `git archive` `export-subst` in `gitBuildId.ts`, 2 lines). |
| 9 | `src/server/index.ts` | 94 | Serves `dist/client` and `/api/*` from one command while blocking dotfiles and missing source/map extensions (`404`). |
| 10 | `api/handler.ts` | 6 | Thin Vercel serverless adapter forwarding `/api/*` directly to `handleApiRequest`. |
| 11 | `src/client/format.ts` | 86 | Formats USD cents, local minor units, FX rates, and signed deltas using integer math without re-rounding. |
| 12 | `src/client/scenarios.ts` | 143 | Reads, validates, saves, and deletes browser-only scenarios without ever persisting calculated results. |
| 13 | `src/client/WeeklyChart.tsx` | 153 | Renders dependency-free accessible SVG grouped bars paired with a collapsible HTML data table alternative. |
| 14 | `src/client/PurchaseDetail.tsx` | 106 | Displays original/converted amounts, monthly FX rate, metadata, and all triggered rules on both policies. |
| 15 | `src/App.tsx` | 924 | Coordinates debounced requests, `AbortController` + sequence freshness guards, filters, CSV download, and responsive states. |
| 16 | `src/main.tsx` | 15 | Mounts React root (`src/vite-env.d.ts` 1 line, `src/styles.css` 730 lines). |
