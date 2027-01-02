import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography } from '@mui/material';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import Close from '@mui/icons-material/Close';
import { depositRegisterBatch, fetchRegisterWorkspace, type RegisterCashSession } from '../services/supabase/registerCash';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { intakeRequestId } from '../utils/intakeRequestId';

const when = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'});

export default function BankDepositDialog({employee,onClose,onSaved}:{
  employee:string; onClose:()=>void; onSaved:()=>void;
}) {
  const [pending,setPending]=useState<RegisterCashSession[] | null>(null);
  const [ids,setIds]=useState<string[]>([]);
  const [note,setNote]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [version,setVersion]=useState(0);
  const [reference]=useState(()=> 'Bank run '+intakeRequestId().slice(0,12));
  useEffect(()=>{
    let active=true;
    setError('');
    setPending(null);
    setIds([]);
    fetchRegisterWorkspace().then(workspace=>{
      if(!active)return;
      if(!workspace.can_deposit)throw new Error('Manager access required.');
      setPending([...workspace.pending].sort((a,b)=>b.business_day.localeCompare(a.business_day)));
    }).catch(cause=>{if(active)setError(counterError(cause,'Unable to load pending deposits.'));});
    return ()=>{active=false;};
  },[version]);

  const total=(pending??[]).reduce((sum,row)=>sum+(ids.includes(row.id)?row.safe_drop_cents:0),0);
  const all=ids.length===pending?.length;
  async function save(){
    if(saving || !total)return;
    setSaving(true);
    setError('');
    try{
      await depositRegisterBatch(ids,note.trim()?reference+': '+note.trim():reference);
      onSaved();
    }catch(cause){
      setError(counterError(cause,'Unable to record bank deposit.'));
      setSaving(false);
    }
  }

  return <Dialog open fullWidth maxWidth="xs" onClose={saving?undefined:onClose} aria-labelledby="bank-title"
    slotProps={{paper:{sx:{m:1,width:'calc(100% - 16px)',maxHeight:'calc(100dvh - 16px)'}}}}>
    <DialogTitle id="bank-title">Bank Deposit
      <IconButton aria-label="Close" disabled={saving} onClick={onClose} sx={{float:'right'}}><Close/></IconButton>
    </DialogTitle>
    <DialogContent sx={{px:{xs:1.5,sm:3}}}>
      <Stack spacing={1.5} pt={1}>
        <Stack direction="row" gap={1}>
          <TextField label="Name" size="small" value={employee} slotProps={{input:{readOnly:true}}}/>
          <TextField label="Date (ET)" size="small" value={new Date().toLocaleDateString('en-US',{timeZone:'America/New_York'})} slotProps={{input:{readOnly:true}}}/>
        </Stack>
        {error && <Alert severity="error" action={<Button disabled={saving} onClick={()=>setVersion(v=>v+1)}>Reload</Button>}>{error}</Alert>}
        {!pending && !error && <CircularProgress size={24} aria-label="Loading deposits"/>}
        {pending && (pending.length===0?<Alert severity="info">No nightly deposits awaiting banking.</Alert>:<>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle2">Deposits going to the bank</Typography>
            <Button size="small" disabled={saving} onClick={()=>setIds(all?[]:pending.map(row=>row.id))}>{all?'Clear all':'Select all'}</Button>
          </Stack>
          <Box sx={{maxHeight:'36dvh',overflowY:'auto',border:1,borderColor:'divider',borderRadius:1}}>
            {pending.map(row=><Box component="label" key={row.id} sx={{display:'flex',alignItems:'center',cursor:'pointer',pr:1,py:1,
              borderColor:'divider',borderBottom:1,'&:last-child':{borderBottom:0},bgcolor:ids.includes(row.id)?'action.selected':undefined}}>
              <Checkbox checked={ids.includes(row.id)} disabled={saving}
                onChange={(_,checked)=>setIds(prev=>checked?[...prev,row.id]:prev.filter(id=>id!==row.id))}/>
              <Box sx={{flex:1,minWidth:0,overflowWrap:'anywhere'}}>
                <Typography variant="body2" fontWeight={600}>{when.format(new Date(row.recorded_at))}</Typography>
                <Typography variant="caption" color="text.secondary">{'origin' in row && row.origin==='cash'?'Cash deposit':'Close'} {row.business_day} · {row.staff_label}</Typography>
              </Box>
              <Typography variant="body2" fontWeight={700} color="success.main">{formatMoney(row.safe_drop_cents/100)}</Typography>
            </Box>)}
          </Box>
          <TextField label="Note (optional)" size="small" value={note} disabled={saving} onChange={event=>setNote(event.target.value)}
            slotProps={{htmlInput:{maxLength:100-reference.length-2}}}/>
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} aria-live="polite"
            sx={{p:1.75,bgcolor:'primary.main',color:'white',borderRadius:1}}>
            <Box><Typography variant="subtitle2">Depositing</Typography>
              <Typography variant="caption">{ids.length} of {pending.length} deposits selected</Typography>
            </Box>
            <Typography fontWeight={700} fontSize={20}>{formatMoney(total/100)}</Typography>
          </Stack>
        </>)}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={saving} onClick={onClose}>Cancel</Button>
      <Button variant="contained" startIcon={<AccountBalanceOutlined/>} disabled={saving||!total} onClick={()=>void save()}>
        {saving?'Recording...':'Record Deposit'}
      </Button>
    </DialogActions>
  </Dialog>;
}
