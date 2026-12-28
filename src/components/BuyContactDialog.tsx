import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, Stack, Typography } from '@mui/material';
import { recordBuyContact, type BuyContactOutcome } from '../services/supabase/buyWorkflow';

export function BuyContactDialog({ buyId, customerName, onClose, onSaved }: { buyId: string; customerName: string; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const [outcome, setOutcome] = useState<BuyContactOutcome | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Dialog open fullWidth maxWidth="xs" onClose={() => { if (!busy) onClose(); }}>
    <DialogTitle>Contact {customerName}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 2 }}>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography>How did you contact the customer?</Typography>
      <RadioGroup value={outcome} onChange={event => setOutcome(event.target.value as BuyContactOutcome)} aria-label="Contact outcome">
        <FormControlLabel disabled={busy} value="in_person" control={<Radio />} label="Discussed the offer in person" />
        <FormControlLabel disabled={busy} value="answered" control={<Radio />} label="Customer answered" />
        <FormControlLabel disabled={busy} value="left_message" control={<Radio />} label="Left a message" />
        <FormControlLabel disabled={busy} value="no_answer" control={<Radio />} label="No answer; no message left" />
      </RadioGroup>
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy} onClick={onClose}>Back</Button><Button variant="contained" disabled={busy || !outcome} onClick={async () => {
      if (!outcome) return;
      setBusy(true); setError('');
      try { await recordBuyContact(buyId, outcome); await onSaved(); onClose(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save contact attempt.'); } finally { setBusy(false); }
    }}>{busy ? 'Saving...' : 'Confirm contact'}</Button></DialogActions>
  </Dialog>;
}
