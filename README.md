# Replay — Historical Expense Policy Simulator

[Open the live simulator](https://replay-policy-simulator.vercel.app/) · [Design notes](WRITEUP.md) · [Walkthrough](DEMO.md)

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

For a quick comparison, select **Reset to current** and move only the auto-approval slider to $200. Select **All transactions**, search for **Northstar**, and inspect TX-DEMO-01. At $300 its outcome changes back to Approved.

To run browser tests after building, install Chromium once with `npx playwright install chromium`, then run `npm run test:e2e`. The tests start a separate server on port 4173.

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
2. **Server-owned state:** `CURRENT_POLICY` and the 2,400 historical purchases live exclusively on the server (`src/server/data.ts`). The browser sends only the proposed rules, replay period (`4`, `12`, or `24` weeks), and table query parameters, and receives the current policy and one page of evaluated purchases in the response.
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
- Optional table parameters (do not alter `summary` or `weeklySeries`): `view` (`"changed"` default or `"all"`), `proposedStatus` (`"Approved" | "Review" | "Blocked"`), `search` (case-insensitive substring up to `64` chars on ID, merchant, or employee name), `page` (`1..1000000`), `pageSize` (`1..100`, default `25`). Results sort by `localDate` descending, then `id` ascending.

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

- **Static historical behavior:** Replaying past transactions assumes cardholder purchasing behavior does not shift after new limits take effect (for example, splitting purchases below a lower threshold).
- **Affected spend is not savings:** `affectedSpendUsdCents` sums the USD value of purchases whose status changed; it does not measure money saved or fraud prevented.
- **In-memory linear scan:** Each request scans 2,400 rows, then sorts matching purchases for display or export. Larger datasets would benefit from indexed queries and precomputed summaries.
- **Browser-scoped scenarios:** Named scenarios are stored only in the visitor's `localStorage` (`Saved in this browser only`) with read-time schema validation; there are no user accounts or shareable links.

---

## Verification Suites

- **Unit (`tests/unit/`):** Hand-calculated boundary tests for `$500.00`/`$500.01`, `$100.00`/`$100.01`, BRL and MXN exact half-cent rounding, once-rounded FX equality at `$200.00`, Saturday/Sunday detection, `Blocked` precedence keeping all 4 reasons, 9-row 2-week aggregation fixture covering all 4 transitions and employee/reason deduplication, system-clock independence, dataset coverage, and `localStorage` tampering validation.
- **HTTP Integration (`tests/http/api.test.ts`):** Exercises `handleApiRequest` over a real local socket, testing `200`/`400`/`404`/`405`/`413`, walking all `All transactions` pages across two proposals to recompute summary and weekly totals from raw items, and verifying CSV row counts equal `totalFiltered`.
- **Playwright E2E (`e2e/`):** Chromium-only against the production server (`npm start`, or any target via `PLAYWRIGHT_BASE_URL`), covering the full demo walkthrough, `1440×900` and `1280×800` above-the-fold layout, `390×844` single-column mobile layout, saved scenarios across reload, CSV download, error recovery, delayed out-of-order response discard, and keyboard accessibility.

---

## Production deployment

Deploy from a clean checkout with the Vercel CLI. Link the intended project first. The short Git revision is passed to the serverless runtime for `/api/health`.

```bash
npx vercel login
npx vercel link
npm run deploy:prod
```

Run the browser suite against an existing deployment with the following command.

```bash
PLAYWRIGHT_BASE_URL=https://replay-policy-simulator.vercel.app npm run test:e2e
```

## Reading order

1. `src/domain/evaluate.ts` and `tests/unit/evaluate.test.ts` explain currency conversion and rule precedence.
2. `src/domain/aggregate.ts` computes the weekly queues and transitions before filtering. `tests/http/api.test.ts` reconciles paginated results.
3. `src/shared/contract.ts` and `validate.ts` define and validate the wire format. `src/server/api.ts` serves the simulation and CSV from the same domain logic.
4. `src/App.tsx` connects the policy controls, scenarios, summary, chart, detail and table in `src/client/`. The `useSimulation` hook cancels superseded requests and guards against stale results. Simulation and CSV requests time out after ten seconds.
5. `e2e/resilience.spec.ts` exercises storage errors and retries after network timeouts. The rest of `e2e/` covers the walkthrough, keyboard navigation, layout and filters.

Packaging requires a clean Git checkout. Run `npm run package` to create a source ZIP outside the repository. Set `PRIVATE_DIR` to choose a different output directory.
