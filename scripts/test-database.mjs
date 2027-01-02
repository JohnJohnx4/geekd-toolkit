import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const docker = (args, input) => spawnSync('docker', args, { cwd:root, input, encoding:'utf8', timeout:90000 });
const container = 'supabase_db_geekd-toolkit';
const context = docker(['context','inspect','--format','{{.Endpoints.docker.Host}}']);
const localSocket = /^(npipe:\/\/\/\/\.\/pipe\/docker(?:_engine|DesktopLinuxEngine)|unix:\/\/\/[^\s]+)$/i;
if (context.status !== 0 || !localSocket.test(context.stdout.trim()) ||
    (process.env.DOCKER_HOST && !localSocket.test(process.env.DOCKER_HOST))) {
  throw new Error('Database tests require a local Docker socket and the Toolkit Supabase container.');
}

const files = readdirSync(resolve(root,'tests')).filter(name=>name.endsWith('.integration.sql') && name!=='local-test-data.integration.sql')
  .sort().map(name=>'tests/'+name);
files.push('supabase/snippets/test_customer_portal.sql','supabase/snippets/test_register_cash_sessions.sql');

let failures=0;
for (const file of files) {
  const source = readFileSync(resolve(root,file),'utf8');
  const statements = source.replace(/^--.*$/gm,'').trim();
  if (!/^begin;[\s\S]*rollback;$/i.test(statements) || /^\s*(commit|end)\s*;/mi.test(
    statements.replace(/\$\$[\s\S]*?\$\$/g,''))) {
    throw new Error(file+' must run in a rollback-only transaction.');
  }
  const result=docker(['exec','-i',container,'psql','-X','-q','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],
    'SET statement_timeout=30000; SET lock_timeout=5000;\n'+source);
  if (result.status===0) process.stdout.write('PASS '+file+'\n');
  else {
    failures++;
    process.stderr.write('FAIL '+file+'\n'+(result.stderr || result.error?.message || 'Docker or psql failed.')+'\n');
  }
}
process.stdout.write((files.length-failures)+'/'+files.length+' database checks passed.\n');
process.exitCode=failures ? 1 : 0;
