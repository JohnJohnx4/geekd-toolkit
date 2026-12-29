import { useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { cashSources, recordCashCount, type CashSource, type CashTotals, type CountPhase } from '../services/supabase/cashLedger';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { intakeRequestId } from '../utils/intakeRequestId';
import { coinRollValues } from './CashMovementDialog';

const bills = [10000,5000,2000,1000,500,200,100];
const coins = [50,25,10,5,1];

export default function CashCountDialog({source,day,totals,onClose,onSaved}: {
  source: CashSource; day: string; totals: CashTotals; onClose: () => void; onSaved: () => void;
}) {
  const [phase,setPhase] = useState<CountPhase>('closing');
  const [values,setValues] = useState<Record<number,string>>({});
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const request = useRef<string | null>(null);
  const rollMode = source === 'coins';
  const entered = Object.entries(values).filter(([,raw])=>raw !== '');
  const valid = entered.length > 0 && entered.every(([,raw])=>/^\d{1,6}$/.test(raw));
  const count = entered.reduce((sum,[key,raw]) => {
    const cents = rollMode ? coinRollValues[Number(key) as keyof typeof coinRollValues]*100 : Number(key);
    return sum + (Number(raw) || 0)*cents;
  },0)/100;
  const expected = Number(phase === 'opening' ? totals.opening : totals.closing);
  const difference = Math.round((count-expected)*100)/100;

  async function save() {
    if (!valid || saving) return;
    request.current ??= intakeRequestId();
    setSaving(true);
    setError('');
    try {
      await recordCashCount(request.current,day,source,phase,Object.fromEntries(entered.map(([key,raw]) => [key,Number(raw)])));
      onSaved();
    } catch (cause) {
      setError(counterError(cause,'Unable to save the count. Please retry.'));
    } finally { setSaving(false); }
  }
  const fields = (title: string, denominations: number[]) => <Box component="section" aria-label={title}>
    <Typography variant="subtitle2" mb={1}>{title}</Typography>
    <Box sx={{ display:'grid', gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:'repeat(4,minmax(0,1fr))'},gap:1 }}>
      {denominations.map(key => <TextField key={key} size="small" label={rollMode ? key+'c rolls' : formatMoney(key/100)}
        value={values[key] ?? ''} placeholder="0" disabled={!!request.current} onChange={event=>{
          const raw = event.target.value;
          if (/^\d{0,6}$/.test(raw)) setValues(previous=>({...previous,[key]:raw}));
        }} slotProps={{htmlInput:{inputMode:'numeric',maxLength:6},inputLabel:{shrink:true}}} />)}
    </Box>
  </Box>;
  return <Dialog open onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth aria-labelledby="cash-count-title">
    <form onSubmit={event=>{event.preventDefault();void save();}}>
      <DialogTitle id="cash-count-title">Count {cashSources[source].toLowerCase()}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{pt:1}}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField select size="small" label="Count type" value={phase} disabled={!!request.current}
            onChange={event=>setPhase(event.target.value as CountPhase)}>
            <MenuItem value="opening">Opening count</MenuItem><MenuItem value="closing">Closing count</MenuItem>
          </TextField>
          {rollMode ? fields('Coin rolls',[1,5,10,25]) : <>{fields('Bills and dollar coins',bills)}{fields('Loose coins',coins)}</>}
          <Stack direction="row" useFlexGap flexWrap="wrap" gap={2} aria-live="polite">
            <Typography variant="body2">Counted: <strong>{formatMoney(count)}</strong></Typography>
            <Typography variant="body2">Expected: <strong>{formatMoney(expected)}</strong></Typography>
            <Typography variant="body2" color={difference ? 'warning.main' : 'text.primary'}>Difference: <strong>{formatMoney(difference)}</strong></Typography>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={!valid || saving}>{saving ? 'Saving...' : 'Save count'}</Button>
      </DialogActions>
    </form>
  </Dialog>;
}
