# Replay — 5-Minute Camera & Screen Recording Script

**Target runtime:** `4:25` (inside the `4:30` cap for a 5-minute video).
**Spoken word count:** 424 words (inside the 450-word cap).

## Pre-Recording Preparation

1. **Editor:** Open **only** the `replay/` project folder (no parent workspace or private notes). Open four tabs in exact order:
   1. `server/domain/evaluate.ts`
   2. `tests/unit/evaluate.test.ts`
   3. `server/domain/aggregate.ts`
   4. `shared/contract.ts`
2. **Browser:** Clean window at `1440×900` (or `1280×800`), bookmarks bar hidden, single tab open on `https://replay-policy-simulator.vercel.app/`, `localStorage` cleared.
3. **System:** Turn on **Do Not Disturb** (notifications muted).
4. **Initial app state:** Fresh load (`12 weeks`, Demo proposal `$250` / `$50` / weekend on / gambling on, showing `+32.8 per week (+393 over 12 weeks)` above the fold alongside the limit slider and weekly chart).

---

## Recording Script

| Time | Exact Action | Spoken Script | File & Line |
| --- | --- | --- | --- |
| `0:00–0:25` | Show initial simulator screen without scrolling: point to Auto-approval limit slider, headline metric, and weekly chart. | "Replay helps a finance team test expense policy changes against historical spend before rollout. Suppose our CFO asks: if we cut auto-approval from five hundred dollars to two hundred, how many extra purchases per week hit managers? And what if we pick three hundred? Notice this independent demo uses simulated data fixed at version `2026.24w.v1`." | `client/components/ImpactSummary.tsx:15–40` |
| `0:25–0:45` | Click **Reset to current**. Point to `$500` limit, `$100` receipt, both switches off, and `Zero decision changes`. | "I click Reset to current. The server echoes the active baseline: five hundred dollar limit, one hundred dollar receipt threshold, weekend and gambling rules off. Across twelve hundred purchases in twelve weeks, weekly review delta is zero." | `client/App.tsx:44–55` |
| `0:45–1:15` | Drag **Auto-approval limit** slider to **`$200`**. Point to headline box and weekly bars. | "Now I lower only the auto-approval limit to two hundred dollars. Replay recalculates on the backend: managers face plus thirty point three additional reviews per week—three hundred sixty-three extra reviews over twelve weeks, affecting sixty employees." | `client/components/PolicyControls.tsx:59–91` |
| `1:15–1:40` | Click **All transactions**, then type **`Northstar`** in **Search ID, merchant, or employee**. | "To inspect concrete edge cases, I switch to All transactions and search Northstar. That brings up four weekday USD purchases in week twenty-four across two Northstar merchants." | `client/components/TransactionsTable.tsx:144–212` |
| `1:40–2:15` | Click **Inspect** on **`TX-DEMO-01`** (`$280.00`). Point to `Approved → Review`. Then move **Auto-approval limit** slider to **`$300`** and point to `Approved → Approved` and the updated headline. | "Opening `TX-DEMO-01`, a two-hundred-eighty dollar Tuesday travel purchase: at a two-hundred limit it moves from Approved to Review. Watch what happens when I move the limit to three hundred dollars. `TX-DEMO-01` stays Approved, and the queue drops from plus thirty point three per week down to plus nineteen point eight—avoiding one hundred twenty-five extra reviews." | `client/components/PurchaseDetail.tsx:44–99` |
| `2:15–2:50` | Click **Reset to current**, check **only** **Block gambling category**, search **`Northstar`**, and click **Inspect** on **`TX-DEMO-04`** (`$650.00`). | "Next, I reset to current, enable only the gambling block, and search Northstar again. Headline reviews drop by zero point eight per week—minus nine over twelve weeks—because nine purchases move from Review to Blocked. On `TX-DEMO-04` at six hundred fifty dollars, Blocked overrides Review while preserving both `OVER_LIMIT` and `GAMBLING_BLOCKED`." | `server/domain/evaluate.ts:37–51` |
| `2:50–3:15` | Switch to editor Tab 1: `server/domain/evaluate.ts`. Highlight `convertToUsdCents` and `evaluatePurchase`. | "In `evaluate.ts`, foreign purchases convert once using `BigInt` half-cent-up integer division. USD skips conversion. `evaluatePurchase` runs strict greater-than checks on that single integer, keeps all triggered reasons, and gives `Blocked` precedence." | `server/domain/evaluate.ts:18–51` |
| `3:15–3:35` | Switch to Tab 2: `tests/unit/evaluate.test.ts`. Highlight `$500.00` vs `$500.01` and once-rounded BRL limit equality. | "Every unit test uses hand-calculated examples covering exact equality at five hundred dollars versus five hundred and one cent, exact half-cent BRL and MXN products, and converted amounts rounding onto the limit." | `tests/unit/evaluate.test.ts:39–55`, `83–110` |
| `3:35–3:55` | Switch to Tab 3 (`server/domain/aggregate.ts`) then Tab 4 (`shared/contract.ts`). | "In `aggregate.ts`, a single linear pass buckets weeks with UTC epoch-day math, independent of server timezone, and our HTTP test reconciles totals across every paginated page. `contract.ts` shares slider steps and types with the validator while keeping current policy on the server." | `server/domain/aggregate.ts:61–98`, `shared/contract.ts:7–31` |
| `3:55–4:25` | Return briefly to browser showing saved scenarios (`Saved in this browser only`) and affected spend note. | "Three trade-offs: historical replay assumes cardholders do not split purchases around new limits; affected spend measures changed volume, not savings; and saved scenarios stay in browser `localStorage` validated on read. I specified the rules and edge cases up front, used AI to implement and cross-review the app—catching a blank screen when browser storage is blocked—and verified everything with Playwright." | `client/components/SavedScenarios.tsx:19–38` |

---

## Rehearsal Cut Order (if run exceeds `4:45`)

Apply cuts strictly in this order:

1. **Cut 1 (saves ~15s):** Do not open `shared/contract.ts`; state in one sentence while on `aggregate.ts` that slider bounds and request types come from a single shared contract module.
2. **Cut 2 (saves ~18s):** Do not open `server/domain/aggregate.ts`; after `evaluate.test.ts`, summarize single-pass transition counting and paginated HTTP verification verbally.
3. **Cut 3 (saves ~28s):** Skip the UI gambling-block toggle (`2:15–2:50`) and point directly to `Blocked` precedence in `server/domain/evaluate.ts:48–50` during the code walkthrough.
