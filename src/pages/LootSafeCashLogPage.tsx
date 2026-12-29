import { useEffect, useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import {
  Alert, Box, Button, Chip, CircularProgress, Container, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { CashMovementDialog, coinRollValues } from '../components/CashMovementDialog';
import CashCountDialog from '../components/CashCountDialog';
import { cashSources, fetchCashCounts, fetchCashDay, type CashCount, type CashDay, type CashLogEntry, type CashSource, type CashTotals } from '../services/supabase/cashLedger';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { fetchLootSafeCashEntries, type LootSafeCashEntryRecord } from './reservationSupabase';

const sourceKeys = Object.keys(cashSources) as CashSource[];
const emptyTotals: CashTotals = { opening: 0, closing: 0, deposits: 0, withdrawals: 0 };
const storeTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const showTime = (value: string) => storeTime.format(new Date(value));

function SavedCount({count}: {count?: CashCount}) {
  if (!count) return <Typography variant="body2" color="text.secondary">Not counted</Typography>;
  const difference = Math.round((Number(count.counted_amount)-Number(count.expected_amount))*100)/100;
  return <>
    <Typography variant="body2">{formatMoney(count.counted_amount)} <Typography component="span" variant="caption"
      color={difference ? 'warning.main' : 'text.secondary'}>{difference ? formatMoney(difference)+' difference' : 'Matches'}</Typography></Typography>
    <Typography variant="caption" color="text.secondary">{count.staff_label} / {showTime(count.counted_at)}</Typography>
  </>;
}

function CashEntries({ entries, empty }: { entries: CashLogEntry[]; empty: string }) {
  const navigate = useNavigate();
  if (!entries.length) return <Typography color="text.secondary">{empty}</Typography>;
  return <TableContainer component={Paper} variant="outlined">
    <Table size="small" aria-label="Cash movements" sx={{ minWidth: 720 }}>
      <TableHead><TableRow>
        {['Date / time (ET)', 'Source', 'Movement', 'Employee', 'Cash in', 'Cash out'].map((column, index) =>
          <TableCell key={column} align={index >= 4 ? 'right' : 'left'}>{column}</TableCell>)}
      </TableRow></TableHead>
      <TableBody>{entries.map(entry => {
        const source = entry.cash_source ?? 'buy';
        return <TableRow key={entry.id+':'+entry.direction}>
          <TableCell sx={{ whiteSpace: 'nowrap' }}>{showTime(entry.entry_at)}</TableCell>
          <TableCell>{cashSources[source]}</TableCell>
          <TableCell sx={{ minWidth: 150, overflowWrap: 'anywhere' }}>
            <Typography variant="body2" fontWeight={600}>{entry.reason}</Typography>
            {entry.direction==='internal' && <Typography variant="body2">{formatMoney(entry.amount)} moved from tills to safe</Typography>}
            {entry.coin_rolls && <Typography variant="body2">{entry.coin_rolls} rolls ({entry.coin_denomination}c coins)</Typography>}
            {entry.notes && <Typography variant="body2" color="text.secondary">{entry.notes}</Typography>}
            {entry.buy_transaction_id && <Button size="small" aria-label={'Open buy '+entry.buy_transaction_id} onClick={() =>
              void navigate({ to: '/loot-tracker/BuyLog/Entry/$buyId', params: { buyId: entry.buy_transaction_id! }, search: { from: 'cash-log' } })
            }>Open Buy</Button>}
          </TableCell>
          <TableCell>{entry.staff_label || 'Not recorded'}</TableCell>
          <TableCell align="right">{entry.direction === 'in' ? formatMoney(entry.amount) : '-'}</TableCell>
          <TableCell align="right">{entry.direction === 'out' ? formatMoney(entry.amount) : '-'}</TableCell>
        </TableRow>;
      })}</TableBody>
    </Table>
  </TableContainer>;
}

export function LinkedBuyCashLogPage() {
  const { buyId, entryId } = useParams({ strict: false });
  return <LootSafeCashLogPage buyId={buyId} entryId={entryId} />;
}

function LinkedCashEntries({ buyId, entryId }: { buyId: string; entryId?: string }) {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<LootSafeCashEntryRecord[] | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setEntries(null);
    setError('');
    (entryId ? fetchLootSafeCashEntries(buyId, entryId) : fetchLootSafeCashEntries(buyId))
      .then(rows => { if (active) setEntries(rows); })
      .catch(cause => { if (active) setError(counterError(cause, 'Unable to load buy cash entries.')); });
    return () => { active = false; };
  }, [buyId, entryId, version]);
  return <Stack spacing={2}>
    <Typography variant="h1">Buy cash log</Typography>
    <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
      {entryId && <Button variant="outlined" onClick={() => void navigate({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId } })}>All Cash Entries for This Buy</Button>}
      <Button variant="outlined" onClick={() => void navigate({ to: '/loot-tracker/SafeCashLog' })}>Cash log</Button>
      <Button variant="contained" onClick={() => void navigate({ to: '/loot-tracker/BuyLog/Entry/$buyId', params: { buyId }, search: { from: 'cash-log' } })}>Open Buy</Button>
    </Stack>
    {error ? <Alert severity="error" action={<Button onClick={() => setVersion(n => n + 1)}>Retry</Button>}>{error}</Alert>
      : entries ? <CashEntries entries={entries} empty={entryId ? 'This cash entry was not found for this buy.' : 'No cash entries linked to this buy yet.'} />
      : <CircularProgress size={24} aria-label="Loading buy cash entries" />}
  </Stack>;
}

function DailyCashLedger() {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [report, setReport] = useState<CashDay | null>(null);
  const [counts,setCounts] = useState<CashCount[]>([]);
  const [countsError,setCountsError] = useState('');
  const [countSource,setCountSource] = useState<CashSource | null>(null);
  const [source, setSource] = useState<Exclude<CashSource,'coins'>>('register');
  const [filter, setFilter] = useState<CashSource | 'all'>('all');
  const [movement, setMovement] = useState<{ source: CashSource; mode: 'deposit' | 'withdraw' | 'transfer' } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setCountsError('');
    void fetchCashDay(selectedDay).then(async next => {
      if (!active) return;
      setReport(next);
      try {
        const saved = await fetchCashCounts(next.day);
        if (active) setCounts(saved);
      } catch (cause) {
        if (active) { setCounts([]); setCountsError(counterError(cause,'Unable to load physical cash counts.')); }
      }
    })
      .catch(cause => { if (active) setError(counterError(cause, 'Unable to load the cash log.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedDay, version]);
  const refresh = () => setVersion(n => n + 1);
  const changeDay = (next: string | null) => { setSelectedDay(next); setReport(null); setCounts([]); };
  const totals = (key: CashSource) => report?.totals[key] ?? emptyTotals;
  const total = (field: 'opening' | 'closing') => sourceKeys.reduce((sum, key) => sum + Math.round(Number(totals(key)[field])*100),0)/100;
  const isCurrent = report?.day === report?.current_day;
  return <Stack spacing={3}>
    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} gap={2}>
      <Typography variant="h1">Safe Cash Log</Typography>
      <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" gap={1}>
        <TextField size="small" label="Business date" type="date" value={selectedDay ?? report?.current_day ?? ''}
          disabled={loading} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: report?.current_day } }}
          onChange={event => changeDay(event.target.value || null)} />
        <Button onClick={() => selectedDay ? changeDay(null) : refresh()} disabled={loading}>Current day</Button>
        <Button onClick={refresh} disabled={loading}>Refresh</Button>
      </Stack>
    </Stack>
    {error && <Alert severity="error">{error}</Alert>}
    {loading && <CircularProgress size={24} aria-label="Loading cash log" />}
    {report && <>
      <Box component="section" aria-label="Daily cash balances">
        <Stack direction="row" useFlexGap flexWrap="wrap" justifyContent="space-between" alignItems="center" gap={1} mb={1}>
          <Typography variant="h2">Daily balances</Typography>
          <Typography variant="body2" color="text.secondary">{showTime(report.opens_at)} - {showTime(report.closes_at)} ET</Typography>
        </Stack>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Daily cash balances" sx={{ minWidth: 525 }}>
            <TableHead><TableRow>{['Source','Starting','In','Out',isCurrent ? 'Current' : 'Ending'].map((label, i) =>
              <TableCell key={label} align={i ? 'right' : 'left'}>{label}</TableCell>)}</TableRow></TableHead>
            <TableBody>
              {sourceKeys.map(key => <TableRow key={key}>
                <TableCell component="th" scope="row">{cashSources[key]}</TableCell>
                {(['opening','deposits','withdrawals','closing'] as const).map(field =>
                  <TableCell key={field} align="right">{formatMoney(totals(key)[field])}</TableCell>)}
              </TableRow>)}
              <TableRow sx={{ '& > *': { fontWeight: 700 } }}>
                <TableCell component="th" scope="row">All cash</TableCell>
                <TableCell align="right">{formatMoney(total('opening'))}</TableCell>
                <TableCell colSpan={2} />
                <TableCell align="right">{formatMoney(total('closing'))}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        <Typography variant="caption" color="text.secondary">Expected balances from recorded movements. Transfers do not change all-cash totals.</Typography>
        {sourceKeys.some(key => Number(totals(key).closing) < 0) && <Alert severity="warning" sx={{ mt: 1 }}>A source has a negative balance. Verify its opening cash and recorded movements.</Alert>}
      </Box>
      <Stack component="section" aria-label="Physical cash counts" spacing={1}>
        <Typography variant="h2">Physical cash counts</Typography>
        {countsError && <Alert severity="error">{countsError}</Alert>}
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Physical cash counts" sx={{minWidth:500}}>
            <TableHead><TableRow>
              <TableCell>Source</TableCell><TableCell>Opening count</TableCell><TableCell>Closing count</TableCell>
              {isCurrent && <TableCell align="right">Action</TableCell>}
            </TableRow></TableHead>
            <TableBody>{sourceKeys.map(key=><TableRow key={key}>
              <TableCell component="th" scope="row">{cashSources[key]}</TableCell>
              <TableCell><SavedCount count={counts.find(count=>count.cash_source===key && count.phase==='opening')} /></TableCell>
              <TableCell><SavedCount count={counts.find(count=>count.cash_source===key && count.phase==='closing')} /></TableCell>
              {isCurrent && <TableCell align="right"><Button variant="outlined" size="small" disabled={loading}
                aria-label={'Count '+cashSources[key].toLowerCase()} onClick={()=>setCountSource(key)}>Count</Button></TableCell>}
            </TableRow>)}</TableBody>
          </Table>
        </TableContainer>
      </Stack>
      {isCurrent && <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center">
        <TextField select label="Cash source" size="small" value={source} sx={{ minWidth: 160 }}
          onChange={event => setSource(event.target.value as typeof source)}>
          {sourceKeys.filter(key => key !== 'coins').map(key => <MenuItem key={key} value={key}>{cashSources[key]}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={loading} onClick={() => setMovement({source,mode:'deposit'})}>Deposit cash</Button>
        <Button variant="outlined" disabled={loading} onClick={() => setMovement({source,mode:'withdraw'})}>Withdraw cash</Button>
        <Button variant="outlined" disabled={loading} onClick={() => setMovement({source,mode:'transfer'})}>Transfer cash</Button>
      </Stack>}
      <Stack component="section" aria-label="Coin rolls" spacing={1.5}>
        <Typography variant="h2">Coin rolls</Typography>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
          {Object.entries(coinRollValues).map(([coin]) => <Chip variant="outlined" key={coin} label={coin+'c: '+(report.rolls[coin] ?? 0)+' rolls'} />)}
        </Stack>
        {isCurrent && <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
          <Button variant="outlined" disabled={loading} onClick={() => setMovement({source:'coins',mode:'deposit'})}>Add coin rolls</Button>
          <Button variant="outlined" disabled={loading || !Object.values(report.rolls).some(count => Number(count) > 0)}
            onClick={() => setMovement({source:'coins',mode:'withdraw'})}>Send rolls to register</Button>
        </Stack>}
      </Stack>
      <Stack spacing={1.5}>
        <Stack direction="row" useFlexGap flexWrap="wrap" justifyContent="space-between" alignItems="center" gap={1}>
          <Typography variant="h2">Movements</Typography>
          <TextField select label="Filter movements" size="small" value={filter} sx={{ minWidth: 170 }}
            onChange={event => setFilter(event.target.value as typeof filter)}>
            <MenuItem value="all">All sources</MenuItem>
            {sourceKeys.map(key => <MenuItem key={key} value={key}>{cashSources[key]}</MenuItem>)}
          </TextField>
        </Stack>
        {report.has_more && <Alert severity="info">Showing the latest 200 movements. Daily balances include all entries.</Alert>}
        <CashEntries entries={report.entries.filter(entry => filter === 'all' || entry.cash_source === filter)} empty="No cash movements for this selection." />
      </Stack>
    </>}
    {movement && <CashMovementDialog {...movement} inventory={report?.rolls ?? {}}
      onClose={() => setMovement(null)} onSaved={() => { setMovement(null); refresh(); }} />}
    {countSource && report && <CashCountDialog source={countSource} day={report.day} totals={totals(countSource)}
      onClose={()=>setCountSource(null)} onSaved={()=>{setCountSource(null);refresh();}} />}
  </Stack>;
}

export default function LootSafeCashLogPage({ buyId, entryId }: { buyId?: string; entryId?: string }) {
  return <Container maxWidth="xl" sx={{ py: { xs: 2.5, md: 4 } }}>
    {buyId ? <LinkedCashEntries buyId={buyId} entryId={entryId} /> : <DailyCashLedger />}
  </Container>;
}
