# Local Test Data Tools

Sign in to the local toolkit as an active super admin and open **Admin Controls
> Test Data**. The tab requires the Vite development server connected to local
Supabase. The SQL is deliberately outside migrations and normal seed files.
Do not apply it to a hosted or shared database.

The tools are installed without running any actions. To reinstall after a local
database reset, run this from the repository root in PowerShell:

```powershell
$files = @('supabase/local/admin-test-data.sql','supabase/local/admin-test-fixtures.sql')
foreach ($file in $files) {
  Get-Content -Raw -LiteralPath $file | docker exec -i supabase_db_geekd-toolkit psql -q -U postgres -d postgres -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw "Failed to install $file" }
}
```

## Seed Actions

- **Add 10 test sellers**: Creates fictional customer records, with no auth
  accounts. Use these records for customer lookup and the buy intake tools.
- **Add 10 test buys**: Uses existing test sellers. Creates two pending tablet
  submissions and eight buys: two new, two in progress, one needing payment,
  one awaiting pickup, and two completed. Includes an overdue intake, a
  follow-up contact, and linked payouts.
- **Add 6 months of test data**: Adds new test sellers, completed historical
  buys, the mixed queue, linked safe cash, register opens/closes, physical
  Buy Cash and coin roll counts, and a mix of banked and unbanked drops.
  Existing register days are not overwritten.
- **Add 30 days of safe logs**: Adds safe cash movements and physical counts
  without creating buyers, buys or register sessions.

Every seed run appends data. Seeded payments and cash entries change local balances.

## Reset Scope

- **Clear all app data** retains admin and owner accounts, the TCG catalog
  (including logos), role/approval settings, and buy workflow settings.
- **Clear all buys** keeps sellers and unlinked movements. It also clears
  buy submissions, linked payouts, and buy photos.
- **Clear non-admin users** removes logins without removing seller records.
  Staff references needed to display historical records are disconnected from
  sign-in. If photos or approvals still depend on a non-admin login, clear
  buys first.
- **Clear all logs** removes activity, contact, cash, inventory and count logs.
  It requires clearing buys first when they have linked payments.
- **Clear opening and closing logs** removes register sessions, pending
  nightly deposit records, and standalone physical cash counts. It does not
  reverse bank withdrawals.

Resets require exact typed confirmation and run in a database transaction.
Upload objects are deleted through the Storage API after a reset commits.
If that part is interrupted, **Finish cleanup** resumes the queued file work.

`tests/local-test-data.integration.sql` validates reset and seed workflows with
PostgREST's safe-delete guard enabled. Run it only on a local stack, using
`psql -U supabase_admin` so the test can load that guard. It rolls back all changes.
