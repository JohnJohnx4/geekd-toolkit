import { spawnSync } from 'node:child_process';
import { writeFileSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv[2];
if (process.argv.length !== 3 || extname(target || '').toLowerCase() !== '.sql') {
  throw new Error('Provide one new .sql path outside the repository.');
}
const repository = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const folder = realpathSync(dirname(target));
const location = relative(repository, folder);
if (!isAbsolute(location) && location.split(/[\\/]/)[0] !== '..') {
  throw new Error('Keep the SQL export outside the repository.');
}
const context = spawnSync('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], {encoding:'utf8'});
if (context.status !== 0 || !/^(npipe:|unix:)/.test(process.env.DOCKER_HOST || context.stdout.trim())) {
  throw new Error('Only local Docker sockets are supported.');
}
// Use PostgreSQL serialization for arrays, numeric precision, generated columns and references.
// No authentication schema, access tokens, device pairing records, or photo binaries.
const dump = spawnSync('docker', ['exec','supabase_db_geekd-toolkit','pg_dump','-U','postgres',
  '--schema=public','--no-owner','--no-privileges','--column-inserts','--rows-per-insert=100',
  '--exclude-table-data=public.buy_intake_tablets','--exclude-table-data=public.reservation_profiles',
  '--exclude-table-data=public.loot_customer_accounts','postgres'], { maxBuffer:256*1024*1024, windowsHide:true });
if (dump.status !== 0 || !dump.stdout?.length) throw new Error('Export failed; no file written.');
writeFileSync(join(folder,basename(target)),dump.stdout,{flag:'wx',mode:0o600});
console.log('Local public schema and data exported. Keep this file private.');
