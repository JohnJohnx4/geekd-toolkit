import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseLegacyExport } from './legacy-export.mjs';

const container = 'supabase_db_geekd-toolkit';
const maxBuffer = 64 * 1024 * 1024;
const csv = (value) => '"' + String(value).replaceAll('"','""') + '"';

function docker(args, input) {
  const result = spawnSync('docker',args,{input,maxBuffer,windowsHide:true});
  if (result.error) throw new Error('Docker command could not start: '+result.error.code);
  return result;
}

function main() {
  const [file,mode,backup,...other] = process.argv.slice(2);
  const commit = mode === '--commit';
  if (!file || other.length || (mode && !commit) || (commit && !backup)) {
    throw new Error('Usage: node scripts/import-legacy.mjs EXPORT.sql [--commit BACKUP.dump]');
  }
  const context = docker(['context','inspect','--format','{{.Endpoints.docker.Host}}']);
  const endpoint = process.env.DOCKER_HOST || context.stdout.toString().trim();
  if (context.status !== 0 || !/^(?:npipe:|unix:)/.test(endpoint)) throw new Error('Only a local Docker socket is supported.');
  const rows = parseLegacyExport(readFileSync(file,'utf8'));
  if (commit) {
    const dump = docker(['exec',container,'pg_dump','-U','postgres','-d','postgres','--format=custom','--schema=public']);
    if (dump.status !== 0 || !dump.stdout.length) throw new Error('Backup failed. Import did not start.');
    writeFileSync(backup,dump.stdout,{flag:'wx',mode:0o600});
  }
  const copies = Object.entries(rows).flatMap(([table,records])=>records.map(record=>{
    if (typeof record.id!=='string'||!record.id.match(/^[A-Za-z0-9_-]{1,100}$/)) {
      throw new Error('Invalid source record ID in '+table+'. Import did not start.');
    }
    return [table,record.id,JSON.stringify(record)].map(csv).join(',');
  }));
  const mappings = readFileSync(fileURLToPath(new URL('../supabase/local/merge-legacy-export.sql',import.meta.url)),'utf8');
  const sql = [
    '\\set VERBOSITY terse', 'begin;', "set local timezone='America/New_York';",
    "select pg_advisory_xact_lock(194621,99);", "select pg_advisory_xact_lock(194621,1);",
    'create temp table _legacy_stage (source_table text, source_id text, payload jsonb, primary key(source_table,source_id));',
    'copy _legacy_stage from stdin with (format csv);', ...copies, '\\.', mappings, commit?'commit;':'rollback;',
  ].join('\n')+'\n';
  const args=['exec','-i',container,'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'];
  const result=docker(args,sql);
  if (result.status !== 0) {
    // Terse Postgres messages omit row values and SQL context. Never print the input.
    const error = result.stderr.toString().split(/\r?\n/).find(line => line.startsWith('ERROR:'));
    throw new Error('Import rolled back. '+(error||'Check the local database.'));
  }
  process.stdout.write(result.stdout.toString().trim()+'\n');
  console.log(commit?'Import committed locally.':'Dry run only: all changes rolled back.');
}

try { main(); }
catch (error) { console.error(error.message || 'Legacy import failed.'); process.exitCode=1; }
