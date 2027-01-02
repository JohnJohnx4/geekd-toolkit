import { useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { requestJson } from '../services/supabase/client';
import { fetchLootBuyLog } from '../services/supabase/buys';
import { fetchLootStaffProfiles } from '../services/supabase/employees';
import { BuyPhotoInput, LootBuyPhotos, saveTrackerPhotos, type PhotoSide } from '../components/LootBuyPhotos';
import type { PendingBuyPhoto } from '../utils/buyPhotos';
import { counterError } from '../services/supabase/counter';
import { intakeRequestId } from '../utils/intakeRequestId';
import { businessDate, showSummary, splitSale, type ShowRow } from '../utils/trackerReports';
import { formatMoney as money } from '../utils/buyFormatting';
import { Stats, StoreReport, StockReport } from './TrackerReports';

export type Module = 'Consignment' | 'EmployeeTrades' | 'CardShow' | 'SinglesInventory' | 'Analytics';
const titles = {
  Consignment: 'Consignment',
  EmployeeTrades: 'Employee Trades',
  CardShow: 'Card Show',
  SinglesInventory: 'Singles Inventory',
  Analytics: 'Analytics',
};
const tables = {
  Consignment: 'loot_consignments',
  EmployeeTrades: 'loot_employee_trades',
  CardShow: 'loot_card_show_transactions',
  SinglesInventory: 'loot_singles_adjustments',
};
type Card = {
  id: string;
  card_name: string;
  employee_name: string;
  date_consigned: string;
  approved_by: string;
  asking_price: number;
  tcg: string;
  card_description: string;
  status: string;
  employee_percent: number;
  sold_price: number;
  sold_date: string;
  payout_amount: number;
  store_amount: number;
  payout_status: string;
  payout_date: string;
  payout_method: string;
  check_number: string;
  notes: string;
};
type Trade = {
  id: string;
  transaction_date: string;
  employee_name: string;
  received_description: string;
  given_description: string;
  given_value: number;
  received_value: number;
  value_difference: number;
  approved_by: string;
  priced_by: string;
  notes: string;
};
export type Adjustment = {
  id: string;
  transaction_date: string;
  entry_type: string;
  amount: number;
  label: string;
  notes: string;
};
const grid = {
  display: 'grid',
  gap: 1.5,
  gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))' },
};
function Line({ children }: { children: ReactNode }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      alignItems={{ sm: 'center' }}
      gap={1.5}
      sx={{
        py: 1.5,
        borderBottom: 1,
        borderColor: 'divider',
        overflowWrap: 'anywhere',
        '& > :first-child': { flex: 1 },
      }}
    >
      {children}
    </Stack>
  );
}
async function all<T>(table: string) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 250) {
    const page = await requestJson<T[]>(
      table + '?select=*&order=created_at.desc,id.desc&limit=250&offset=' + offset,
    );
    rows.push(...page);
    if (page.length < 250) return rows;
  }
}
const empty = {
  cards: [] as Card[],
  trades: [] as Trade[],
  shows: [] as ShowRow[],
  stock: [] as Adjustment[],
  buys: [] as Awaited<ReturnType<typeof fetchLootBuyLog>>,
};
type Task = { kind: 'new' | 'pay' | 'sell' | 'return' | 'delete'; card?: Card };

export default function TrackerOperations({ section }: { section: Module }) {
  const { profile, authSession } = useEmployeeAuth();
  const manager = profile?.role === 'manager' || profile?.role === 'super_admin';
  const [data, setData] = useState(empty);
  const [staff, setStaff] = useState<string[]>([]);
  const [task, setTask] = useState<Task | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(0);
  const [limit, setLimit] = useState(50);
  const analytics = section === 'Analytics';
  const show = section === 'CardShow' || (analytics && tab === 1);
  const permitted = !analytics || manager;
  useEffect(() => {
    if (!permitted) return;
    let current = true;
    setError('');
    setLoading(true);
    async function load() {
      const next = { ...empty };
      if (section === 'Consignment') next.cards = await all<Card>(tables.Consignment);
      if (section === 'EmployeeTrades') next.trades = await all<Trade>(tables.EmployeeTrades);
      if (show) next.shows = await all<ShowRow>(tables.CardShow);
      if (section === 'SinglesInventory') next.stock = await all<Adjustment>(tables.SinglesInventory);
      if (section === 'SinglesInventory' || (analytics && !show)) next.buys = await fetchLootBuyLog();
      if (current) setData(next);
    }
    load()
      .catch((e) => {
        if (current) setError(counterError(e, 'Could not load the log.'));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [section, version, show, analytics, permitted]);
  useEffect(() => {
    void fetchLootStaffProfiles()
      .then((rows) => setStaff(rows.map((s) => s.display_name)))
      .catch(() => setStaff([]));
  }, []);
  if (!permitted) return <Alert severity="warning">Manager access required.</Alert>;
  const { cards, trades, shows, buys, stock } = data;
  const active = cards.filter((c) => c.status === 'consigned');
  const sold = cards.filter((c) => c.status === 'sold');
  const paid = sold.filter((c) => c.payout_status === 'paid');
  const report = showSummary(shows);
  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Stack gap={2}>
        <Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap" gap={1}>
          <Typography variant="h1" sx={{ mr: 'auto' }}>
            {titles[section]}
          </Typography>
          {!analytics && (manager || show || section === 'EmployeeTrades') && (
            <Button variant="contained" startIcon={<Add />} onClick={() => setTask({ kind: 'new' })}>
              {section === 'Consignment'
                ? 'Consign card'
                : section === 'EmployeeTrades'
                  ? 'Record trade'
                  : show
                    ? 'Log transaction'
                    : 'New adjustment'}
            </Button>
          )}
        </Stack>
        {analytics && (
          <Tabs value={tab} onChange={(_, value) => setTab(value)}>
            <Tab label="Store" />
            <Tab label="Card Show" />
          </Tabs>
        )}
        {error ? (
          <Alert severity="error" action={<Button onClick={() => setVersion((n) => n + 1)}>Retry</Button>}>
            {error}
          </Alert>
        ) : loading ? (
          <CircularProgress />
        ) : (
          <>
            {section === 'Consignment' && (
              <>
                <Stats
                  items={[
                    [active.length + ' active cards', money(active.reduce((n, c) => n + c.asking_price, 0))],
                    ['Sold', sold.length],
                    ['Paid out', money(paid.reduce((n, c) => n + c.payout_amount, 0))],
                    ['Store share', money(paid.reduce((n, c) => n + c.store_amount, 0))],
                  ]}
                />
                <Paper sx={{ px: 2 }}>
                  {!cards.length && <Typography py={2}>No cards on consignment.</Typography>}
                  {cards.slice(0, limit).map((c) => (
                    <Line key={c.id}>
                      <Box>
                        <Typography fontWeight={700}>
                          {c.card_name} · {c.tcg}
                        </Typography>
                        {c.employee_name} · {c.date_consigned}
                        <Typography variant="body2">
                          {c.card_description} {c.notes}
                        </Typography>
                        <Typography variant="caption">
                          Approved by {c.approved_by} · {c.employee_percent}% split
                        </Typography>
                        {c.payout_status === 'paid' && (
                          <Typography variant="body2">
                            Paid {money(c.payout_amount)} · {c.payout_date} · {c.payout_method}{' '}
                            {c.check_number}
                          </Typography>
                        )}
                        <LootBuyPhotos side="card" transactionId={c.id} />
                      </Box>
                      <Chip label={c.status === 'sold' ? 'Sold / ' + c.payout_status : c.status} />
                      <strong>{money(c.sold_price || c.asking_price)}</strong>
                      {manager && c.status === 'consigned' && (
                        <>
                          <Button variant="outlined" onClick={() => setTask({ kind: 'sell', card: c })}>
                            Mark sold
                          </Button>
                          <Button onClick={() => setTask({ kind: 'return', card: c })}>Return</Button>
                        </>
                      )}
                      {manager && c.status === 'sold' && c.payout_status === 'pending' && (
                        <Button variant="contained" onClick={() => setTask({ kind: 'pay', card: c })}>
                          Pay employee
                        </Button>
                      )}
                      {profile?.role === 'super_admin' && (
                        <Button color="error" onClick={() => setTask({ kind: 'delete', card: c })}>
                          Delete
                        </Button>
                      )}
                    </Line>
                  ))}
                </Paper>
              </>
            )}
            {section === 'EmployeeTrades' && (
              <Paper sx={{ p: 2 }}>
                <Typography variant="h2">Recent trades</Typography>
                {!trades.length && 'No trades recorded.'}
                {trades.slice(0, limit).map((t) => (
                  <Line key={t.id}>
                    <Box>
                      <strong>
                        {t.employee_name} · {t.transaction_date}
                      </strong>
                      <Typography variant="body2">
                        Priced by {t.priced_by} · Approved by {t.approved_by}
                      </Typography>
                      <Typography>{t.notes}</Typography>
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      Received {money(t.received_value)} · {t.received_description}
                      <LootBuyPhotos side="received" transactionId={t.id} />
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      Given {money(t.given_value)} · {t.given_description}
                      <LootBuyPhotos side="given" transactionId={t.id} />
                    </Box>
                    <strong>{money(t.value_difference)}</strong>
                  </Line>
                ))}
              </Paper>
            )}
            {show && (
              <>
                <Stats
                  items={[
                    ['Transactions', shows.length],
                    ['Payments in', money(report.reduce((n, r) => n + r.in, 0))],
                    ['Payments out', money(report.reduce((n, r) => n + r.out, 0))],
                    ['Appraised', money(report.reduce((n, r) => n + r.value, 0))],
                  ]}
                />
                <Paper sx={{ p: 2 }}>
                  <Typography variant="h2">By show</Typography>
                  {report.map((r) => (
                    <Line key={r.name}>
                      <strong>
                        {r.name} ({r.count})
                      </strong>
                      <span>In {money(r.in)}</span>
                      <span>Out {money(r.out)}</span>
                      <span>Value {money(r.value)}</span>
                    </Line>
                  ))}
                  {(['buy', 'sell', 'trade', 'partial_trade'] as const).map((type) => {
                    const group = shows.filter((r) => r.transaction_type === type);
                    return (
                      <Chip
                        sx={{ mt: 1, mr: 1 }}
                        key={type}
                        label={
                          type.replace('_', ' ') +
                          ' (' +
                          group.length +
                          ') · ' +
                          money(group.reduce((n, r) => n + r.appraised_value, 0))
                        }
                      />
                    );
                  })}
                </Paper>
                <Paper sx={{ px: 2 }}>
                  {shows.slice(0, limit).map((r) => (
                    <Line key={r.id}>
                      <Box>
                        <strong>{r.show_name}</strong> · {r.transaction_date} · {r.staff_label}
                        <Typography variant="body2">{r.notes}</Typography>
                        <LootBuyPhotos side="show" transactionId={r.id} />
                      </Box>
                      <Chip label={r.transaction_type.replace('_', ' ')} />
                      <span>
                        {r.payment_method || r.trade_cash_payment_method}{' '}
                        {r.trade_cash_direction?.replace('_', ' ')}{' '}
                        {money(r.trade_cash_amount || r.cash_offered || r.appraised_value)}
                      </span>
                      {!!r.change_given && <span>Change {money(r.change_given)}</span>}
                    </Line>
                  ))}
                </Paper>
              </>
            )}
            {Math.max(cards.length, trades.length, shows.length) > limit && (
              <Button onClick={() => setLimit((n) => n + 50)}>Load more</Button>
            )}
            {section === 'SinglesInventory' && <StockReport buys={buys} stock={stock} />}
            {analytics && !show && <StoreReport buys={buys} />}
          </>
        )}
        {task && !analytics && authSession && (
          <Entry
            task={task}
            section={section}
            data={data}
            staff={staff}
            user={authSession.user.id}
            onClose={(changed) => {
              setTask(null);
              if (changed) setVersion((n) => n + 1);
            }}
          />
        )}
      </Stack>
    </Container>
  );
}
const methods = ['Cash', 'Square', 'Venmo', 'PayPal', 'Zelle', 'Cash App'];
function Entry({
  task,
  section,
  data,
  user,
  staff,
  onClose,
}: {
  task: Task;
  section: Exclude<Module, 'Analytics'>;
  data: typeof empty;
  user: string;
  staff: string[];
  onClose: (changed: boolean) => void;
}) {
  const { kind, card } = task;
  const [id] = useState(intakeRequestId);
  const [draft, setDraft] = useState<Record<string, string>>({
    transaction_date: businessDate(),
    date_consigned: businessDate(),
    employee_percent: '70',
    transaction_type: 'buy',
    payment_method: 'Cash',
    trade_cash_payment_method: 'Cash',
    trade_cash_direction: 'geekd_paid',
    entry_type: 'purchase',
    method: 'cash',
    fee: '2.5',
    price: String(card?.asking_price || ''),
  });
  const [selected, setSelected] = useState(card ? [card.id] : []);
  const [photos, setPhotos] = useState<Partial<Record<PhotoSide, PendingBuyPhoto[]>>>({});
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(false);
  const [error, setError] = useState('');
  const busy = processing || saving;
  const field = (key: string, label: string, type = 'text', options?: string[], optional = false) => (
    <TextField
      fullWidth
      size="small"
      key={key}
      label={label}
      type={type === 'number' ? 'text' : type}
      value={draft[key] ?? ''}
      select={!!options}
      required={!optional}
      disabled={busy || created}
      onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput:
          type === 'number'
            ? { inputMode: 'decimal', pattern: '[0-9]+([.][0-9]{1,2})?' }
            : {
                list: ['employee_name', 'approved_by', 'priced_by'].includes(key)
                  ? 'employees'
                  : key === 'show_name'
                    ? 'shows'
                    : undefined,
              },
      }}
    >
      {options?.map((o) => (
        <MenuItem key={o} value={o}>
          {o.replaceAll('_', ' ')}
        </MenuItem>
      ))}
    </TextField>
  );
  const photo = (side: PhotoSide) => (
    <BuyPhotoInput
      photos={photos[side] || []}
      onChange={(p) => setPhotos({ ...photos, [side]: p })}
      disabled={busy}
      onBusyChange={setProcessing}
    />
  );
  const eligible =
    kind === 'pay'
      ? data.cards.filter(
          (c) =>
            c.employee_name === card?.employee_name && c.status === 'sold' && c.payout_status === 'pending',
        )
      : card
        ? [card]
        : [];
  const lines = eligible
    .filter((c) => selected.includes(c.id))
    .map((c) => {
      const percent = Number(draft[c.id] ?? c.employee_percent);
      const price = Number(kind === 'pay' ? c.sold_price : draft.price);
      return {
        id: c.id,
        percent,
        price,
        ...splitSale(price, percent, kind === 'pay' ? Number(draft.fee || 0) : 0),
      };
    });
  const diff = Number(draft.received_value || 0) - Number(draft.given_value || 0);
  const type = draft.transaction_type;
  const title = {
    new: titles[section],
    pay: 'Pay employee',
    sell: 'Mark sold',
    return: 'Return to employee',
    delete: 'Delete consignment',
  }[kind];
  async function save() {
    if (busy) return;
    setSaving(true);
    setError('');
    try {
      if (kind === 'delete') {
        const deleted = await requestJson<{ id: string }[]>(
          'loot_consignments?id=eq.' + card!.id + '&select=id',
          { method: 'DELETE', headers: { Prefer: 'return=representation' } },
        );
        if (!deleted.length) throw new Error('Card no longer available or access denied.');
      } else if (kind !== 'new') {
        await requestJson('rpc/process_consignment', {
          method: 'POST',
          body: JSON.stringify({
            p_action: kind,
            p_cards: lines.map(({ id, percent, price }) => ({ id, percent, price })),
            p_date: draft.transaction_date,
            p_method: draft.method,
            p_check: draft.check_number,
            p_fee: Number(draft.fee || 0),
          }),
        });
      } else {
        if (!created) {
          const keys =
            section === 'Consignment'
              ? [
                  'employee_name',
                  'date_consigned',
                  'approved_by',
                  'asking_price',
                  'tcg',
                  'card_name',
                  'card_description',
                  'employee_percent',
                ]
              : section === 'EmployeeTrades'
                ? [
                    'transaction_date',
                    'employee_name',
                    'approved_by',
                    'priced_by',
                    'received_value',
                    'given_value',
                    'received_description',
                    'given_description',
                  ]
                : section === 'CardShow'
                  ? [
                      'transaction_date',
                      'show_name',
                      'transaction_type',
                      'appraised_value',
                      'staff_label',
                      ...(type === 'buy'
                        ? ['cash_offered']
                        : type === 'sell'
                          ? ['payment_method', 'change_given']
                          : type === 'partial_trade'
                            ? ['trade_cash_direction', 'trade_cash_amount', 'trade_cash_payment_method']
                            : []),
                    ]
                  : ['transaction_date', 'label', 'entry_type', 'amount'];
          const payload = Object.fromEntries(
            keys.map((key) => [key, draft[key]?.trim() || (key === 'change_given' ? 0 : null)]),
          );
          await requestJson(tables[section], {
            method: 'POST',
            headers: { Prefer: 'resolution=ignore-duplicates' },
            body: JSON.stringify({ ...payload, id, notes: draft.notes }),
          });
          setCreated(true);
        }
        for (const [side, files] of Object.entries(photos))
          await saveTrackerPhotos(user, id, side as PhotoSide, files);
      }
      onClose(true);
    } catch (e) {
      setError(counterError(e, 'Unable to save.'));
      setSaving(false);
    }
  }
  return (
    <Dialog open maxWidth="sm" fullWidth onClose={() => !busy && onClose(created)}>
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogContent dividers>
          <Stack gap={2} pt={1}>
            {error && (
              <Alert severity="error">
                {created ? 'Record saved. Retry photo upload. ' : ''}
                {error}
              </Alert>
            )}
            <datalist id="employees">
              {staff.map((name, i) => (
                <option key={i} value={name} />
              ))}
            </datalist>
            <datalist id="shows">
              {[...new Set(data.shows.map((r) => r.show_name))].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            {card && (
              <strong>
                {card.employee_name} · {card.card_name}
              </strong>
            )}
            {kind === 'delete' ? (
              <Alert severity="warning">Permanently delete this record, including its payout details?</Alert>
            ) : section === 'Consignment' && kind === 'new' ? (
              field('date_consigned', 'Date consigned', 'date')
            ) : (
              field('transaction_date', 'Date', 'date')
            )}
            {kind === 'new' && (
              <>
                {section === 'Consignment' && (
                  <>
                    <Box sx={grid}>
                      {field('employee_name', 'Employee')}
                      {field('approved_by', 'Approved by')}
                      {field('tcg', 'Game')}
                      {field('card_name', 'Card name')}
                      {field('asking_price', 'Asking price ($)', 'number')}
                      {field('employee_percent', 'Employee %', 'number')}
                    </Box>
                    {field('card_description', 'Description', 'text', undefined, true)}
                    {photo('card')}
                  </>
                )}
                {section === 'EmployeeTrades' && (
                  <>
                    {field('employee_name', 'Employee')}
                    <Box sx={grid}>
                      {field('priced_by', 'Priced by')}
                      {field('approved_by', 'Approved by')}
                    </Box>
                    {(['received', 'given'] as const).map((side) => (
                      <Stack gap={1.5} key={side}>
                        <Typography variant="h2">
                          {side === 'given' ? 'Store gives' : 'Store receives'}
                        </Typography>
                        <Box sx={grid}>
                          {field(side + '_description', 'Items')}
                          {field(side + '_value', 'Value ($)', 'number')}
                        </Box>
                        {photo(side)}
                      </Stack>
                    ))}
                    <Alert severity={Math.abs(diff) > 5 ? 'warning' : 'info'}>
                      Difference: {money(diff)}.{' '}
                      {diff > 5
                        ? 'Remove cards from the received side.'
                        : diff < -5
                          ? 'Remove cards from the given side.'
                          : 'Within $5.'}
                    </Alert>
                  </>
                )}
                {section === 'CardShow' && (
                  <>
                    {field('show_name', 'Show name')}
                    <Box sx={grid}>
                      {field('transaction_type', 'Transaction', 'text', [
                        'buy',
                        'sell',
                        'trade',
                        'partial_trade',
                      ])}
                      {field(
                        'appraised_value',
                        type === 'sell' ? 'Sale amount ($)' : 'Appraised value ($)',
                        'number',
                      )}
                      {type === 'buy' && field('cash_offered', 'Cash offered ($)', 'number')}
                      {type === 'sell' && (
                        <>
                          {field('payment_method', 'Payment', 'text', methods)}
                          {field('change_given', 'Change given ($)', 'number', undefined, true)}
                        </>
                      )}
                      {type === 'partial_trade' && (
                        <>
                          {field('trade_cash_direction', 'Paid by', 'text', ['geekd_paid', 'customer_paid'])}
                          {field('trade_cash_amount', 'Difference ($)', 'number')}
                          {field('trade_cash_payment_method', 'Payment', 'text', methods)}
                        </>
                      )}
                      {field('staff_label', 'Employee initials')}
                    </Box>
                    {photo('show')}
                  </>
                )}
                {section === 'SinglesInventory' && (
                  <>
                    {field('entry_type', 'Transaction', 'text', ['purchase', 'sale'])}
                    {field(
                      'label',
                      draft.entry_type === 'sale' ? 'Square report reference' : 'Purchase adjustment',
                    )}
                    {field('amount', 'Value ($)', 'number')}
                  </>
                )}
                {field('notes', 'Notes', 'text', undefined, true)}
              </>
            )}
            {kind === 'sell' && field('price', 'Sold price ($)', 'number')}
            {kind === 'pay' && (
              <Box sx={grid}>
                {field('method', 'Payment', 'text', ['cash', 'check'])}
                {field('fee', 'Square fee %', 'number', undefined, true)}
                {draft.method === 'check' && field('check_number', 'Check number')}
              </Box>
            )}
            {(kind === 'sell' || kind === 'pay') && (
              <>
                {eligible.map((c) => (
                  <Stack gap={1} key={c.id}>
                    {kind === 'pay' && (
                      <label>
                        <input
                          type="checkbox"
                          checked={selected.includes(c.id)}
                          disabled={busy}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id),
                            )
                          }
                        />{' '}
                        {c.card_name} · {money(c.sold_price)}
                      </label>
                    )}
                    {selected.includes(c.id) && (
                      <TextField
                        size="small"
                        required
                        label="Employee %"
                        value={draft[c.id] ?? c.employee_percent}
                        disabled={busy}
                        slotProps={{ htmlInput: { inputMode: 'decimal', pattern: '[0-9]+([.][0-9]{1,2})?' } }}
                        onChange={(e) => setDraft({ ...draft, [c.id]: e.target.value })}
                      />
                    )}
                  </Stack>
                ))}
                <Alert severity="info">
                  Employee {money(lines.reduce((n, c) => n + c.employee, 0))} · Store{' '}
                  {money(lines.reduce((n, c) => n + c.store, 0))} · Fees{' '}
                  {money(lines.reduce((n, c) => n + c.fee, 0))}
                </Alert>
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => onClose(created)}>
            {created ? 'Close' : 'Cancel'}
          </Button>
          <Button
            variant="contained"
            type="submit"
            color={kind === 'delete' ? 'error' : 'primary'}
            disabled={busy || Math.abs(diff) > 5 || (kind === 'pay' && !lines.length)}
          >
            {saving ? 'Saving...' : created ? 'Retry photos' : kind === 'new' ? 'Save' : title}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
