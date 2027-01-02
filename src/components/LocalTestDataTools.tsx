import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Paper, Stack, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { counterError } from '../services/supabase/counter';
import { finishTestDataFileCleanup, getPendingTestDataFiles, runTestDataAction, type TestDataAction } from '../services/supabase/localTestData';

type Action = {id:TestDataAction;label:string;detail:string;phrase?:string};
const seeds:Action[] = [
  {id:'seed_customers',label:'Add 10 test sellers',detail:'Realistic names and fictional phone numbers. No logins are created.'},
  {id:'seed_buys',label:'Add 10 test buys',detail:'Adds tablet submissions, queued buys, pricing in progress, payment, pickup and completed buys to available test sellers.'},
  {id:'seed_history',label:'Add 6 months of test data',detail:'Includes test sellers, buy payouts, opening and closing counts, and banked and unbanked deposits.'},
  {id:'seed_safe',label:'Add 30 days of safe logs',detail:'Adds only safe cash movements and Safe Counts, without creating buys or changing any tills.'},
];
const resets:Action[] = [
  {id:'clear_buys',label:'Clear all buys',detail:'Removes buys, tablet and customer buy submissions, buy photos, and linked payments. Sellers and unrelated cash entries stay.',phrase:'CLEAR BUYS'},
  {id:'clear_users',label:'Clear non-admin users',detail:'Removes non-admin logins. Administrator accounts and seller records stay. Some linked photos or approvals require clearing buys first.',phrase:'CLEAR USERS'},
  {id:'clear_logs',label:'Clear all logs',detail:'Removes activity, cash, inventory, contact and count logs. Remove any buys with linked payments first.',phrase:'CLEAR LOGS'},
  {id:'clear_counts',label:'Clear opening and closing logs',detail:'Removes register sessions, pending deposit records and Safe Counts. Existing bank withdrawals and other cash movements stay.',phrase:'CLEAR COUNTS'},
  {id:'clear_all',label:'Clear all app data',detail:'Removes local buys, sellers, non-admin logins, logs, releases, reservations, articles and uploads. Admin accounts, the TCG catalog and app settings stay.',phrase:'CLEAR ALL'},
];

export default function LocalTestDataTools({onUsersChanged}:{onUsersChanged:()=>void}) {
  const [selected,setSelected]=useState<Action|null>(null);
  const [typed,setTyped]=useState('');
  const [busy,setBusy]=useState<TestDataAction|'files'|null>(null);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [filesPending,setFilesPending]=useState(false);
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    let active=true;
    getPendingTestDataFiles().then(files=>{
      if(active) {setAvailable(true);setFilesPending(files.length>0);}
    }).catch(()=>{
      if(active) setError('Local test-data tools are not available. Check the local database and install the test-data SQL files.');
    });
    return ()=>{active=false;};
  },[]);

  function open(action:Action) {
    setTyped('');setError('');setMessage('');setSelected(action);
  }

  async function cleanup() {
    try { await finishTestDataFileCleanup(); setFilesPending(false); }
    catch (cause) {
      setFilesPending(true);
      setError(counterError(cause,'Unable to finish removing local uploads.'));
    }
  }

  async function retryCleanup() {
    setBusy('files');setError('');await cleanup();setBusy(null);
  }

  async function run() {
    if (!selected || busy || (selected.phrase && typed!==selected.phrase)) return;
    setBusy(selected.id);setError('');
    try {
      const result=await runTestDataAction(selected.id,typed);
      setSelected(null);
      setMessage(result.message);
      if (selected.id==='clear_users' || selected.id==='clear_all') onUsersChanged();
      if (selected.id==='clear_buys' || selected.id==='clear_all') await cleanup();
    } catch(cause) {
      setError(counterError(cause,'Unable to run this test data action.'));
    } finally {setBusy(null);}
  }

  const section = (title:string, actions:Action[], destructive=false) => <Stack component="section" spacing={0} divider={<Divider/>}>
    <Typography variant="h2" sx={{pb:1}}>{title}</Typography>
    {actions.map(action=><Stack key={action.id} direction={{xs:'column',md:'row'}} alignItems={{md:'center'}} justifyContent="space-between" gap={1} py={1.5}>
      <Typography variant="body2" color="text.secondary">{action.detail}</Typography>
      <Button color={destructive?'error':'primary'} variant="outlined" sx={{flexShrink:0,minHeight:44}}
        startIcon={destructive?<DeleteOutlineIcon/>:<AddIcon/>} onClick={()=>open(action)} disabled={!!busy||!available}>{action.label}</Button>
    </Stack>)}
  </Stack>;

  return <Stack spacing={2.5}>
    <Alert severity="warning">Local development only. Seeded entries affect local cash balances.</Alert>
    {message && <Alert severity="success">{message}</Alert>}
    {!selected && error && <Alert severity="error">{error}</Alert>}
    {filesPending && <Alert severity="warning" action={<Button disabled={!!busy} onClick={()=>void retryCleanup()}>Finish cleanup</Button>}>
      Some uploads are still queued for deletion.
    </Alert>}
    <Paper variant="outlined" sx={{p:{xs:2,sm:3}}}>{section('Seed Test Data',seeds)}</Paper>
    <Paper variant="outlined" sx={{p:{xs:2,sm:3}}}>{section('Clear Local Data',resets,true)}</Paper>
    <Dialog open={!!selected} onClose={busy?undefined:()=>setSelected(null)} fullWidth maxWidth="xs" aria-labelledby="local-test-action-title">
      <DialogTitle id="local-test-action-title">{selected?.label}</DialogTitle>
      <DialogContent><Stack spacing={2} pt={0.5}>
        {error && <Alert severity="error">{error}</Alert>}
        <Typography>{selected?.detail}</Typography>
        {selected?.phrase && <>
          <Alert severity="warning">This cannot be undone.</Alert>
          <TextField autoFocus label={`Type ${selected.phrase}`} value={typed} disabled={!!busy} autoComplete="off"
            onChange={event=>setTyped(event.target.value)}/>
        </>}
      </Stack></DialogContent>
      <DialogActions>
        <Button disabled={!!busy} onClick={()=>setSelected(null)}>Cancel</Button>
        <Button variant="contained" color={selected?.phrase?'error':'primary'}
          disabled={!!busy || (!!selected?.phrase && typed!==selected.phrase)} onClick={()=>void run()}>
          {busy?'Working...':selected?.phrase?'Permanently clear':'Add test data'}
        </Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
