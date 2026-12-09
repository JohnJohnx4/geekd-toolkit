import { useCallback, useEffect, useRef, useState } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, CircularProgress, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import HistoryIcon from "@mui/icons-material/History";
import RefreshIcon from "@mui/icons-material/Refresh";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { BUY_HISTORY_PAGE_SIZE, fetchLootBuyActivityEvents, type LootActivityEventRecord } from "../pages/reservationSupabase";
import { getActivityChanges } from "../utils/activityHistory";

const dateTime = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

export function BuyActivityHistory({ buyId, customerId, revision, compact = false, embedded = false }: {
  buyId: string; customerId?: string; revision?: unknown; compact?: boolean; embedded?: boolean;
}) {
  const [expanded, setExpanded] = useState(!compact);
  const [events, setEvents] = useState<LootActivityEventRecord[]>([]);
  const [loading, setLoading] = useState(!compact);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async (offset = 0) => {
    const version = ++generation.current;
    setLoading(true); setError("");
    if (offset === 0) { setEvents([]); setHasMore(false); }
    try {
      const rows = await fetchLootBuyActivityEvents(buyId, customerId, offset);
      if (version !== generation.current) return;
      const page = rows.slice(0, BUY_HISTORY_PAGE_SIZE);
      setEvents((previous) => offset === 0 ? page : [...previous, ...page.filter((event) => !previous.some((existing) => existing.id === event.id))]);
      setHasMore(rows.length > BUY_HISTORY_PAGE_SIZE);
    } catch (cause) {
      if (version === generation.current) setError(cause instanceof Error ? cause.message : "Unable to load buy history.");
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [buyId, customerId]);
  const invalidateRequests = useCallback(() => { generation.current++; }, []);
  useEffect(() => {
    if (expanded) void load();
    return invalidateRequests;
  }, [load, revision, expanded, invalidateRequests]);

  const title = <Stack direction="row" alignItems="center" spacing={1}><HistoryIcon color="secondary" fontSize="small" /><Typography component={compact ? "h3" : "h2"} sx={{ fontSize: 16, fontWeight: 700 }}>Buy History - Logs</Typography></Stack>;
  const content = <Stack spacing={1.5}>
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body2" color="text.secondary">Newest actions first</Typography>
      <Tooltip title="Refresh buy history"><span><IconButton aria-label="Refresh buy history" disabled={loading} onClick={() => void load()}><RefreshIcon fontSize="small" /></IconButton></span></Tooltip>
    </Stack>
    {error && <Alert severity="error" action={<Button color="inherit" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
    {!loading && !error && !events.length && <Typography color="text.secondary">No history recorded for this buy yet.</Typography>}
    <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {events.map((event) => {
        const changes = getActivityChanges(event);
        const timestamp = new Date(event.created_at);
        const actor = event.actor_label || (event.actor_user_id ? 'Employee' : 'System');
        const formattedTime = Number.isNaN(timestamp.getTime()) ? 'Time unavailable' : dateTime.format(timestamp);
        return <Box component="li" key={event.id} sx={{ borderBottom: '1px solid', borderColor: 'divider', minWidth: 0 }}>
          <Box component="details" sx={{ '&[open] > summary': { color: 'primary.main' } }}>
            <Box component="summary" title={`${actor} - Action: ${event.description} <${formattedTime}>`} sx={{ cursor: 'pointer', display: 'flex', alignItems: 'baseline', gap: 1, py: 0.75, fontSize: 12, whiteSpace: 'nowrap', minWidth: 0, '&::marker': { content: '""' }, '&::-webkit-details-marker': { display: 'none' } }}>
              <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}><Box component="span" sx={{ fontWeight: 700 }}>{actor}</Box>{' - Action: '}<Box component="span">{event.description}</Box></Box>
              <Box component="span" sx={{ flexShrink: 0, color: 'text.secondary', fontSize: 11 }}>{'<'}<Box component="time" dateTime={event.created_at}>{formattedTime}</Box>{'>'}</Box>
            </Box>
            <Box sx={{ px: 1, pb: 1.5, overflowWrap: 'anywhere' }}>
              <Typography variant="body2" sx={{ fontSize: 12 }}>Action: {event.description}</Typography>
              {typeof event.metadata.reason === 'string' && event.metadata.reason && <Typography variant="body2" sx={{ fontSize: 12 }} color="text.secondary">Reason: {event.metadata.reason}</Typography>}
            {changes.length > 0 && <Stack component="dl" spacing={0.75} sx={{ m: 0, mt: 1 }}>
              {changes.map((change) => <Box key={change.field}>
                <Typography component="dt" variant="caption" sx={{ textTransform: "capitalize" }}>{change.label}</Typography>
                <Typography component="dd" variant="body2" sx={{ m: 0, color: "text.secondary", fontSize: 12 }}>{change.before} to {change.after}</Typography>
              </Box>)}
            </Stack>}
            </Box>
          </Box>
        </Box>;
      })}
    </Box>
    {loading && <Stack direction="row" spacing={1} alignItems="center"><CircularProgress size={20} aria-label="Loading buy history" /><Typography variant="body2">Loading history...</Typography></Stack>}
    {hasMore && <Button variant="outlined" disabled={loading} onClick={() => void load(events.length)}>Load older actions</Button>}
  </Stack>;
  if (embedded) return content;
  return compact ? <Accordion expanded={expanded} onChange={(_, open) => setExpanded(open)}>
    <AccordionSummary expandIcon={<ExpandMoreIcon />}>{title}</AccordionSummary>
    <AccordionDetails>{content}</AccordionDetails>
  </Accordion> : <Paper component="section" aria-label="Buy History - Logs" sx={{ p: { xs: 2, md: 2.5 } }}><Stack spacing={1}>{title}{content}</Stack></Paper>;
}
