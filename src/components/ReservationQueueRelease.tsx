import { useId, useMemo, useState } from 'react';
import { Alert, Box, Chip, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from '@mui/material';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { ReleaseProductRecord, ReleaseRecord, ReservationProductRecord, ReservationProductStatus, ReservationRecord } from '../services/supabase/types';
import { groupReservationQueueProducts } from '../utils/reservationQueue';

const statuses: Record<ReservationProductStatus, string> = { pending: 'Pending', set_aside: 'Set aside', picked_up: 'Picked up', skipped: 'Skipped', canceled: 'Canceled', denied: 'Denied' };
type Props = {
  release: ReleaseRecord; products: ReleaseProductRecord[]; reservations: ReservationRecord[]; entries: ReservationProductRecord[];
  showCanceled: boolean; formatDate: (value: string | null) => string; formatTime: (value: string) => string;
  getUrgency: (date: string | null) => { label: string; color: 'error' | 'warning' | 'info'; priority: number } | null;
  onProductStatus: (reservationId: string, productId: string, status: ReservationProductStatus) => Promise<void>;
};

function EmployeeRow({ reservation, entry, rank, productName, formatTime, onProductStatus }: {
  reservation: ReservationRecord; entry: ReservationProductRecord; rank: number; productName: string;
} & Pick<Props, 'formatTime' | 'onProductStatus'>) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = entry.status;
  const save = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save status.'); }
    finally { setBusy(false); }
  };
  return <Box component="li" className="queue-employee-row" aria-label={`${reservation.employee_name}, ${productName}`}>
    <Typography className="queue-position">{rank}</Typography>
    <Box component="details" className="queue-employee-details">
      <Box component="summary">
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 650, overflowWrap: 'anywhere' }}>{reservation.employee_name}{(entry.quantity ?? 1) > 1 ? ` x${entry.quantity}` : ''}</Typography>
          <Typography component="time" dateTime={entry.created_at || reservation.created_at} sx={{ fontSize: 12, color: 'text.secondary', display: 'block' }}>
            {formatTime(entry.created_at || reservation.created_at)}
          </Typography>
        </Box>
        <ChevronRightIcon fontSize="small" sx={{ flexShrink: 0 }} />
      </Box>
      <Stack spacing={1} sx={{ pt: 1, pb: 0.5 }}>
        {reservation.employee_contact && <Typography component="a" href={`mailto:${reservation.employee_contact}`} sx={{ fontSize: 12, overflowWrap: 'anywhere' }}>{reservation.employee_contact}</Typography>}
        {reservation.notes && <Typography sx={{ fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reservation.notes}</Typography>}
      </Stack>
    </Box>
    <FormControl size="small" sx={{ minWidth: 0 }}>
      <InputLabel id={`${id}-product`}>Status</InputLabel>
      <Box component="span" id={`${id}-context`} sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap' }}>for {reservation.employee_name} - {productName}</Box>
      <Select labelId={`${id}-product ${id}-context`} label="Status" value={status} disabled={busy}
        inputProps={{ 'aria-label': `Status for ${reservation.employee_name} - ${productName}` }}
        onChange={event => void save(() => onProductStatus(reservation.id, entry.product_id, event.target.value as ReservationProductStatus))}>
        {Object.entries(statuses).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </Select>
    </FormControl>
    {error && <Alert severity="error" sx={{ gridColumn: '1 / -1' }}>{error}</Alert>}
  </Box>;
}

export function ReservationQueueRelease(props: Props) {
  const { release, products, reservations, entries, showCanceled, formatDate, formatTime, getUrgency, onProductStatus } = props;
  const groups = useMemo(() => groupReservationQueueProducts(products, reservations, entries, showCanceled), [products, reservations, entries, showCanceled]);
  const quantity = groups.reduce((sum, group) => sum + group.quantity, 0);
  if (!groups.length) return <Box className="queue-release-empty" component="section" aria-label={release.title}>
    <Typography sx={{ fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{release.title}</Typography>
    <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{formatDate(release.release_date)} · 0 requests</Typography>
  </Box>;
  return <Box component="section" className="queue-release" aria-label={release.title}>
    <Stack direction="row" justifyContent="space-between" alignItems="start" spacing={1} sx={{ py: 1.5 }}>
      <Box sx={{ minWidth: 0 }}><Typography component="h3" sx={{ fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>{release.title}</Typography>
        <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{formatDate(release.release_date)}{release.is_active ? '' : ' · Archived'}</Typography></Box>
      <Typography sx={{ fontSize: 12, color: 'text.secondary', flexShrink: 0 }}>{quantity} requested</Typography>
    </Stack>
    {groups.map(({ product, employees, quantity }) => {
      const urgency = getUrgency(product.release_date || release.release_date);
      return <Box component="section" className="queue-product" key={product.id} aria-label={product.name}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 0.75, p: 1.25, bgcolor: 'action.hover' }}>
          <Box sx={{ minWidth: 0 }}><Typography component="h4" sx={{ fontSize: 14, fontWeight: 700, overflowWrap: 'anywhere' }}>{product.name}</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{formatDate(product.release_date || release.release_date)} · {quantity} requested</Typography></Box>
          {urgency && <Chip label={urgency.label} color={urgency.color} variant="outlined" size="small" />}
        </Stack>
        <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {employees.map(({ entry, reservation }, index) => <EmployeeRow key={reservation.id} entry={entry} reservation={reservation}
            rank={index + 1} productName={product.name} formatTime={formatTime} onProductStatus={onProductStatus} />)}
        </Box>
      </Box>;
    })}
  </Box>;
}
