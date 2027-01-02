# Toolkit regression and load checks

Run these commands from the repo root with the local Supabase Docker stack
running, migrations applied, at least one active buying game, an active
local Super Admin fixture, and Chrome installed. Browser setup requires
the local Supabase publishable and fixture service credentials. The browser
suite uses port 5174, separate from the regular dev server. Use a disposable
or test-only database, not a copy being used by staff.

| Command | Purpose |
| --- | --- |
| `npm test` | Fast component and logic regressions. |
| `npm run test:db` | Database workflows and permissions. Each SQL case rolls back its records. |
| `npm run test:e2e` | Browser workflows using disposable accounts and seller records. |
| `npm run test:regression` | Unit, database, and browser checks in sequence. |
| `npm run test:stress` | Separate local performance and concurrent-intake checks. |

The SQL runner covers approval, intake, reservations, history, customer
isolation, register close, coin rolls, and bank deposits. The separate
admin reset test in `tests/local-test-data.integration.sql` is intentionally
excluded; see [Local Test Data Tools](local-test-data.md).

The browser suite exercises new and returning sellers, cash/check/mixed
pickup, manager approvals, tablet pairing and intake, register controls,
role restrictions, reservation cancellation and archive deletion, and
manager pages on desktop and mobile. Deeper payment and inventory invariants
are checked directly in SQL rather than repeated in browser tests.

## Load profile

- Six concurrent callers run 144 authenticated reads across the dashboard,
  a filtered 50-row Buy History page, and Safe Log. Requests go to localhost only.
- Six overlapping copies of the same normal intake request must all return
  the same buy ID, create one record, and post no cash movement.
- Three browser sessions at 1440, 768, and 390 pixels load a history with 340
  synthetic buys, reveal the next batch, switch sellers, and change to Cards.
  Tests fail on request errors, broken assertions, or horizontal page overflow.
- The profile is deliberately small and bounded. It prints timings and a
  fixture run ID. Timing percentiles are observations, not release thresholds;
  browser measurements have only three samples. No load profile runs on
  hosted Supabase, and neither browser traces nor screenshots are stored for load runs.

## Continuous integration

The **Toolkit regression** workflow starts a fresh Supabase stack and uses
synthetic fixtures and generated local keys. After its first GitHub run, add
the **Regression** status check to the target branch's ruleset or protection
settings to block merges when it fails. Keep stress tests separate and compare
runs on the same hardware rather than using developer-machine latency as a gate.

Buy History filters and sorts on the server before returning at most 50 rows per
requested status group. Completed CSV export still includes all matches. The
pagination timestamp excludes newly submitted buys until refresh; when staff
change existing buys during paging, reload to see their latest placement.

Keep payment and bank-deposit retry tests at the database or API layer.
Expand concurrency coverage where multiple staff can finish the same action
simultaneously, without repeating the same rules in browser tests.
