# Loot Tracker cutover checklist

**Status: local rehearsal only.** The old app remains the system of record.
Do not use this copy to issue money or record a bank run. These figures describe
one export, not today's balances.

## Reconcile before switching

1. **Buy Log > Review payments**: 45 open holds (41 cash-ready, 4 check
   references without matching payment coverage). Match the physical bag,
   check register, and linked ledger against each offer. A manager may release
   a hold with a reason only after verifying *nothing* has been prepared or
   paid. If money has already been set aside or handed out, keep the hold
   until it can be matched to the correct evidence. Never issue it again.
2. **Safe Log > Safe Counts**: compare the 17 unbanked deposits and their total
   to physical envelopes and bank receipts. Verify prior bank runs before
   selecting anything. Establish fresh Buy Cash and sealed roll counts separately.
   The combined estimate includes both plus outstanding deposits.
3. **Exceptions**: review 5 historical PASS labels with nonzero payment flags.
   Only 28 zero-payment PASS records were classified automatically. Two invalid
   buys, 205 unclassified cash rows, and 48 no-amount rows are archived only.
   Do not guess their amounts, pool or links. The export has no per-till sheets.
4. **Photos**: 2,776 public references on 2,507 buys load from the old host
   only on request. They are not copies. Obtain the private originals and
   preserve required files before retiring the old storage.
5. **Inventory**: reconcile actual singles stock to the recorded value. Enter
   missing sales reports and approved adjustments only once. Mixed and unknown
   buy types are not assumed to be all singles.

## What staff can use

| Area | Local behavior and differences from the handoff |
| --- | --- |
| Intake and pricing | Buy Intake includes on-the-spot purchases. Tablet handoff, pricing, pass with card return, cash/check, contact, decline and pickup retain payment safeguards. The existing app's stages and navigation are retained. |
| Buy history | Search, sort, 50-row display increments, table/cards, deep links, history, filtered completed CSV. Admin historical CSV import is for prior-day receipts only, up to 500, with duplicate and high-value safeguards. It never withdraws cash. |
| Dashboard and customers | Oldest work, totals, payout, pickup badge and customer drill-down. Customer records remain distinct profiles; verify shared phone numbers. |
| Cash | Leads and card supervisors retain manual entry access. Buy Cash starts at the last physical count and includes subsequent movements; count comparisons deduct buy withdrawals only. Sealed rolls are separate. Cash entries retain audit history instead of allowing direct overwrite or self-delete. Record each actual deposit before batching. Linked buys open in a summary dialog. |
| Consignment | Sale/return, employee-specific payout batches, optional Square fee before per-card splits, check details and duplicate payout protection. Reconcile disbursements with the actual payment register. |
| Trades and shows | Employee trades enforce a $5 maximum difference. Show buys, sales, trades and partial trades are separate from the existing show deal calculator. |
| Reports | Store/show analytics and global activity restricted to management. Staff retain scoped buy history. Square sales amounts are entered manually, not synced. |
| Photos and summary | New uploads use private storage and signed URLs. Removal detaches a reference; it is not storage erasure. Discord requires server-only configuration and is not posted automatically. |

## Final rehearsal

- Snapshot: 17,147 source rows; 3,703 buys (3,548 accepted, 57 declined,
  98 open including the 45 holds), 2,956 cash movement legs, 35 counts,
  6 consignments, 11 trades, 1 show buy and 10,183 activity rows. 1,689
  accepted buys lacked a pickup flag; Step 3 decisions take precedence.
- Validate role assignments and tablet pairing on staging. Historical staff
  labels do not create logins. Exercise a new and returning seller through
  pickup, pass and return, an adjusted cash/check payout, a deposit and a bank
  batch. Check audit history, reconciliation and totals with two staff members.
- Test an actual phone photo upload and authorized viewing in staging.
  Configure server-only DISCORD_SAFE_WEBHOOK_URL, SUPABASE_URL and
  SUPABASE_PUBLISHABLE_KEY. Test against a non-production channel first.
- Run the unit suite, build, and rollback tests in tests/{buy-workflow,
  safe-history,tracker-parity}.integration.sql on an isolated local database.
  The Playwright tracker-parity spec checks desktop and mobile views;
  set CHECK_IMPORTED_HOLDS=1 for the imported snapshot. It does not pay buys.
- Freeze old-app writes, take a final export, and compare with the rehearsal.
  The [local importer](local-legacy-import.md) rejects changed or missing
  prior IDs and does not sync updates. Rehearse a fresh import in isolation
  and reconcile exceptions before a separately approved hosted transfer.
  Do not deploy the local test-data tools or copy local test accounts.
- Keep backups, test restore and agree on rollback before switching.
  The local command `node scripts/export-local-sql.mjs ..\work\tracker-private.sql`
  writes a **new private file** outside the repository. It is a PostgreSQL
  public-schema export, not an in-app export or standalone restore. It omits
  authentication, profile/account and tablet pairing rows, private archive
  and photo binaries. Back these up separately and validate references,
  access policies, and restored totals before relying on the backup.
- Switch only after sign-off. Keep the old app read-only. If totals differ,
  stop writes, capture the delta and reconcile before resuming in one system.
