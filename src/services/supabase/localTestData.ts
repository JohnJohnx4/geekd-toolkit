import { getHeaders, requestJson, supabaseUrl } from './client';
import { counterError } from './counter';

export type TestDataAction = 'clear_all' | 'clear_buys' | 'clear_users' | 'clear_logs' | 'clear_counts'
  | 'seed_customers' | 'seed_buys' | 'seed_history' | 'seed_safe';

export const localTestDataEnabled = import.meta.env.DEV && supabaseUrl === '/local-supabase';

const rpc = <T>(name:string, payload:object) => {
  if (!localTestDataEnabled) throw new Error('Test data tools require local Supabase.');
  return requestJson<T>('rpc/'+name,{method:'POST',body:JSON.stringify(payload)});
};

export const runTestDataAction = (action:TestDataAction, confirmation:string) =>
  rpc<{message:string}>('local_test_data_action',{p_action:action,p_confirmation:confirmation});

type File = {bucket:string;path:string};
export const getPendingTestDataFiles = () => rpc<File[]>('local_test_pending_files',{});

export async function finishTestDataFileCleanup() {
  let previous = '';
  for (;;) {
    const files = await getPendingTestDataFiles();
    if (!files.length) return;
    const signature = JSON.stringify(files);
    if (signature === previous) throw new Error('The Storage API did not remove the queued uploads.');
    previous = signature;
    const byBucket = new Map<string,string[]>();
    for (const file of files) byBucket.set(file.bucket,[...(byBucket.get(file.bucket) ?? []),file.path]);
    for (const [bucket,prefixes] of byBucket) {
      const response = await fetch(`${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`,{
        method:'DELETE',headers:getHeaders(),body:JSON.stringify({prefixes}),
      });
      if (!response.ok) throw new Error(counterError(new Error(await response.text()),'Unable to remove uploaded files.'));
    }
  }
}
