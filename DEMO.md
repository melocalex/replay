# Replay — 5-Minute Camera & Screen Recording Script

**Target runtime** — About five minutes, including the live actions.

## Pre-Recording Preparation

1. **Editor:** Open **only** the `replay/` project folder (no parent workspace or private notes). Open four tabs in exact order:
   1. `src/domain/evaluate.ts`
   2. `tests/unit/evaluate.test.ts`
   3. `src/domain/aggregate.ts`
   4. `src/shared/contract.ts`
2. **Browser:** Clean window at `1440×900` (or `1280×800`), bookmarks bar hidden, single tab open on the production simulator URL, `localStorage` cleared.
3. **System:** Turn on **Do Not Disturb** (notifications muted).
4. **Initial app state:** Fresh load (`12 weeks`, Demo proposal `$250` / `$50` / weekend on / gambling on, showing `+32.8 per week (+393 over 12 weeks)` above the fold alongside the limit slider and weekly chart).

---

## Recording Script

| Time | Exact Action | Spoken Script | Code |
| --- | --- | --- | --- |
| `0:00–0:25` | Show initial simulator screen without scrolling: point to Auto-approval limit slider, headline metric, and weekly chart. | "Replay helps a finance team test expense policy changes against historical spend before rollout. Suppose our CFO asks: if we cut auto-approval from five hundred dollars to two hundred, how many extra purchases per week hit managers? And what if we pick three hundred? I chose this problem because the review queue is easy to overlook when tightening controls. This demo uses simulated data." | `src/client/ImpactSummary.tsx` |
| `0:25–0:45` | Click **Reset to current**. Point to `$500` limit, `$100` receipt, both switches off, and `Zero decision changes`. | "I click Reset to current. The server echoes the active baseline: five hundred dollar limit, one hundred dollar receipt threshold, weekend and gambling rules off. Across twelve hundred purchases in twelve weeks, weekly review delta is zero." | `src/App.tsx` |
| `0:45–1:15` | Drag **Auto-approval limit** slider to **`$200`**. Point to headline box and weekly bars. | "Now I lower only the auto-approval limit to two hundred dollars. Replay recalculates on the backend: managers face plus thirty point three additional reviews per week—three hundred sixty-three extra reviews over twelve weeks, affecting sixty employees." | `src/client/PolicyControls.tsx` |
| `1:15–1:40` | Click **All transactions**, then type **`Northstar`** in **Search ID, merchant, or employee**. | "To inspect concrete edge cases, I switch to All transactions and search Northstar. That brings up four weekday USD purchases in week twenty-four across two Northstar merchants." | `src/client/TransactionsTable.tsx` |
| `1:40–2:15` | Click **Inspect** on **`TX-DEMO-01`** (`$280.00`). Point to `Approved → Review`. Then move **Auto-approval limit** slider to **`$300`** and point to `Approved → Approved` and the updated headline. | "Opening `TX-DEMO-01`, a two-hundred-eighty dollar Tuesday travel purchase: at a two-hundred limit it moves from Approved to Review. Watch what happens when I move the limit to three hundred dollars. `TX-DEMO-01` stays Approved, and the queue drops from plus thirty point three per week down to plus nineteen point eight. That’s 125 fewer additional reviews over twelve weeks." | `src/client/PurchaseDetail.tsx:44–99` |
| `2:15–2:50` | Click **Reset to current**, check **only** **Block gambling category**, search **`Northstar`**, and click **Inspect** on **`TX-DEMO-04`** (`$650.00`). | "Next, I reset to current, enable only the gambling block, and search Northstar again. Headline reviews actually drop by zero point eight per week—minus nine over twelve weeks—because nine purchases move from Review to Blocked. Eight exceeded the limit and one lacked a required receipt. On `TX-DEMO-04` at six hundred fifty dollars, Blocked overrides Review while preserving both `OVER_LIMIT` and `GAMBLING_BLOCKED`." | `src/domain/evaluate.ts:37–51` |
| `2:50–3:15` | Switch to editor Tab 1: `src/domain/evaluate.ts`. Highlight `convertToUsdCents` and `evaluatePurchase`. | "In `evaluate.ts`, foreign purchases convert once using `BigInt` half-cent-up integer division. USD skips conversion. `evaluatePurchase` runs strict greater-than checks on that single integer, keeps all triggered reasons, and gives `Blocked` precedence." | `src/domain/evaluate.ts:18–51` |
| `3:15–3:35` | Switch to Tab 2: `tests/unit/evaluate.test.ts`. Highlight `$500.00` vs `$500.01` and once-rounded BRL limit equality. | "These tests use hand-calculated examples covering exact equality at five hundred dollars versus five hundred and one cent, exact half-cent BRL and MXN products, and converted amounts rounding onto the limit." | `tests/unit/evaluate.test.ts:39–55`, `83–110` |
| `3:35–3:55` | Switch to Tab 3 (`src/domain/aggregate.ts`) then Tab 4 (`src/shared/contract.ts`). | "In `aggregate.ts`, a single linear pass buckets weeks with UTC epoch-day math, independent of server timezone, and our HTTP test verifies totals across every paginated page. `contract.ts` shares slider steps and types with the validator while keeping current policy on the server." | `src/domain/aggregate.ts:61–98`, `src/shared/contract.ts:7–31` |
| `3:55–4:25` | Return briefly to browser showing saved scenarios (`Saved in this browser only`) and affected spend note. | "Three conscious trade-offs: historical replay assumes cardholders do not split purchases around new limits; affected spend measures changed volume, not cost savings; and saved scenarios stay in browser `localStorage` validated on read. I used AI to explore the problem, implement the simulator, and review it. That review caught a blank screen when storage was blocked. A browser test now verifies that the simulator still works in that case." | `src/client/scenarios.ts:78–91` |

---

## Rehearsal Cut Order (if run exceeds `4:45`)

Apply cuts strictly in this order:

1. **Cut 1 (saves ~15s):** Do not open `src/shared/contract.ts`; state in one sentence while on `aggregate.ts` that slider bounds and request types come from a single shared contract module.
2. **Cut 2 (saves ~18s):** Do not open `src/domain/aggregate.ts`; after `evaluate.test.ts`, summarize single-pass transition counting and paginated HTTP verification verbally.
3. **Cut 3 (saves ~28s):** Skip the UI gambling-block toggle (`2:15–2:50`) and point directly to `Blocked` precedence in `src/domain/evaluate.ts:48–50` during the code walkthrough.
