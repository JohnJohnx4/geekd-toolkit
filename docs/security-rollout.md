# Security rollout

## Contain the previously shared credentials

In the hosted Supabase project, create a new server-only secret key. Replace
`SUPABASE_SECRET_KEY` in the Netlify server environment and other authorized jobs,
deploy and verify account creation, then revoke the exposed key. Do not put the
new key in a `VITE_` variable, Git, or chat. Rotate any reused test passwords and
review auth and API logs for unexpected activity. The publishable key is not
a replacement for access policies.

## Deploy and verify

- Deploy the updated app and apply its migrations in staging first. Take a backup
  before production changes. Do not use the local import or test-data tools on production.
- Verify that ordinary customer and buy views never return government IDs.
  Verify that only managers can reveal or replace a stored ID, and that a reveal
  is attributed in the activity log. Leaving the replacement blank preserves it.
- Test signed-out, guest, retail, supervisor, lead, and manager sessions. Check
  tablet pairing, private evidence, approvals, safe counts, bank deposits,
  and a complete cash and check buy. Retail should only see its own buy photos.
- Public photos on the legacy host are still public even if the Toolkit hides
  their links. Move needed originals to private storage, then remove or revoke
  the public copies on the old provider. Verify previously shared URLs no longer work.
- Reconcile imported payment holds and safe deposits using the
  [cutover checklist](tracker-cutover.md) before enabling live payouts.
