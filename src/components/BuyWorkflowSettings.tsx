import { useEffect, useState } from 'react';
import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import TextField from './NumericTextField';
import { defaultBuyWorkflowSettings, fetchBuyWorkflowSettings, saveBuyWorkflowSettings, type BuyWorkflowSettings as Settings } from '../services/supabase/buyWorkflow';

const toDraft = (values: Settings) => ({ warning_days: String(values.warning_days), severe_days: String(values.severe_days), follow_up_days: String(values.follow_up_days) });

export default function BuyWorkflowSettings() {
  const [draft, setDraft] = useState(() => toDraft(defaultBuyWorkflowSettings));
  const values: Settings = { warning_days: Number(draft.warning_days), severe_days: Number(draft.severe_days), follow_up_days: Number(draft.follow_up_days) };
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { let active = true; fetchBuyWorkflowSettings().then(data => { if (active) { setDraft(toDraft(data)); setLoaded(true); } }).catch(cause => { if (active) setError(cause.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  const valid = Object.values(values).every(value => Number.isInteger(value) && value >= 1 && value <= 365) && values.severe_days > values.warning_days;
  return <Stack component="section" spacing={2}>
    <Typography variant="h2">Buy queue timing</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
    {loading ? <CircularProgress size={24} /> : <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        {([['warning_days','Priority after (days)'],['severe_days','Severe priority after (days)'],['follow_up_days','Contact follow-up after (days)']] as const).map(([field,label]) => <TextField key={field} label={label} type="number" value={draft[field]} disabled={busy || !loaded} onChange={event => { setMessage(''); setDraft(previous => ({ ...previous, [field]: event.target.value })); }} slotProps={{ htmlInput: { min: 1, max: 365, step: 1 } }} fullWidth />)}
      </Stack>
      {!valid && <Alert severity="warning">Use whole days from 1 to 365. Severe priority must be later than priority.</Alert>}
      <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={!loaded || busy || !valid} onClick={async () => { setBusy(true); setError(''); setMessage(''); try { await saveBuyWorkflowSettings(values); setMessage('Buy queue timing saved for all employees.'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save queue timing.'); } finally { setBusy(false); } }}>{busy ? 'Saving...' : 'Save queue timing'}</Button>
    </>}
  </Stack>;
}
