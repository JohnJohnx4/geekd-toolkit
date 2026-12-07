import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Alert, Box, Button, Chip, Container, Paper, Stack, Typography } from "@mui/material";
import UnifiedLoginPanel from "../components/UnifiedLoginPanel";
import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { fetchCustomerPortal, type CustomerPortalData } from "./reservationSupabase";

export default function LootCustomerPortalPage() {
  const { authSession, profile, loading, logout } = useEmployeeAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<CustomerPortalData | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!authSession || loading) { setData(null); return; }
    let active = true;
    setBusy(true); setError(""); setData(null);
    fetchCustomerPortal().then((result) => { if (active) setData(result); })
      .catch((error) => { if (active) setError(error instanceof Error ? error.message : "Unable to load buys."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [authSession?.access_token, loading, refresh]);
  return <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}><Container maxWidth="md" sx={{ py: 4 }}><Stack spacing={3}>
    <Box><Typography variant="h1">Geek'd Customer Portal</Typography><Typography color="text.secondary">View your buys and their progress.</Typography></Box>
    {loading ? <Typography>Checking sign-in...</Typography> : !authSession ? <UnifiedLoginPanel /> : <>
      <Stack direction="row" spacing={1} flexWrap="wrap"><Typography sx={{ flex: 1, overflowWrap: "anywhere" }}>{authSession.user.email}</Typography><Button onClick={() => setRefresh((value) => value + 1)} disabled={busy}>Refresh</Button><Button onClick={() => void logout()}>Sign out</Button></Stack>
      {profile?.is_active && profile.role !== "guest" ? <Button onClick={() => navigate({ to: "/loot-tracker" })}>Employee dashboard</Button> : null}
      {error ? <Alert severity="error">{error}</Alert> : null}
      {busy ? <Typography>Loading your buys...</Typography> : null}
      {data ? <>
        <Paper sx={{ p: 2 }}><Stack spacing={1}><Typography variant="h2">Current queue</Typography><Typography>{data.queue_count} buys awaiting or undergoing pricing.</Typography>
          <Typography color="text.secondary">{data.recent_median_minutes === null ? "A reliable turnaround estimate is not available yet." : `Recent median time from intake to finished pricing: ${Math.ceil(data.recent_median_minutes / 60)} hours (${data.turnaround_sample_count} buys in the last 30 days). This is historical, not a promised completion time.`}</Typography>
        </Stack></Paper>
        {data.customers.length === 0 ? <Alert severity="info">Your account is ready. Ask an employee to link your verified email to your seller record to see previous buys.</Alert> : data.customers.map((customer) => <Typography key={customer.id} variant="h2">{customer.name}</Typography>)}
        <Typography variant="h2">Your buys</Typography>
        {data.buys.length === 0 ? <Typography color="text.secondary">No linked buys yet.</Typography> : data.buys.map((buy) => <Paper key={buy.id} sx={{ p: 2 }}><Stack spacing={1}>
          <Stack direction="row" justifyContent="space-between" gap={1}><Typography fontWeight={700}>{buy.buy_type}</Typography><Chip size="small" label={buy.status} /></Stack>
          <Typography color="text.secondary">Submitted {new Date(buy.submitted_at).toLocaleString()}</Typography>
          {buy.queue_position !== null ? <Typography>Queue position: {buy.queue_position}</Typography> : null}
          {["Offer ready", "Completed"].includes(buy.status) ? <Typography>Offer: ${Number(buy.offer_amount).toFixed(2)} · Market value: ${Number(buy.market_value).toFixed(2)}</Typography> : null}
        </Stack></Paper>)}
      </> : null}
    </>}
  </Stack></Container></Box>;
}
