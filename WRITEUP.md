# Replay — How much work would a tighter card policy create?

A finance lead considering a lower auto-approval limit needs to know whether managers can handle the extra reviews. Counting every purchase above the proposed limit overstates the workload. Some purchases already require review because of a missing receipt or the existing limit.

## What the replay shows

Replay applies both policies to the same purchases and counts changes in outcome. In a simulated 12-week period with 1,200 purchases, reducing the limit from $500 to $200 added 363 reviews, or 30.3 per week. A $300 limit added 238, or 19.8 per week. Choosing $300 would avoid 125 of the extra reviews while leaving more purchases eligible for automatic approval. The transaction table shows exactly which ones.

These results assume unchanged purchasing behavior. Affected spend measures the volume of purchases whose outcome changed. It cannot establish savings or fraud prevention.

## Design and trade-offs

- **One decision per purchase.** A pure TypeScript function preserves every reason and gives blocking priority over review. A purchase moving from review to blocked removes one item from the queue.
- **Repeatable comparisons.** The server owns 2,400 seeded transactions, the current policy and monthly exchange rates. Foreign amounts convert once into USD cents using integer arithmetic with half-cent ties rounded up. Both policies and the CSV use that result.
- **Small deployment.** React and a Node HTTP handler share a typed contract. In-memory aggregation keeps the demo reproducible without a database. Scenarios stay in the browser, so they cannot sync across devices. The simulator still works with storage disabled.

## AI and verification

AI assisted with problem selection, design, implementation, tests, review and documentation. Automated checks cover hand-calculated currency and threshold cases, reconciliation of API totals across pages, and browser workflows. A second review reproduced a blank screen when storage was blocked. A regression test now checks that users can still run a simulation in that situation.

## Next step

Validate the workload estimate with finance managers using an anonymized, read-only ledger snapshot. Compare average and peak weekly reviews against actual staffing capacity.
