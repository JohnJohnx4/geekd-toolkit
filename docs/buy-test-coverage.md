# Buy Workflow Test Coverage

## What Each Layer Proves

| Layer | What it exercises | What it does not prove |
| --- | --- | --- |
| Vitest unit/component tests | Actual React components and pure functions; mocked backend responses; validation, request payloads, errors, retries, and UI states | That Supabase accepts a request or saves data |
| PostgreSQL integration script | Real migrations, permissions, constraints, financial logs, workflow functions, and transactional rollback | Real browser interaction, image storage, or simultaneous multi-session load |
| Playwright browser journeys | Actual Chrome, actual local Supabase Auth/REST/Storage, real photo files, and persisted workflow changes | Physical camera hardware, Safari/WebKit, or production-host configuration |

The unit/component test count includes existing shared-UI and legacy-screen tests.
It is not a percentage of application code covered. The other toolkit tools do not
have the same depth of coverage as the buy workflow.

## Intake and Photos

- New customer details cannot create a buy before supervisor review and confirmation.
- An existing customer's phone number autofills their name, phone, and ID information.
- Unknown phone numbers offer new-customer registration; failed lookups show an error without saving.
- Multiple TCG/product selections work by pointer and keyboard in the two-column menu.
- Intake no longer requires or sends a customer card count; container details remain intact.
- Photo-save failures retain the original buy ID; retrying does not create a second buy.
- Photo processing generates a JPEG image and thumbnail with the configured dimensions and quality.
- Unsupported file types, files over the size limit, corrupt images, portrait/landscape dimensions, and object-URL cleanup are tested.
- Both image objects must upload before the database photo record is attached.
- Failed image uploads, failed thumbnail uploads, and failed metadata inserts can be retried with stable upsert paths.
- Already attached photos are skipped rather than uploaded or inserted again.
- Signed-URL requests specify a one-hour expiration; signing/loading errors stay errors rather than exposing public URLs. The tests do not wait an hour to test token expiration.
- The gallery loads thumbnails before full images and clears old images when switching buys.
- Browser tests upload actual PNG bytes, verify the stored JPEG thumbnail is 120 pixels wide, and open the 320-pixel inspection image from another employee session.

## Queues and Pricing

- Queue sorting uses submission timestamps, not the transaction date.
- Severe, aging, and new entries are grouped correctly, including exact day boundaries and custom settings.
- The current employee's pricing work appears before other employees' work.
- Missing staff IDs do not mark someone else's buy as yours; ties are deterministic.
- Legacy contacted buys without timestamps are not assigned invented follow-up dates.
- Queues load beyond 250 records, deduplicate moving records, and reject partial results if a later page fails.
- Save Progress does not complete pricing or mark payment ready.
- Singles and bulk percentages remain independent; the combined percentage is weighted by value.
- Cash-driven offers, percentage presets, step controls, and per-card bulk rates are tested.
- Manual singles and bulk totals remain editable; the removed card calculator is not shown.
- Historical worksheets are preserved without locking manual pricing, and the retired calculator endpoint is unavailable.
- Browser journeys save pricing, leave the workspace, reopen it, verify saved singles and bulk totals, and then finish pricing.

## Contact and Admin Settings

- Contact confirmation is disabled until an outcome is selected.
- Answered, left-message, and no-answer outcomes send the correct saved value.
- Cancelling a contact dialog saves nothing; saving locks confirmation and dismissal.
- Failed contact saves show their error inside the dialog and preserve the selection for retry.
- Contact history preserves employee identity and timestamps; latest-contact ordering is tested.
- An unanswered call does not permit pickup; closed buys cannot receive another pickup-contact update.
- Admin settings load persisted values; a failed load cannot overwrite them with defaults.
- Zero, negative, fractional, excessive, and incorrectly ordered timing values are rejected.
- Save failures preserve the draft; valid saves include all three shared timing values.
- Database tests confirm ordinary employees cannot change settings and admins can.

## Payments, Completion, and Audit

- Cash, check, and mixed payment methods show the correct fields and calculate the breakdown.
- Partial preparation is allowed; final handover requires the full payout and explicit confirmation.
- Duplicate or blank check numbers, invalid amounts, unavailable approval status, and unreconciled payments block submission.
- Exact approval thresholds do not require approval; amounts above them do.
- Required approval is unavailable to unauthorized employees and rechecked when the offer changes.
- On-the-Spot Entry saves contacted/completed status, payment records, and staff history in one transaction.
- Existing customers are reused instead of duplicated.
- Missing confirmation, invalid phone/name, future dates, empty products, negative values, mismatched payments, and duplicate checks are rejected.
- Repeating the same completed-entry request does not duplicate a buy or payment. Retrying with changed details is rejected instead of silently saving different information.
- Unauthorized high-value entries fail; an authorized approver can submit one and is recorded in the approval log.
- Ordinary employees and anonymous callers cannot execute supervisor-only completion operations.
- Pickup collects prepared checks without creating additional cash withdrawals or checks.
- Cancellation does not pretend physical cash has returned. Explicit reconciliation balances the cash ledger and card return is recorded separately.
- Paid buys cannot change payout without reconciliation. Reopened, unchanged-payout corrections do not pay the customer twice.
- Quick payout adjustments update the offer/percentage, retain the singles/bulk allocation and written checks, and require explicit confirmation for cash returned to the safe.
- Inline cash edits and both whole-dollar rounding directions preview the payout/percentage without opening another modal. Saving the payment commits all changes atomically; failed pickup or check issuance rolls back offer and ledger changes.
- Database tests cover repeated partial returns, net prepared cash, topups, full reconciliation after partial returns, stale requests, high-value authorization, staff restrictions, and adjusted pickup.
- Browser cash journeys round cents during preparation and reduce a funded payout during pickup, verifying the cash-in entry and unchanged original withdrawal.
- Browser journeys verify intake/pricing/purchaser staff, pickup-event identity, and visibility in Completed Buys.
- Existing history tests check pagination, buy/customer filtering, refresh behavior, stale responses, and sensitive-field redaction.

## Real Browser Scenario Matrix

Each row goes through intake, a real photo upload, supervisor pricing, saved/reopened
pricing totals, payment preparation, customer contact, and confirmed pickup.

| Customer | Payment | Payout | Browser viewport |
| --- | --- | --- | --- |
| New | Cash | $300 | Desktop, 1440px |
| Existing | Cash | $300 | Phone, 390px |
| New | Check | $750 | Desktop, 1440px |
| Existing | Check | $750 | Phone, 390px |
| New | Check | $500 | Desktop, 1440px |
| Existing | Mixed: $250 cash + $500 check | $750 | Tablet, 768px |

## Remaining Gaps

- Physical iPad/iPhone camera permissions, actual touchscreen gestures, and Safari/WebKit.
- Production Netlify configuration, hosted Supabase permissions, email delivery, and recovery links.
- Load testing, genuinely simultaneous multi-device writes, and long network outages. Payment safeguards and retry protection are covered, but are not a concurrency stress test.
- Restoring a production backup or applying the complete migration history to a brand-new empty database.
- Complete automated coverage of reservations, timers, printing, and cash-drawer tools.

## Running the Tests

Run layers sequentially on development machines to avoid CPU-contention timeouts.

```powershell
npm test
npm run test:e2e
Get-Content -Raw tests/buy-workflow.integration.sql | docker exec -i supabase_db_geekd-toolkit psql -U postgres -d postgres -v ON_ERROR_STOP=1
npm run build
```

The browser suite refuses a hosted Supabase URL. It creates disposable local
accounts/customers and cleans up only its own buys, photos, and financial logs.
The SQL suite runs in one rollback-only transaction, so test accounts, policy
changes, payouts, and audit events are not retained.
