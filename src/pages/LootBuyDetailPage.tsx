import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Alert, Button, CircularProgress, Container, Stack } from '@mui/material';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { fetchLootBuyAcceptedBy, fetchLootBuyLogRecord, type LootBuyLogRecord } from './reservationSupabase';
import { BuyEditDialog } from './LootBuyLogPage';

export default function LootBuyDetailPage() {
  const { buyId } = useParams({ strict: false });
  const { from } = useSearch({ strict: false });
  return buyId ? <BuyDetail key={buyId} buyId={buyId} from={from} /> : <Alert severity="error">No buy was selected.</Alert>;
}

function BuyDetail({ buyId, from }: { buyId: string; from?: string }) {
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
  const [row, setRow] = useState<LootBuyLogRecord | null>(null);
  const [intakeNames, setIntakeNames] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const buy = await fetchLootBuyLogRecord(buyId);
      const names = await fetchLootBuyAcceptedBy(buy.accepted_by_staff_ids);
      setRow(buy); setIntakeNames(names);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load this buy.'); }
    finally { setLoading(false); }
  }, [buyId]);
  useEffect(() => { void load(); }, [load]);
  const close = () => {
    if (from === 'dashboard') void navigate({ to: '/loot-tracker' });
    else if (from === 'cash-log') void navigate({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId } });
    else void navigate({ to: '/loot-tracker/BuyLog' });
  };
  if (loading || error || !row) return <Container sx={{ py: 3 }}><Stack spacing={2}>
    {loading ? <CircularProgress aria-label="Loading buy" /> : <><Alert severity="error">{error || 'Buy not found.'}</Alert><Button onClick={() => void load()}>Retry</Button><Button onClick={close}>Back</Button></>}
  </Stack></Container>;
  return <BuyEditDialog row={row} intakeStaffNames={intakeNames} actorLabel={profile?.display_name || profile?.contact || null}
    canReviewLegacyPhotos={Boolean(profile?.is_active && ['manager','super_admin'].includes(profile.role))} onClose={close} onSaved={load} />;
}
