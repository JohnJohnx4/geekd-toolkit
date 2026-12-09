import { useEffect, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { fetchBuyParticipants, type BuyParticipant } from '../pages/reservationSupabase';

export function BuyParticipants({ buyId, revision }: { buyId: string; revision?: unknown }) {
  const [result, setResult] = useState<{ buyId: string; people: BuyParticipant[]; error: boolean } | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    fetchBuyParticipants(buyId).then((people) => { if (active) setResult({ buyId, people, error: false }); })
      .catch(() => { if (active) setResult({ buyId, people: [], error: true }); });
    return () => { active = false; };
  }, [buyId, revision, refresh]);
  const current = result?.buyId === buyId ? result : null;
  return <Stack component="section" aria-label="People involved in this buy" direction="row" flexWrap="wrap" alignItems="baseline" gap={0.75}>
    <Typography component="h3" sx={{ fontSize: 12, fontWeight: 700 }}>People involved:</Typography>
    {!current ? <Typography sx={{ fontSize: 12 }} color="text.secondary">Loading...</Typography> : current.error ? <><Typography sx={{ fontSize: 12 }} color="error.main">Unable to load people.</Typography><Button size="small" onClick={() => setRefresh((value) => value + 1)}>Retry</Button></> : !current.people.length ? <Typography sx={{ fontSize: 12 }} color="text.secondary">No employees recorded yet.</Typography> :
      <Box component="ul" sx={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 0.75, p: 0, m: 0, minWidth: 0 }}>
        {current.people.map((person, index) => <Box component="li" key={person.participant_id} sx={{ fontSize: 12, overflowWrap: 'anywhere' }}>{person.display_name}{index < current.people.length - 1 ? ',' : ''}</Box>)}
      </Box>}
  </Stack>;
}
