import { useRef, useState } from 'react';
import { useMediaQuery, Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, TextField, Typography } from '@mui/material';
import Save from "@mui/icons-material/Save";
import Close from "@mui/icons-material/Close";
import { RegisterDenominationCounter } from "./RegisterDenominationCounter";
import { cashSources, type CashCount, recordCashCount, type CashSource, type CashTotals, type CountPhase } from '../services/supabase/cashLedger';
import { counterError } from '../services/supabase/counter';
import { REGISTER_COINS } from '../utils/registerCash';
import { formatMoney } from '../utils/buyFormatting';
import { intakeRequestId } from '../utils/intakeRequestId';
import { coinRollValues } from './CashMovementDialog';

const bills = [10000,5000,2000,1000,500,200,100];

export default function CashCountDialog({source,day,totals,onClose,onSaved,employee,saved}: {
  employee:string; saved:CashCount[]; source: CashSource; day: string; totals: CashTotals; onClose: () => void; onSaved: () => void;
}) {
  const [phase,setPhase] = useState<CountPhase>('closing');
  const [values,setValues] = useState<Record<number,string>>({});
  const [saving,setSaving] = useState(false);
  const [notes,setNotes] = useState('');
  const [error,setError] = useState('');
  const request = useRef<string | null>(null);
  const rollMode = source === 'coins';
  const entered = Object.entries(values).filter(([,raw])=>raw !== '');
  const valid = entered.length > 0 && entered.every(([,raw])=>/^\d{1,6}$/.test(raw));
  const count = entered.reduce((sum,[key,raw]) => {
    const cents = rollMode ? coinRollValues[Number(key) as keyof typeof coinRollValues]*100 : Number(key);
    return sum + (Number(raw) || 0)*cents;
  },0)/100;
  const expected = Number(source==='buy' && totals.expected!==undefined ? totals.expected??count : rollMode || phase==='closing' ? totals.closing : totals.opening);
  const difference = Math.round((count-expected)*100)/100;

  async function save() {
    if (!valid || saving) return;
    request.current ??= intakeRequestId();
    setSaving(true);
    setError('');
    try {
      await recordCashCount(request.current,day,source,phase,Object.fromEntries(entered.map(([key,raw]) => [key,Number(raw)])),notes);
      onSaved();
    } catch (cause) {
      setError(counterError(cause,'Unable to save the count. Please retry.'));
    } finally { setSaving(false); }
  }
  const wide=useMediaQuery('(min-width:900px)');
  const locked=saving || !!request.current;
  const title=source==='buy'?'Daily Safe Count':'Count '+cashSources[source].toLowerCase();
  const initials=employee.trim().split(/\s+/).map(word=>word[0]).join('').toUpperCase();
  const fields=(label:string,units:number[])=><Stack spacing={1} component="section" aria-label={label}>
    <Typography variant="subtitle2">{label}</Typography>
    {units.map(key=>{

      return <Paper key={key} variant="outlined" sx={{px:1.5,py:0.75}}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Box><Typography fontWeight={700}>{rollMode?key+'c rolls':formatMoney(key/100)}</Typography>
            <Typography variant="body2" color="text.secondary">{formatMoney(Number(values[key]||0)*(rollMode?coinRollValues[key as keyof typeof coinRollValues]:key/100))}</Typography></Box>
          <Button size="small" startIcon={<Close/>} disabled={locked||!values[key]} onClick={()=>setValues(prev=>({...prev,[key]:''}))}>Clear</Button>
        </Stack>
        {rollMode?<TextField size="small" fullWidth label={key+'c rolls'} placeholder="0" value={values[key]??''} disabled={locked}
          onChange={event=>{if(/^\d{0,6}$/.test(event.target.value))setValues(prev=>({...prev,[key]:event.target.value}));}}
          slotProps={{htmlInput:{inputMode:'numeric'},inputLabel:{shrink:true}}}/>:
          <RegisterDenominationCounter expanded denomination={key} count={values[key]==null||values[key]===''?undefined:Number(values[key])}
            disabled={locked} onSet={n=>setValues(prev=>({...prev,[key]:String(n)}))} onStep={delta=>setValues(prev=>({...prev,[key]:String(Math.max(0,Math.min(999999,Number(prev[key]||0)+delta)))}))}/>}
      </Paper>;
    })}
  </Stack>;
  const summary=<Paper sx={{bgcolor:'primary.main',color:'white',p:2}} aria-live="polite">
    <Typography variant="caption">Counted total</Typography>
    <Typography fontSize={26} fontWeight={700}>{formatMoney(count)}</Typography>
    <Stack direction="row" justifyContent="space-between" gap={1} mt={1}><span>Expected</span><strong>{formatMoney(expected)}</strong></Stack>
    <Stack direction="row" justifyContent="space-between" gap={1}><span>Discrepancy</span><strong>{formatMoney(difference)}</strong></Stack>
  </Paper>;
  const submit=<Button fullWidth startIcon={<Save/>} variant="contained" sx={{minHeight:46}} disabled={!valid||saving} onClick={()=>void save()}>
    {saving?'Saving...':error?'Retry':'Save Count'}</Button>;
  return <Dialog open maxWidth="md" fullWidth onClose={saving?undefined:onClose} aria-labelledby="cash-count-title"
    slotProps={{paper:{sx:{maxWidth:800,m:1,width:'calc(100% - 16px)',maxHeight:'calc(100dvh - 16px)'}}}}>
    <DialogTitle id="cash-count-title">{title}
      <IconButton aria-label="Close" disabled={saving} onClick={onClose} sx={{float:'right'}}><Close/></IconButton>
    </DialogTitle>
    <DialogContent sx={{px:{xs:1.5,sm:3}}}>
      <Stack direction="row" useFlexGap flexWrap="wrap" gap={1.5} mt={1} mb={2}>
        <TextField label="Business date" value={day} size="small" sx={{width:140}} slotProps={{input:{readOnly:true}}}/>
        <Stack direction="row" gap={0.5}>
          {(['opening','closing'] as const).map(p=><Button key={p} variant={phase===p?'contained':'outlined'}
            aria-pressed={phase===p} disabled={locked} onClick={()=>setPhase(p)}>{p==='opening'?'Opening':'Closing'}</Button>)}
        </Stack>
        <TextField size="small" label="Initials" value={initials} helperText={employee} sx={{width:145}} slotProps={{input:{readOnly:true}}}/>
      </Stack>
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'minmax(0,1fr) 240px'},gap:2,alignItems:'start'}}>
        <Stack spacing={2}>
          {rollMode?fields('Coin rolls',[25,10,5,1]):<>{fields('Bills',bills)}{source!=='buy' && fields('Loose coins',REGISTER_COINS)}</>}
          <TextField label="Notes" value={notes} disabled={locked} onChange={event=>setNotes(event.target.value)} slotProps={{htmlInput:{maxLength:500}}}/>
        </Stack>
        <Stack spacing={1.5} sx={{position:{md:'sticky'},top:0}}>
          <Box sx={{display:{xs:'none',md:'block'}}}>{wide&&summary}</Box>
          {valid && <Alert severity={difference?'warning':'success'}>{difference?'Safe is '+(difference<0?'short':'over')+' by '+formatMoney(Math.abs(difference)):'Balanced'}</Alert>}
          <Box sx={{display:{xs:'none',md:'block'}}}>{wide&&submit}</Box>
          {saved.filter(row=>row.cash_source===source).map(row=><Paper variant="outlined" key={row.phase} sx={{p:1.5}}>
            <Typography fontWeight={600} textTransform="capitalize">{row.phase} · {formatMoney(row.counted_amount)}</Typography>
            <Typography variant="caption">{row.staff_label} · {row.counted_amount===row.expected_amount?'Balanced':formatMoney(row.counted_amount-row.expected_amount)+' difference'}</Typography>
          </Paper>)}
        </Stack>
      </Box>
    </DialogContent>
    {error && <Alert severity="error">{error}</Alert>}
    <DialogActions sx={{display:{md:'none'},flexDirection:'column',alignItems:'stretch',gap:1,'& > :not(style) ~ :not(style)':{ml:0}}}>
      {!wide && <>{summary}{submit}</>}
    </DialogActions>
  </Dialog>;
}
