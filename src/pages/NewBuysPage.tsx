import { useState } from 'react';
import { Box, Container, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import LootNewBuyEntryPage from './LootNewBuyEntryPage';
import OnTheSpotEntryPage from './OnTheSpotEntryPage';

export default function NewBuysPage() {
  const {profile} = useEmployeeAuth();
  const [tab,setTab] = useState<'intake' | 'paid'>('intake');
  const [openedPaid,setOpenedPaid] = useState(false);
  const canRecordPaid = Boolean(profile?.is_active && ['card_supervisor','manager','super_admin'].includes(profile.role));
  const showPaid = canRecordPaid && tab==='paid';
  return <Container maxWidth="md" sx={{py:{xs:2.5,md:4}}}>
    <Stack spacing={2.5}>
      <Typography variant="h1">Buy Intake</Typography>
      {canRecordPaid && (
        <Tabs value={tab} onChange={(_,value:'intake' | 'paid')=>{
          setTab(value);
          if (value==='paid') setOpenedPaid(true);
        }} variant="scrollable" scrollButtons="auto" aria-label="Buy Intake views">
          <Tab id="new-buy-intake-tab" aria-controls="new-buy-intake-panel" value="intake" label="Buy intake" />
          <Tab id="new-buy-paid-tab" aria-controls="new-buy-paid-panel" value="paid" label="Record a paid buy" />
        </Tabs>
      )}
      <Box id="new-buy-intake-panel" role={canRecordPaid ? 'tabpanel' : undefined}
        aria-labelledby={canRecordPaid ? 'new-buy-intake-tab' : undefined} hidden={showPaid}>
        <LootNewBuyEntryPage embedded active={!showPaid} />
      </Box>
      {canRecordPaid && <Box id="new-buy-paid-panel" role="tabpanel" aria-labelledby="new-buy-paid-tab" hidden={!showPaid}>
        {openedPaid && <OnTheSpotEntryPage embedded />}
      </Box>}
    </Stack>
  </Container>;
}
