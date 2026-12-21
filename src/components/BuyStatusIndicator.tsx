import { Box, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { buyLogSections, type BuyLogSectionId } from '../utils/buyStages';

const checkpoints: Array<{ id: BuyLogSectionId | 'accepted'; label: string }> = [
  { id: 'accepted', label: 'Buy Accepted' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'needs_payment', label: 'Needs Cash / Check' },
  { id: 'ready_for_pickup', label: 'Ready for Pickup' },
  { id: 'completed', label: 'Completed' },
];

export function BuyStatusIndicator({ stage, acceptedBy, actions }: { stage: BuyLogSectionId; acceptedBy?: string; actions?: ReactNode }) {
  const section = buyLogSections.find((item) => item.id === stage)!;
  const visibleStage = stage === 'needs_pricing' ? 'accepted' : stage;
  const title = visibleStage === 'accepted' ? 'Buy Accepted' : section.title;
  const index = checkpoints.findIndex((item) => item.id === visibleStage);
  const cancelled = stage === 'cancelled';
  const color = cancelled ? 'error.main' : 'primary.main';
  return <Box component="section" aria-label="Buy status" sx={{
    minWidth: 0, width: '100%', bgcolor: 'background.default',
    border: '1px solid', borderColor: 'divider', p: 1.5, borderRadius: 1,
  }}>
    <Stack direction="row" gap={1} alignItems="baseline" justifyContent="space-between" flexWrap="wrap">
        <Typography component="h2" variant="body1" sx={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700 }}>Buy Status: <Box component="span" sx={{ color }}>{title}</Box></Typography>
        <Typography variant="caption" color="text.secondary">{cancelled ? 'Workflow stopped' : `Stage ${index + 1} of ${checkpoints.length}`}</Typography>
        {actions}
    </Stack>
    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.25 }}>{section.description}</Typography>
    {!cancelled ? <>
      <Box role="progressbar" aria-label="Buy workflow stage" aria-valuemin={1} aria-valuemax={checkpoints.length} aria-valuenow={index + 1} aria-valuetext={`Stage ${index + 1} of ${checkpoints.length}: ${title}`} sx={{ display: 'grid', gridTemplateColumns: `repeat(${checkpoints.length}, minmax(0, 1fr))`, gap: 0.5 }}>
        {checkpoints.map((checkpoint, step) => <Box aria-hidden="true" key={checkpoint.id} sx={{ height: 7, borderRadius: '2px', bgcolor: step <= index ? 'secondary.main' : 'action.selected', opacity: step < index ? 0.5 : 1 }} />)}
      </Box>
      <Box component="ol" aria-label="Buy workflow" sx={{ display: 'grid', gridTemplateColumns: `repeat(${checkpoints.length}, minmax(0, 1fr))`, listStyle: 'none', p: 0, m: 0, mt: 1, gap: 0.5 }}>
        {checkpoints.map((checkpoint, step) => <Box component="li" key={checkpoint.id} aria-current={step === index ? 'step' : undefined} sx={{ fontSize: 11, textAlign: 'center', overflowWrap: 'anywhere', color: step === index ? color : 'text.secondary', fontWeight: step === index ? 700 : 400 }}>
          {checkpoint.label}
          {checkpoint.id === 'accepted' && <Box component="span" sx={{ display: 'block', fontSize: 11, mt: 0.5, color: 'text.primary', overflowWrap: 'anywhere' }}>Accepted by: {acceptedBy || 'Not recorded'}</Box>}
        </Box>)}
      </Box>
    </> : <><Typography variant="caption" color="text.secondary">Buy accepted by: {acceptedBy || 'Not recorded'}</Typography><Box aria-hidden="true" sx={{ mt: 1, height: 3, bgcolor: color, opacity: 0.6 }} /></>}
  </Box>;
}
