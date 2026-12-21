# Buy Processing

## Intake

`New Buy Entry` supports phone lookup or a new customer profile. Submitting the
customer details opens supervisor review; it does not create the buy yet. The
supervisor verifies the details, attaches photos, and confirms intake. After save,
they can start that buy, resume another buy, or return to the dashboard. Failed
photo uploads retain the created buy ID so retries do not duplicate the buy.

## Queues and Contact

Not Started groups severe-priority, aging, and new entries, with newest submissions
first within each group. In Progress shows the employee's pricing work first.
Ready for Pickup groups customers needing contact, overdue follow-ups, and contacted
customers. Legacy contacted records without reliable timestamps are labelled as
such; their contact dates are not guessed.

Admins configure warning, severe-priority, and follow-up day thresholds under
Admin Controls / Authority. Employees share the same database settings. Contact
confirmation records answered, message left, or no answer, with server timestamps
and employee identity. Pickup requires contact and full payment. Existing
unchanged-payout reconciliation remains available for reopened completed buys.

## Pricing

Enable the saved card calculator in the full-screen pricing workspace to record
individual singles and multiple bulk groups. Existing totals become initial rows,
so enabling it does not discard already-entered value. Quantity and unit market
price determine each row's total; bulk rates support four decimal places. Each
row rounds to cents before totals are added. Singles and bulk offers remain
independently adjustable through the offer controls.

The server verifies calculated totals, saves rows and buy changes atomically, and
rejects stale worksheet revisions. Calculator and offer changes are audited. After
pricing, the supervisor can prepare payment immediately or return to their queue.

## On-the-Spot Entry

`/loot-tracker/OnTheSpot` records an already-processed buy. Card Supervisors enter
customer details, market values, offer amounts, and the actual cash/check breakdown,
then confirm the customer was contacted and paid and the store retained the cards.
One transaction creates the buy, records staff milestones and contact, prepares
cash/check logs, and completes pickup. Failure rolls back the entire entry. Retries
reuse a request ID to avoid duplicate payments. A high-value authorized approver
must submit entries above the configured payout threshold.

## Deployment and Verification

Apply migrations `20261220000100` through `20261220000600` before deploying the UI.
These are additive migrations, not a database reset. They are applied locally only.

Run `npm test` for component and pure-function tests. Run
`tests/buy-workflow.integration.sql` with `psql -v ON_ERROR_STOP=1` against the local
Supabase database. The integration script uses a rollback-only transaction, covering
cash/check/mixed completion, retry protection, approval rules, calculator concurrency,
market-value guards, contact logging, and pickup without retaining fixtures.
