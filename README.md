# Geek'd Toolkit

React + TypeScript + Vite app for Geek'd store tools. The current branch includes the reservations app plus the toolkit-native buy workflow being migrated from Loot Tracker.

## Loot Tracker Integration Status

Integration work continues on `feature/loot-tracker-parity`, using the updated Loot Tracker as a functional reference while retaining toolkit styling and Supabase services.

- New Buy Entry includes a customer tablet inbox and manual intake for new and returning sellers.
- Buy Log and Completed Buys include table/card views, customer search, buy-type and date/time filters, and session preferences.
- Buy cards show available photos and staff attribution, with contact-status actions for active buys.
- Buy payouts link cash and check entries, including split payments, to their transaction.
- Intake supports multiple games and singles/sealed selections, plus private photos with separate preview and inspection images.
- Browser verification of the latest buy-log changes remains pending.

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- Docker Desktop, if running Supabase locally
- Supabase CLI, or use it through `npx supabase`

## Install

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local` before starting the app.

## Environment

Frontend variables:

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

Server-only variables are only needed when using the local Vite proxy or Netlify function to create employee accounts:

```bash
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
```

Do not commit `.env`, `.env.local`, or any Supabase secret key.

## Run With Hosted Supabase

Use the hosted project URL and publishable key in `.env.local`, then run:

```bash
npm run dev
```

The app runs at `http://127.0.0.1:5173` by default.

## Run With Local Supabase

Start the local Supabase stack:

```bash
npm run supabase:start
```

After it starts, copy the local API URL and anon key from `supabase status` into `.env.local`:

```bash
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<local anon key>
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_PUBLISHABLE_KEY=<local anon key>
SUPABASE_SECRET_KEY=<local service_role key>
```

Apply or reset the local database:

```bash
npm run supabase:reset
```

Then start the app:

```bash
npm run dev
```

## Database Migrations

Migrations live in `supabase/migrations`.

Useful commands:

```bash
npm run supabase:push
npm run supabase:reset
```

Use `supabase db push` against a linked hosted project only when you are ready to apply the branch migrations to that project.

## Employee Accounts

Employee login uses Supabase Auth. Employee profile/role data is stored in:

- `reservation_profiles`
- `loot_staff_profiles`

Roles currently include:

- `guest`
- `staff` (Retail Staff)
- `lead`
- `card_supervisor`
- `manager`
- `owner`
- `super_admin`

The Admin Controls screen can create/manage employee users when the server-only Supabase variables are configured.

## Buy Workflow

### Counter setup

1. Sign in on the staff device as a Card Supervisor, Manager or Super Admin.
   Open New Buy Entry > Pair tablet.
2. On a separate, signed-out device open `/sell` on the same deployment. Enter
   the single-use code within five minutes. Pairing lasts up to 12 hours in that
   tab. Use HTTPS and a dedicated kiosk browser with autofill disabled in store.
3. The seller enters a phone number, confirms their first name and last initial or enters a new
   name, then selects games and formats. Only staff can see the full matched profile.
   The tablet clears the form after submission or two minutes of inactivity.
   A submission is not a customer account or an accepted buy.
4. The employee opens Review intake in the tablet inbox (refreshes every 10 seconds),
   verifies the seller and items, and adds photos, container and optional count.
   Queue the buy or use Price now to claim it immediately. If the tablet is
   unavailable, use manual entry. Record a paid buy is for back-entry only.
5. Start Next Buy claims the oldest available buy. Save Progress keeps a draft;
   Finish pricing offers payment now or later. For waiting sellers, record
   in-person contact after payment is prepared, then confirm the handoff.

The dashboard counts completed pickups by decision date in Orlando time, falling
back to transaction date for older records without a decision timestamp. Paid vs.
market divides total payouts by total market value. Managers can check for missing
prices, above-market payments and mismatches against linked cash/check logs.

### Browser Regression Tests

Run `npm run test:e2e` with Docker and local Supabase running. Use
`npm run test:e2e:headed` to watch the browser. Google Chrome must be installed;
`E2E_BROWSER_CHANNEL=msedge` selects installed Microsoft Edge instead.

The suite starts its own dev server on port 5174 and refuses hosted Supabase URLs.
It creates disposable Retail Staff, Card Supervisor, Manager and Guest accounts with generated
passwords. Fixtures are removed after the run; existing accounts and buys are not reset.
Docker access is required for local fixture setup and cleanup.

Journeys cover new and existing sellers at $300 (cash) and $750 (check), exactly
$500 (check), and a $750 mixed payout. Each exercises intake, supervisor pricing,
payment preparation, and confirmed pickup through the browser, then verifies customer
reuse, employee attribution, linked ledgers, collected checks, completion logs, and
that pickup does not deduct cash or issue checks twice. Separate browser sessions
exercise tablet intake, manager approval, in-person handoff and guest access.

Failure screenshots and traces are saved under `test-results/`, with an HTML report
under `playwright-report/`. These artifacts are ignored by Git. Treat them as local
test artifacts: traces can contain disposable test credentials and session data.

Buy sections are Not Started, In Progress, Needs Cash / Check, Ready for Pickup,
Completed, and Cancelled. Use the contextual buy actions instead of editing status flags.
Card Supervisors, Managers, and Super Admins can start/resume pricing, prepare safe cash
or checks, cancel, reconcile payment, and reopen finalized buys. Other active employees
can complete an already-funded pickup. Payment defaults to cash below $500 and a check
at $500 or more; split payments remain available.

Safe withdrawals are recorded when cash is prepared, not again at pickup. Increasing
the cash target withdraws only the difference. High-value approval is required before
preparing payouts above the configured threshold. Cancellation keeps outstanding funds
and card returns visible until reconciled. Reopening a completed buy preserves payment
history and blocks repayment until funds are returned, or an unchanged-payout correction
is explicitly finalized without a new payment. Reasons and employee identities are audited.

## Testing Changes

Use `npm run test:regression` for the local unit, database, and browser checks,
and `npm run test:stress` for the separate bounded load profile.
See [Regression and Load Checks](docs/regression-and-load.md) for prerequisites,
coverage, and how to interpret timings.

## Cash Ledger

For local dev, [Test Data Tools](docs/local-test-data.md) explains how to seed
synthetic buys, bank history, and counts or clear local records.

In **Opening & Closing Procedures**, Leads and managers can record one opening count and
one closing count per business date for the three tills. Opening checks each
till against the most recent close and requires notes on discrepancies.
Count Front Left, Front Right, then Bar. Opening also saves a separate Buy Cash
count against the opening ledger balance. Closing keeps all loose coins and
enough bills to leave $300.00 through $300.99 in each till. The
excess is recorded in **Register log** as a safe drop pending bank deposit.
Safe drops are still Register Cash; only the manager's bank deposit posts
a Register Cash withdrawal. Select multiple drops to post them together with
one bank reference. Apply migration 20261221001900 before using this workflow.

The Safe Cash Log tracks Register, Buy and Show cash, plus the value of coin
rolls in the safe. Use an Opening balance entry to record cash not already
represented in the ledger. Existing safe entries carry forward as Buy Cash.
Balances are expected amounts, not physical cash counts. Business dates run
from 6:00 a.m. to 6:00 a.m. Eastern; entries after midnight stay with the
prior business date until the cutoff.

For shows, record a bank withdrawal into Show Cash, log cash sales or expenses,
then record the money returned to the bank as a withdrawal from Show Cash.
Use the notes to identify the show or till. Moves between tracked sources,
including coin rolls sent to the register, post both sides together.

## Customer Accounts

Customers and employees share the sign-in screen. Use email and password or Continue with Google.
Google sign-in does not grant employee access; tools still require an active staff profile.
After the customer verifies their email, an employee confirms identity and links that email
from the Customers edit drawer. Account links cannot be reassigned through the portal.
The portal returns only linked buy history and anonymous queue statistics, excluding internal notes and ID data.
Queue positions are current; median turnaround is historical and shown only with at least five recent samples.

For hosted Google sign-in, enable Google in Supabase Auth, enter the Google OAuth client
ID and secret, register the Supabase Auth callback in Google Cloud, and allow
`https://<app-host>/loot-tracker/customer` under Supabase Auth redirect URLs.
For local testing, enable `[auth.external.google]` in `supabase/config.toml`, provide
`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`
to the local Supabase CLI, then restart Supabase. Register the local Supabase
`/auth/v1/callback` URL on the Google OAuth client. Keep the secret server-side.
Use localhost or HTTPS for the app callback.

## Role Authority

The seven roles are Guest, Retail Staff, Lead, Card Supervisor, Manager, Owner and Super Admin.
Manager and Super Admin roles have admin access. Owner alone does not.
Managers and Super Admins can approve high-value buys. Only Super Admin initially
has protected-policy management permission.
Roles and approval thresholds are configured under Admin Controls > Roles & Approvals.
Buy payouts above $1,000 require recorded authorization for the current customer, valuation and payout amounts.
The threshold applies to combined cash and checks; exactly $1,000 is allowed without
elevated approval unless flagged. A supervisor can flag a high-value card during
pricing with a required note. Once saved, this requires approval regardless of total.
Review pending payouts on the buy dashboard. Approval does not move cash.
Trade policy is configured but will be enforced when the employee trade workflow is implemented.

Legacy Admin accounts migrate to Manager; Owner + Manager accounts migrate to Super Admin.
Legacy Buy Intake Only accounts migrate to Retail Staff. Guest accounts cannot use employee buy/payment tools.
A trusted database operator must assign the first Super Admin using
`supabase/snippets/bootstrap_owner_manager.sql` with the verified employee email supplied as `owner_email`.
Subsequent assignments can be managed by Super Admin accounts in User Management.

## Verification

Before pushing a branch, run:

```bash
npm run build
```

`npm run lint` is available, but the imported legacy Loot Tracker code may still need cleanup as migration work continues.
