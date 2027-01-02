# Local Legacy Data Merge

The legacy export is not a Supabase backup. It contains application data as
`CREATE TABLE` and `INSERT` statements. The importer reads the recognized literal
format without executing any statements from the export. Use the local
`supabase_db_geekd-toolkit` Docker container. Do not apply this importer to a hosted
database. Apply local migrations through `20261221003300` first.

```powershell
# Aggregate audit. Prints no customer records.
node scripts/legacy-export.mjs PATH_TO_EXPORT.sql

# Exercise all mappings and constraints; roll back.
node scripts/import-legacy.mjs PATH_TO_EXPORT.sql

# Back up the public schema and commit the merge. Use a new backup path outside the repo.
node scripts/import-legacy.mjs PATH_TO_EXPORT.sql --commit PATH_TO_BACKUP.dump
```

The export and any backups can contain production personal information. Keep
them outside source control. Local app access still requires existing logins;
historical staff names are inactive roster entries, not new accounts. The
importer never contacts external photo URLs or writes to a hosted instance.

## Mapping

- Buys, customer records, staff labels, activity, classified register and
  safe movements, historical safe counts, and card-show records use the
  existing app tables. Structured types are recovered only when the source
  label is recognizable.
- A customer uses the app's existing name-and-phone lookup. A newly created
  customer uses the most recent nonblank ID for that lookup; existing profile
  fields are not overwritten. Original phone and ID values on each source
  buy remain in the private database archive.
- Links use exact source transaction IDs only. Unclassified movement rows,
  no-amount rows, and records with amounts rejected by the live schema remain
  in the archive without affecting balances or buy totals.
- The export has check numbers but not check amounts, and it does not contain
  per-till opening and closing sheets. The import does not invent either.
  Verify historical payment evidence before processing an imported open buy.
- Consignments and trades populate their staff workflows. Source activity
  details remain archived. Eligible public Base44 photo URLs can be loaded
  on demand from an imported buy. Private files are not migrated.
- A finished Step 3 decision is preserved even when the contact field never
  changed to picked up. An unresolved open payment is held for review.
  See [tracker cutover](tracker-cutover.md) before releasing any holds.

All original rows are stored in the non-API `legacy_import.source_rows` table.
A repeat import skips identical table/ID pairs. If an existing source row has changed or is missing from the next export, the transaction stops for reconciliation. This is not a sync tool. A dry run after a
successful import should report zero new source rows. The local admin
**Clear all app data** action clears this archive too.
