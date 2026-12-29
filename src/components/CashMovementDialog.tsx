import { useRef, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { cashSources, recordCashMovement, type CashLocation, type CashSource } from '../services/supabase/cashLedger';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { intakeRequestId } from '../utils/intakeRequestId';

export const coinRollValues = { 1: 0.5, 5: 2, 10: 5, 25: 10 } as const;
type Denomination = keyof typeof coinRollValues;
type Mode = 'deposit' | 'withdraw' | 'transfer';

const sources = ['register', 'buy', 'show'] as const;
const showReasons = {
  deposit: ['Bank withdrawal to show till', 'Show cash sales', 'Opening balance', 'Count correction'],
  withdraw: ['Deposit show cash at bank', 'Show expense', 'Count correction'],
} as const;

export function CashMovementDialog({ source, mode, inventory, onClose, onSaved }: {
  source: CashSource; mode: Mode; inventory: Record<string, number>; onClose: () => void; onSaved: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [destination, setDestination] = useState<CashSource>(source === 'register' ? 'buy' : 'register');
  const [denomination, setDenomination] = useState<Denomination>(25);
  const [rolls, setRolls] = useState('');
  const [funding, setFunding] = useState<'external' | 'register'>('external');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = useRef<string | null>(null);
  const coinMode = source === 'coins';
  const available = Number(inventory[denomination] ?? 0);
  const rollCount = Number(rolls);
  const title = coinMode ? mode === 'withdraw' ? 'Send rolls to register' : 'Add coin rolls'
    : mode === 'transfer' ? 'Transfer cash' : mode === 'deposit' ? 'Deposit cash' : 'Withdraw cash';
  const reasons = mode === 'transfer' ? ['Cash transfer'] : coinMode
    ? mode === 'withdraw' ? ['Coin rolls to register'] : funding === 'register' ? ['Coin rolls from register'] : ['Opening balance', 'Coin rolls from bank']
    : source === 'show' ? showReasons[mode]
    : mode === 'deposit' ? ['Cash deposit', 'Opening balance', 'Bank withdrawal', 'Count correction']
    : ['Cash withdrawal', 'Bank deposit', 'Count correction'];
  const [reason, setReason] = useState('');
  const selectedReason = reasons.find(option => option === reason) ?? reasons[0];
  const valid = coinMode ? /^\d+$/.test(rolls) && rollCount >= 1 && rollCount <= (mode === 'withdraw' ? Math.min(10000, available) : 10000)
    : /^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(amount) && Number(amount) > 0;

  async function save() {
    if (!valid || saving) return;
    requestId.current ??= intakeRequestId();
    setSaving(true);
    setError('');
    let from: CashLocation = mode === 'deposit' ? 'external' : source;
    let to: CashLocation = mode === 'withdraw' ? 'external' : mode === 'transfer' ? destination : source;
    if (coinMode && mode === 'deposit') from = funding;
    if (coinMode && mode === 'withdraw') to = 'register';
    try {
      await recordCashMovement({
        id: requestId.current, from, to, amount: coinMode ? null : Number(amount), reason: selectedReason,
        notes, ...(coinMode ? { denomination, rolls: rollCount } : {}),
      });
      onSaved();
    } catch (cause) {
      setError(counterError(cause, 'Unable to record this movement. Retry before starting a new entry.'));
    } finally { setSaving(false); }
  }

  const locked = saving || Boolean(requestId.current);
  return <Dialog open onClose={saving ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="cash-movement-title">
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <DialogTitle id="cash-movement-title">{title}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Typography color="text.secondary">{cashSources[source]}</Typography>
        {mode === 'transfer' && <TextField select label="Move to" value={destination} disabled={locked}
          onChange={event => setDestination(event.target.value as CashSource)}>
          {sources.filter(key => key !== source).map(key => <MenuItem key={key} value={key}>{cashSources[key]}</MenuItem>)}
        </TextField>}
        {coinMode ? <>
          {mode === 'deposit' && <TextField select label="Rolls came from" value={funding} disabled={locked}
            onChange={event => setFunding(event.target.value as typeof funding)}>
            <MenuItem value="external">Bank or opening count</MenuItem>
            <MenuItem value="register">Register cash</MenuItem>
          </TextField>}
          <TextField select label="Denomination" value={denomination} disabled={locked}
            onChange={event => setDenomination(Number(event.target.value) as Denomination)}>
            {Object.entries(coinRollValues).map(([coin, value]) => <MenuItem key={coin} value={coin}>{coin}c coins ({formatMoney(value)} per roll)</MenuItem>)}
          </TextField>
          <TextField label="Roll count" type="number" value={rolls} disabled={locked} onChange={event => setRolls(event.target.value)}
            slotProps={{ htmlInput: { min: 1, step: 1, max: mode === 'withdraw' ? Math.min(10000,available) : 10000, inputMode: 'numeric' } }}
            helperText={mode === 'withdraw' ? available + ' rolls available' : undefined} />
          <Typography variant="body2">Value: {formatMoney((rollCount || 0) * coinRollValues[denomination])}</Typography>
        </> : <TextField label="Amount" type="number" value={amount} disabled={locked} onChange={event => setAmount(event.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0.01, step: 0.01, inputMode: 'decimal' } }} />}
        <TextField select label="Reason" value={selectedReason} disabled={locked} onChange={event => setReason(event.target.value)}>
          {reasons.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
        </TextField>
        <TextField label={source === 'show' ? 'Show or till notes' : 'Notes'} value={notes} disabled={locked}
          onChange={event => setNotes(event.target.value)} multiline minRows={2} slotProps={{ htmlInput: { maxLength: 500 } }} />
      </Stack></DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={!valid || saving}>{saving ? 'Saving...' : error ? 'Retry' : 'Record movement'}</Button>
      </DialogActions>
    </form>
  </Dialog>;
}
