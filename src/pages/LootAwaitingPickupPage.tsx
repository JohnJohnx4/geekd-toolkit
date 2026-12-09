import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, Container, Paper, Stack, Typography } from '@mui/material';
import { BuyWorkflowActions } from '../components/BuyWorkflowActions';
import { BuyIntakeSummary } from '../components/BuyIntakeSummary';
import { getBuyStage } from '../utils/buyStages';
import { fetchLootBuyLog, type LootBuyLogRecord } from './reservationSupabase';

export default function LootAwaitingPickupPage({ stage = 'ready_for_pickup' }: { stage?: 'needs_payment' | 'ready_for_pickup' }) {
  const [rows, setRows] = useState<LootBuyLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setRows(await fetchLootBuyLog()); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load buys.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const visible = rows.filter((row) => getBuyStage(row) === stage);
  return <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}><Container maxWidth="xl" sx={{ py: 3 }}><Stack spacing={2}>
    <Typography variant="h1">{stage === 'needs_payment' ? 'Needs Cash / Check' : 'Ready for Pickup'}</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {loading ? <CircularProgress aria-label="Loading buys" /> : !visible.length ? <Paper sx={{ p: 3 }}><Typography>All clear.</Typography></Paper> : visible.map((row) => <Paper key={row.id} sx={{ p: 2 }}><Stack spacing={2}>
      <Box>
        <Typography variant="h2">{row.customer_name}</Typography>
        <Typography color="text.secondary">{row.customer_phone?.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3') || 'No phone recorded'}</Typography>
        <Typography>{row.buy_type}</Typography>
        <BuyIntakeSummary buy={row} />
        <Typography>Market value: ${Number(row.total_appraised_value).toFixed(2)} · Offer: ${Number(row.total_cash_offer).toFixed(2)}</Typography>
        {row.notes && <Typography color="text.secondary">{row.notes}</Typography>}
      </Box>
      <BuyWorkflowActions buy={row} onChanged={load} />
    </Stack></Paper>)}
  </Stack></Container></Box>;
}
