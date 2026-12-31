import { useState } from 'react';
import { Alert, Container, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import LootNewBuyEntryPage from './LootNewBuyEntryPage';
import OnTheSpotEntryPage from './OnTheSpotEntryPage';

export default function OnTheSpotPage() {
  const {profile} = useEmployeeAuth();
  const [tab,setTab] = useState<'tablet' | 'paid'>('tablet');
  const allowed = profile?.is_active && ['card_supervisor','manager','super_admin'].includes(profile.role);
  return <Container maxWidth="md" sx={{py:{xs:2.5,md:4}}}>
    <Stack spacing={2.5}>
      <Typography variant="h1">On the Spot</Typography>
      {!allowed ? <Alert severity="warning">Card Supervisor access is required for on-the-spot pricing.</Alert> : <>
        <Tabs value={tab} onChange={(_,value)=>setTab(value)} variant="scrollable" scrollButtons="auto" aria-label="On the Spot views">
          <Tab value="tablet" label="Tablet submissions" />
          <Tab value="paid" label="Record a paid buy" />
        </Tabs>
        {tab==='tablet' ? <LootNewBuyEntryPage tabletOnly /> : <OnTheSpotEntryPage embedded />}
      </>}
    </Stack>
  </Container>;
}
