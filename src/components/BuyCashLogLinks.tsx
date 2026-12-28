import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { fetchLootSafeCashEntries } from '../services/supabase/payments';
import type { LootSafeCashEntryRecord } from '../services/supabase/types';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export function BuyCashLogLinks({ buyId, revision, disabled = false }: { buyId: string; revision?: unknown; disabled?: boolean }) {
  const navigate = useNavigate();
  const [result, setResult] = useState<{ buyId: string; entries: LootSafeCashEntryRecord[]; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    fetchLootSafeCashEntries(buyId).then((entries) => {
      if (active) setResult({ buyId, entries });
    }).catch(() => {
      if (active) setResult({ buyId, entries: [], error: 'Unable to load linked cash log entries.' });
    });
    return () => { active = false; };
  }, [buyId, revision, retry]);
  if (!result || result.buyId !== buyId) return <Typography variant="body2" color="text.secondary">Loading cash log entries...</Typography>;
  if (result.error) return <Alert severity="error" action={<Button color="inherit" onClick={() => setRetry((value) => value + 1)}>Retry</Button>}>{result.error}</Alert>;
  if (!result.entries.length) return null;
  return <Stack component="section" aria-label="Linked cash log entries" spacing={0.5}>
    <Typography variant="body2" fontWeight={700}>Cash Log Entries</Typography>
    {result.entries.map((entry) => {
      const date = new Date(entry.entry_at);
      return <Button key={entry.id} size="small" disabled={disabled} aria-label={`Open cash log entry ${entry.id}`}
        sx={{ justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none', overflowWrap: 'anywhere' }}
        onClick={() => void navigate({ to: '/loot-tracker/SafeCashLog/Buy/$buyId/Entry/$entryId', params: { buyId, entryId: entry.id } })}>
        {entry.direction === 'out' ? 'Cash out' : 'Cash returned'}: {money.format(Number(entry.amount))} - {Number.isNaN(date.getTime()) ? 'Date unavailable' : dateTime.format(date)}{entry.staff_label ? ` - ${entry.staff_label}` : ''}
      </Button>;
    })}
  </Stack>;
}
