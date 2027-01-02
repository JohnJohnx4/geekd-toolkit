import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography,
} from '@mui/material';
import { fetchLootBuyLogRecord, type LootBuyLogRecord } from '../pages/reservationSupabase';
import { counterError } from '../services/supabase/counter';
import { formatMoney, formatPhone } from '../utils/buyFormatting';
import { buyLogSections, getBuyStage } from '../utils/buyStages';

export type LinkedBuySelection = {
  buyId: string;
  movement?: { amount: number; direction: 'in' | 'out' };
};

const businessDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

export function LinkedBuySummaryDialog({ selection, onClose }: { selection: LinkedBuySelection; onClose: () => void }) {
  const [buy, setBuy] = useState<LootBuyLogRecord | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    fetchLootBuyLogRecord(selection.buyId)
      .then(row => { if (active) setBuy(row); })
      .catch(cause => { if (active) setError(counterError(cause, 'Unable to load the linked buy.')); });
    return () => { active = false; };
  }, [selection.buyId, attempt]);

  const stage = buy ? getBuyStage(buy) : null;
  const amounts = buy ? [
    { label: 'Market value', amount: buy.total_appraised_value },
    { label: 'Total offer', amount: buy.total_cash_offer },
    ...(selection.movement ? [{
      label: selection.movement.direction === 'out' ? 'Cash out (this entry)' : 'Cash in (this entry)',
      amount: selection.movement.amount,
    }] : []),
  ] : [];
  const details = buy ? [
    ['Buy type', buy.buy_type || 'Not recorded'],
    ['Transaction date', buy.transaction_date ? businessDate.format(new Date(buy.transaction_date)) : 'Not recorded'],
    ...(buy.customer_phone ? [['Phone', formatPhone(buy.customer_phone)]] : []),
    ...(buy.number_of_items != null ? [['Items received', String(buy.number_of_items)]] : []),
    ...(buy.container ? [['Container', buy.container]] : []),
  ] : [];

  return <Dialog open fullWidth maxWidth="sm" onClose={onClose} aria-labelledby="linked-buy-summary-title">
    <DialogTitle id="linked-buy-summary-title">Linked buy details</DialogTitle>
    <DialogContent>
      {error ? <Alert severity="error" action={<Button color="inherit" onClick={() => setAttempt(n => n + 1)}>Retry</Button>}>{error}</Alert>
        : !buy ? <CircularProgress size={24} aria-label="Loading linked buy" />
        : <Stack spacing={2.5}>
          <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} justifyContent="space-between" alignItems="center">
            <Typography component="h3" variant="h6" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {buy.customer_name || 'Unknown customer'}
            </Typography>
            <Chip label={buyLogSections.find(section => section.id === stage)?.title}
              color={stage === 'completed' ? 'success' : stage === 'cancelled' ? 'error' : 'primary'} size="small" />
          </Stack>
          <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', sm: `repeat(${amounts.length},minmax(0,1fr))` }, gap: 1, m: 0 }}>
            {amounts.map(({ label, amount }, i) => <Box key={label} sx={{
              p: 1.25, borderRadius: 1, bgcolor: i === 1 ? 'primary.main' : 'background.default',
              color: i === 1 ? 'primary.contrastText' : 'text.primary', overflowWrap: 'anywhere',
              gridColumn: i === 2 ? { xs: '1 / -1', sm: 'auto' } : undefined,
            }}>
              <Typography component="dt" variant="body2">{label}</Typography>
              <Typography component="dd" sx={{ m: 0, fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {formatMoney(amount)}
              </Typography>
            </Box>)}
          </Box>
          <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 1.5, m: 0 }}>
            {details.map(([label, value]) => <Box key={label} sx={{ overflowWrap: 'anywhere', gridColumn: label === 'Buy type' ? '1 / -1' : undefined }}>
              <Typography component="dt" variant="caption" color="text.secondary">{label}</Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0 }}>{value}</Typography>
            </Box>)}
          </Box>
          {buy.notes && <Box>
            <Typography variant="caption" color="text.secondary">Buy notes</Typography>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{buy.notes}</Typography>
          </Box>}
        </Stack>}
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
  </Dialog>;
}
