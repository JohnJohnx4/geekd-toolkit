import { useCallback, useEffect, useRef, useState } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, CircularProgress, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import HistoryIcon from "@mui/icons-material/History";
import RefreshIcon from "@mui/icons-material/Refresh";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { BUY_HISTORY_PAGE_SIZE, fetchLootBuyActivityEvents, type LootActivityEventRecord } from "../pages/reservationSupabase";
import { getActivityChanges } from "../utils/activityHistory";

const dateTime = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

export function BuyActivityHistory({ buyId, customerId, revision, compact = false }: {
  buyId: string; customerId?: string; revision?: unknown; compact?: boolean;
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
  useEffect(() => {
    if (expanded) void load();
    return () => { generation.current++; };
  }, [load, revision, expanded]);

  const title = <Stack direction="row" alignItems="center" spacing={1}><HistoryIcon color="secondary" /><Typography component={compact ? "h3" : "h2"} variant="h6">Buy history</Typography></Stack>;
  const content = <Stack spacing={1.5}>
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body2" color="text.secondary">Newest actions first</Typography>
      <Tooltip title="Refresh buy history"><IconButton aria-label="Refresh buy history" disabled={loading} onClick={() => void load()}><RefreshIcon /></IconButton></Tooltip>
    </Stack>
    {error && <Alert severity="error" action={<Button color="inherit" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
    {!loading && !error && !events.length && <Typography color="text.secondary">No history recorded for this buy yet.</Typography>}
    <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {events.map((event) => {
        const changes = getActivityChanges(event);
        const timestamp = new Date(event.created_at);
        return <Box component="li" key={event.id} sx={{ borderLeft: "2px solid", borderColor: "secondary.dark", pl: 1.5, py: 1.25, overflowWrap: "anywhere" }}>
          <Typography fontWeight={700}>{event.description}</Typography>
          <Stack direction="row" flexWrap="wrap" useFlexGap columnGap={1} sx={{ color: "text.secondary", fontSize: 12, mt: 0.5 }}>
            <Box component="time" dateTime={event.created_at}>{Number.isNaN(timestamp.getTime()) ? "Time unavailable" : dateTime.format(timestamp)}</Box>
            <Box component="span">By {event.actor_label || (event.actor_user_id ? "Employee" : "System")}</Box>
          </Stack>
          {changes.length > 0 && <Box component="details" sx={{ mt: 0.75 }}>
            <Box component="summary" sx={{ cursor: "pointer", color: "secondary.main", fontSize: 13, py: 0.75 }}>View changes ({changes.length})</Box>
            <Stack component="dl" spacing={1} sx={{ m: 0, mt: 0.5 }}>
              {changes.map((change) => <Box key={change.field}>
                <Typography component="dt" variant="caption" sx={{ textTransform: "capitalize" }}>{change.label}</Typography>
                <Typography component="dd" variant="body2" sx={{ m: 0, color: "text.secondary" }}>{change.before} to {change.after}</Typography>
              </Box>)}
            </Stack>
          </Box>}
        </Box>;
      })}
    </Box>
    {loading && <Stack direction="row" spacing={1} alignItems="center"><CircularProgress size={20} aria-label="Loading buy history" /><Typography variant="body2">Loading history...</Typography></Stack>}
    {hasMore && <Button variant="outlined" disabled={loading} onClick={() => void load(events.length)}>Load older actions</Button>}
  </Stack>;
  return compact ? <Accordion expanded={expanded} onChange={(_, open) => setExpanded(open)}>
    <AccordionSummary expandIcon={<ExpandMoreIcon />}>{title}</AccordionSummary>
    <AccordionDetails>{content}</AccordionDetails>
  </Accordion> : <Paper component="section" aria-label="Buy history" sx={{ p: { xs: 2, md: 2.5 } }}><Stack spacing={1}>{title}{content}</Stack></Paper>;
}
