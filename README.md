# Geek'd Toolkit

React + TypeScript + Vite app for Geek'd store tools. The current branch includes the reservations app plus the toolkit-native buy workflow being migrated from Loot Tracker.

## Loot Tracker Integration Status

Integration work continues on `feature/loot-tracker-parity`, using the updated Loot Tracker as a functional reference while retaining toolkit styling and Supabase services.

- New Buy Entry is an employee-facing section inside the app, with existing/new seller lookup and queue submission.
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

### Browser Regression Tests

Run `npm run test:e2e` with Docker and local Supabase running. Use
`npm run test:e2e:headed` to watch the browser. Google Chrome must be installed;
`E2E_BROWSER_CHANNEL=msedge` selects installed Microsoft Edge instead.

The suite starts its own dev server on port 5174 and refuses hosted Supabase URLs.
It creates disposable Retail Staff and Card Supervisor accounts with generated
passwords. Fixtures are removed after the run; existing accounts and buys are not reset.
Docker access is required for local fixture setup and cleanup.

Journeys cover new and existing sellers at $300 (cash) and $750 (check), exactly
$500 (check), and a $750 mixed payout. Each exercises intake, supervisor pricing,
payment preparation, and confirmed pickup through the browser, then verifies customer
reuse, employee attribution, linked ledgers, collected checks, completion logs, and
that pickup does not deduct cash or issue checks twice.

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

## Customer Accounts

Customers and employees share the sign-in screen. Existing employees may use a password;
email-code sign-in can also create a customer account without granting an employee role.
After the customer verifies their email, an employee confirms identity and links that email
from the Customers edit drawer. Account links cannot be reassigned through the portal.
The portal returns only linked buy history and anonymous queue statistics, excluding internal notes and ID data.
Queue positions are current; median turnaround is historical and shown only with at least five recent samples.

Local email codes appear in the local mail viewer at `http://127.0.0.1:54324`.
For hosted deployment, configure SMTP and copy `supabase/templates/login-code.html` to
the Supabase Auth confirmation and magic-link email templates. Database migrations do not configure hosted email delivery.
Phone OTP sign-in is not implemented yet and requires a configured SMS provider.

## Role Authority

The seven roles are Guest, Retail Staff, Lead, Card Supervisor, Manager, Owner and Super Admin.
Manager and Super Admin roles have admin access. Owner alone does not.
Only Super Admin initially has protected-policy management and high-value approval permission.
Roles and approval thresholds are configured under Admin Controls > Roles & Approvals.
Buy payouts above $1,000 require recorded authorization for the current customer, valuation and payout amounts.
The threshold applies to combined cash and checks; exactly $1,000 is allowed without elevated approval.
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
