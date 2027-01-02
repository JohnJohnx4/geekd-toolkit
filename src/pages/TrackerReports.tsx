import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { LootBuyLogRecord as Buy } from '../services/supabase/types';
import { formatMoney as money } from '../utils/buyFormatting';
import { cents, isPurchase, isSingles } from '../utils/trackerReports';
import type {Adjustment} from './TrackerOperations';
export function Stats({ items }: { items: [string, string | number][] }) {
  return (
    <Box sx={{ display:"grid",gap:1.5, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,165px),1fr))' }}>
      {items.map(([label, value]) => (
        <Paper key={label} sx={{ p: 2, overflowWrap: 'anywhere' }}>
          <Typography variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography variant="h2">{value}</Typography>
        </Paper>
      ))}
    </Box>
  );
}


function Range({
  from,
  to,
  start,
  end,
}: {
  from: string;
  to: string;
  start: (s: string) => void;
  end: (s: string) => void;
}) {
  return (
    <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
      <TextField
        type="date"
        label="From"
        size="small"
        value={from}
        slotProps={{ inputLabel: { shrink: true } }}
        onChange={(e) => start(e.target.value)}
      />
      <TextField
        type="date"
        label="Through"
        size="small"
        value={to}
        slotProps={{ inputLabel: { shrink: true } }}
        onChange={(e) => end(e.target.value)}
      />
      <Button
        onClick={() => {
          start('');
          end('');
        }}
      >
        Clear dates
      </Button>
    </Stack>
  );
}
function Breakdown({ title, rows, label }: { title: string; rows: Buy[]; label: (b: Buy) => string }) {
  const sums = new Map<string, number>();
  for (const row of rows) sums.set(label(row), (sums.get(label(row)) || 0) + cents(row.total_cash_offer));
  const max = Math.max(1, ...sums.values());
  return (
    <Paper sx={{ p: 2, maxHeight: 360, overflow: 'auto' }}>
      <Typography variant="h2">{title}</Typography>
      {[...sums]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, n]) => (
          <Box mt={1} key={key}>
            <Typography variant="body2">
              {key} · {money(n / 100)}
            </Typography>
            <LinearProgress variant="determinate" value={(n / max) * 100} />
          </Box>
        ))}
    </Paper>
  );
}

export function StoreReport({ buys }: { buys: Buy[] }) {
  const [from, start] = useState(''),
    [to, end] = useState(''),
    [type, setType] = useState(''),
    [limit, more] = useState(50);
  const rows = buys.filter(
    (b) =>
      isPurchase(b) &&
      (!from || b.transaction_date >= from) &&
      (!to || b.transaction_date <= to) &&
      (!type || b.buy_type === type),
  );
  const valid = rows.filter((b) => b.total_appraised_value > 0);
  return (
    <>
      <Range {...{ from, start, to, end }} />
      <TextField select size="small" label="Buy type" value={type} onChange={(e) => setType(e.target.value)}>
        <MenuItem value="">All types</MenuItem>
        {[...new Set(buys.map((b) => b.buy_type))].sort().map((t) => (
          <MenuItem value={t} key={t}>
            {t}
          </MenuItem>
        ))}
      </TextField>
      <Stats
        items={[
          ['Accepted buys', rows.length],
          ['Total paid', money(rows.reduce((n, r) => n + cents(r.total_cash_offer), 0) / 100)],
          ['Market value', money(rows.reduce((n, r) => n + cents(r.total_appraised_value), 0) / 100)],
          [
            'Avg payout',
            valid.length
              ? (
                  (valid.reduce((n, r) => n + r.total_cash_offer / r.total_appraised_value, 0) * 100) /
                  valid.length
                ).toFixed(1) + '%'
              : 'N/A',
          ],
        ]}
      />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { md: '1fr 1fr' } }}>
        <Breakdown title="Paid by month" rows={rows} label={(b) => b.transaction_date.slice(0, 7)} />
        <Breakdown title="Paid by type" rows={rows} label={(b) => b.buy_type} />
      </Box>
      <Paper sx={{ p: 2 }}>
        <Typography variant="h2">Accepted purchases</Typography>
        {rows.slice(0, limit).map((r) => (
          <Stack
            key={r.id}
            direction={{ xs: 'column', sm: 'row' }}
            py={1}
            gap={1}
            sx={{ borderBottom: 1, borderColor: 'divider' }}
          >
            <Box sx={{ flex: 1 }}>
              {r.transaction_date} · {r.customer_name} · {r.buy_type}
            </Box>
            <span>
              Market {money(r.total_appraised_value)} · Paid {money(r.total_cash_offer)}
            </span>
          </Stack>
        ))}
        {limit < rows.length && <Button onClick={() => more(limit + 50)}>Load more</Button>}
      </Paper>
    </>
  );
}
export function StockReport({ buys, stock }: { buys: Buy[]; stock: Adjustment[] }) {
  const [from, start] = useState(''),
    [to, end] = useState(''),
    [limit, more] = useState(50);
  const all = [
    ...stock,
    ...buys
      .filter(isSingles)
      .map((b) => ({
        transaction_date: b.transaction_date,
        id: b.id,
        entry_type: 'purchase',
        label: b.buy_type,
        notes: b.customer_name,
        amount: b.appraised_value,
      })),
  ].sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));
  const opening = all
    .filter((r) => r.transaction_date < from)
    .reduce((n, r) => n + cents(r.amount) * (r.entry_type === 'purchase' ? 1 : -1), 0);
  const rows = all.filter((r) => r.transaction_date >= from && (!to || r.transaction_date <= to));
  const sum = (type: string) =>
    rows.filter((r) => r.entry_type === type).reduce((n, r) => n + cents(r.amount), 0);
  const purchased = sum('purchase'),
    sold = sum('sale');
  const unknown = buys.filter(
    (b) =>
      isPurchase(b) &&
      b.appraised_value > 0 &&
      !isSingles(b) &&
      (!b.buy_items.length || b.buy_items.some((i) => i.format !== 'sealed')),
  ).length;
  return (
    <>
      <Range {...{ from, start, to, end }} />
      <Stats
        items={[
          ['Opening', money(opening / 100)],
          ['Purchases', money(purchased / 100)],
          ['Square sales', money(sold / 100)],
          ['Closing value', money((opening + purchased - sold) / 100)],
        ]}
      />
      {unknown > 0 && (
        <Alert severity="warning">
          {unknown} mixed or unclassified buys excluded across all dates. Historical stock and sales need
          reconciliation.
        </Alert>
      )}
      <Paper sx={{ p: 2 }}>
        <Typography variant="h2">Inventory movements</Typography>
        {rows.slice(0, limit).map((r) => (
          <Stack direction="row" key={r.id} gap={1} py={1} sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <Box flex={1}>
              {r.transaction_date} · {r.label}
              <Typography variant="body2">{r.notes}</Typography>
            </Box>
            <strong>{money(r.amount * (r.entry_type === 'purchase' ? 1 : -1))}</strong>
          </Stack>
        ))}
        {rows.length > limit && <Button onClick={() => more(limit + 50)}>Load more</Button>}
      </Paper>
    </>
  );
}
