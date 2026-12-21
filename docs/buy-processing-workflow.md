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

Enter singles and bulk market values directly in the full-screen pricing workspace.
Offers remain independently adjustable by percentage or cash amount; bulk also
supports per-card offer pricing. The individual card-price calculator is removed.
Historical worksheet data and audit records are retained but do not lock the totals.
After pricing, the supervisor can prepare payment or return to their queue.

## Payout Adjustments

Card Supervisors edit Cash amount directly while preparing payment or completing
pickup. Round down and Round up buttons round that amount to a whole dollar in
the same dialog. The payout and percentage preview update immediately; saving
the payment saves the offer too, keeping the relative singles and bulk offer
allocation. Market values and written checks do not change. Unsaved changes can
be cancelled without changing the buy.

Reducing a funded payout requires confirmation that the excess cash was returned
to the safe. The original withdrawal stays intact and a cash-in entry records the
actual return. Increases require pulling the additional cash before pickup.
The offer adjustment, cash reconciliation, and payment preparation or pickup save
atomically. A failed payment action rolls back all of them. Adjustments record the
employee, old/new offers and percentages, and cash returned.
High-value adjustments require an authorized approver; stale or collected payments
cannot be adjusted through this action.

## On-the-Spot Entry

`/loot-tracker/OnTheSpot` records an already-processed buy. Card Supervisors enter
customer details, market values, offer amounts, and the actual cash/check breakdown,
then confirm the customer was contacted and paid and the store retained the cards.
One transaction creates the buy, records staff milestones and contact, prepares
cash/check logs, and completes pickup. Failure rolls back the entire entry. Retries
reuse a request ID to avoid duplicate payments. A high-value authorized approver
must submit entries above the configured payout threshold.

## Deployment and Verification

Apply migrations `20261220000100` through `20261220000900` before deploying the UI.
These are additive migrations, not a database reset. They are applied locally only.

Run `npm test` for component and pure-function tests. Run
`tests/buy-workflow.integration.sql` with `psql -v ON_ERROR_STOP=1` against the local
Supabase database. The integration script uses a rollback-only transaction, covering
cash/check/mixed completion, retry protection, approval rules, manual pricing with
historical worksheets, contact logging, and pickup without retaining fixtures.
