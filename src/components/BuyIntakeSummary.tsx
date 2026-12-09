import { Box, Typography } from '@mui/material';
import type { LootBuyLogRecord } from '../pages/reservationSupabase';

export function BuyIntakeSummary({ buy }: { buy: Pick<LootBuyLogRecord, 'number_of_items' | 'container'> }) {
  return <Box sx={{ minWidth: 0, color: 'text.secondary', overflowWrap: 'anywhere' }}>
    <Typography sx={{ fontSize: 12 }}>Number of items: {buy.number_of_items ?? 'Not recorded'}</Typography>
    <Typography sx={{ fontSize: 12 }}>Container: {buy.container || 'Not recorded'}</Typography>
  </Box>;
}
