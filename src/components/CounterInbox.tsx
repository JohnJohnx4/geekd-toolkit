import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import TabletMac from '@mui/icons-material/TabletMac';
import Refresh from '@mui/icons-material/Refresh';
import { counterError, dismissSubmission, issueTabletCode, pendingSubmissions, type CounterSubmission } from '../services/supabase/counter';
import { formatPhone } from '../utils/buyFormatting';

export function CounterInbox({ onReview, canPair, disabled, active = true }: {
  onReview: (submission: CounterSubmission) => void; canPair: boolean; disabled: boolean; active?: boolean;
}) {
  const [rows,setRows] = useState<CounterSubmission[] | null>(null);
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [loadError,setLoadError] = useState('');
  const [code,setCode] = useState('');
  const [dismiss,setDismiss] = useState<CounterSubmission | null>(null);
  useEffect(()=>{
    if (!active) return;
    let mounted=true;
    let timer: number;
    async function load(){
      try {
        const items = await pendingSubmissions();
        if(mounted){ setRows(items); setLoadError(''); }
      } catch {
        if(mounted) setLoadError('Could not refresh tablet submissions.');
      } finally {
        if(mounted) timer=window.setTimeout(load,10000);
      }
    }
    void load();
    return ()=>{mounted=false; window.clearTimeout(timer);};
  },[active,revision]);
  async function run(task:()=>Promise<void>){
    setBusy(true); setError('');
    try { await task(); }
    catch(cause){ setError(counterError(cause,'Could not connect to the store. Try again.')); }
    finally { setBusy(false); }
  }
  return <Stack spacing={1.5} component="section" aria-label="Tablet submissions">
    <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
      <Typography variant="h2" sx={{fontSize:19}}>Tablet inbox</Typography>
      {rows && <Chip label={rows.length} color={rows.length?'primary':'default'} />}
      <Box sx={{flex:1}} />
      <Tooltip title="Refresh inbox"><IconButton aria-label="Refresh inbox" disabled={busy} onClick={()=>setRevision(v=>v+1)}><Refresh /></IconButton></Tooltip>
      {canPair && <Button startIcon={<TabletMac />} variant="outlined" disabled={busy || disabled} onClick={()=>void run(async()=>setCode(await issueTabletCode()))}>Pair tablet</Button>}
    </Stack>
    {(error || loadError) && <Alert severity="error">{error || loadError}</Alert>}
    {rows?.length ? <Stack divider={<Divider />} sx={{maxHeight:330,overflowY:'auto'}}>
      {rows.map(row=><Stack key={row.id} direction={{xs:'column',sm:'row'}} gap={1} alignItems={{sm:'center'}} py={1.25}>
        <Box sx={{flex:1,overflowWrap:'anywhere'}}>
          <Typography fontWeight={700}>{row.customer_name}</Typography>
          <Typography color="text.secondary">{formatPhone(row.phone)} &middot; {new Date(row.created_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</Typography>
          <Typography>{row.description}</Typography>
        </Box>
        <Stack direction="row" gap={1}>
          <Button disabled={busy || disabled} onClick={()=>setDismiss(row)}>Dismiss</Button>
          <Button variant="contained" disabled={busy || disabled} onClick={()=>onReview(row)}>Review intake</Button>
        </Stack>
      </Stack>)}
    </Stack> : !loadError && <Typography color="text.secondary">{rows?'No sellers waiting for review.':'Checking for submissions...'}</Typography>}
    <Dialog open={active && !!code} onClose={()=>setCode('')} maxWidth="xs" fullWidth>
      <DialogTitle>Connect customer tablet</DialogTitle>
      <DialogContent><Stack spacing={2} pt={2}>
        <Typography>Open <strong>/sell</strong> on the store tablet using the store's Toolkit address. Enter this code within 5 minutes.</Typography>
        <Typography component="output" aria-label="Pairing code" sx={{fontFamily:'monospace',fontSize:28,fontWeight:700,textAlign:'center',bgcolor:'primary.light',py:2}}>{code}</Typography>
        <Typography color="text.secondary">The tablet can submit requests for 12 hours or until the tab closes. No employee login is needed.</Typography>
      </Stack></DialogContent>
      <DialogActions><Button onClick={()=>setCode('')}>Done</Button></DialogActions>
    </Dialog>
    <Dialog open={active && !!dismiss} onClose={()=>setDismiss(null)}>
      <DialogTitle>Dismiss {dismiss?.customer_name}'s request?</DialogTitle>
      <DialogContent sx={{pt:2}}>This removes it from the inbox without creating a buy.</DialogContent>
      <DialogActions><Button onClick={()=>setDismiss(null)}>Back</Button>
        <Button disabled={busy} color="error" onClick={()=>{const id=dismiss!.id;setDismiss(null);void run(async()=>{await dismissSubmission(id);setRevision(v=>v+1);});}}>Dismiss request</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
