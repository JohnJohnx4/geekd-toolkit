import { useState } from "react";
import { Avatar, Box, Button, IconButton, Menu, MenuItem, Paper, Stack, Tooltip, Typography } from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { LootBuyPhotos } from "./LootBuyPhotos";
import { BuyParticipants } from './BuyParticipants';
import { BuyIntakeSummary } from './BuyIntakeSummary';
import type { LootBuyLogRecord } from "../pages/reservationSupabase";
import { getBuyStage } from "../utils/buyStages";
import { formatPhone } from "../utils/buyFormatting";
import type { BuyContactSummary } from '../services/supabase/buyWorkflow';

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function LootBuyLogCard({ row, status, staffNames, showOffer, updatingContact, onEdit, onContact, onComplete, onStart, onAddCash, priority, contactSummary, starting = false, startDisabled = false }: {
  row: LootBuyLogRecord;
  status: string;
  staffNames: string;
  showOffer: boolean;
  updatingContact: boolean;
  onEdit: () => void;
  onAddCash?: () => void;
  onStart?: () => void;
  starting?: boolean;
  startDisabled?: boolean;
  onContact?: () => void;
  onComplete?: () => void;
  priority?: 'warning' | 'error';
  contactSummary?: BuyContactSummary;
}) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const name = row.customer_name || "Unknown customer";
  const stage = getBuyStage(row);
  const working = stage === "in_progress";
  const canStart = stage === "needs_pricing";
  const canEdit = true;
  const hasActions = canStart || canEdit || Boolean(onContact);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const submitted = new Date(row.submitted_at);
  const validDate = !Number.isNaN(submitted.getTime());
  const games = [...new Set((row.buy_type || "Unspecified").split(/,\s*/).map((label) => label.replace(/\s*-\s*(Singles|Sealed Product)$/i, "").trim()).filter(Boolean))];
  const statusColor = stage === "completed" ? "#138362" : stage === "cancelled" ? "#c34052" : "#9b6617";

  return (
    <Paper component="article" aria-label={`Buy from ${name}`} variant="outlined" sx={{ minWidth: 0, overflow: "hidden", borderRadius: 1, display: "flex", flexDirection: "column", borderColor: priority ? `${priority}.main` : "divider" }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ pl: 1.5, pr: 0.5, py: 0.75 }}>
        <Avatar sx={{ width: 30, height: 30, bgcolor: "#eef0f6", color: "primary.main", fontSize: 11, fontWeight: 700 }}>{initials}</Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap title={name} sx={{ fontSize: 14, fontWeight: 700, lineHeight: 1.4 }}>{name}</Typography>
          <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" alignItems="center" sx={{ color: "text.secondary" }}>
            <Typography variant="caption" sx={{ fontSize: 10, lineHeight: 1.3 }}>{validDate ? submitted.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Date unavailable"}</Typography>
            <Box component="span" sx={{ display: "inline-flex", gap: 0.25, alignItems: "center", whiteSpace: "nowrap" }}>
              <AccessTimeIcon sx={{ fontSize: 11 }} />
              <Typography variant="caption" sx={{ fontSize: 10, lineHeight: 1.3 }}>{validDate ? submitted.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "--"}</Typography>
            </Box>
          </Stack>
        </Box>
        {hasActions && <Tooltip title="Buy actions"><IconButton aria-label={`Actions for ${name}`} onClick={(event) => setMenuAnchor(event.currentTarget)} sx={{ width: 44, height: 44, color: "text.secondary" }}><MoreVertIcon fontSize="small" /></IconButton></Tooltip>}
      </Stack>
      <LootBuyPhotos transactionId={row.id} legacyPhotos={row.photo_urls} compact banner />
      <Box sx={{ px: 1, py: 0.75, flex: 1 }}>
        {priority && <Typography sx={{ fontSize: 12, fontWeight: 700, color: `${priority}.main`, mb: 1 }}>{priority === 'error' ? 'Severe priority' : 'Priority'}</Typography>}
        {stage === 'ready_for_pickup' && <Typography sx={{ fontSize: 12, color: 'text.secondary', mb: 1 }}>{contactSummary ? `${({in_person:'In person',answered:'Answered',left_message:'Message left',no_answer:'No answer'})[contactSummary.outcome]} · ${new Date(contactSummary.last_contact_at).toLocaleString()} · ${contactSummary.staff_label}` : row.contact_status === 'contacted_awaiting_pickup' ? 'Contacted · time not recorded' : 'Needs contact'}</Typography>}
        <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ minHeight: 20, mb: 0.75 }}>
          {games.map((game) => <Box component="span" key={game} sx={{ px: 0.75, py: 0.25, borderRadius: 0.5, bgcolor: "secondary.light", color: "secondary.dark", fontSize: 12, lineHeight: 1.5 }}>{game}</Box>)}
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: showOffer ? "1fr 1fr" : "1fr", gap: 1, pb: 0.75, mb: 0.75, borderBottom: "1px solid", borderColor: "divider" }}>
          <Box><Typography sx={{ fontSize: 10, color: "text.secondary" }}>VALUE</Typography><Typography sx={{ fontSize: 14, fontWeight: 700 }}>{money.format(Number(row.total_appraised_value) || 0)}</Typography></Box>
          {showOffer && <Box><Typography sx={{ fontSize: 10, color: "text.secondary" }}>OFFER</Typography><Typography sx={{ fontSize: 14, fontWeight: 700, color: "success.main" }}>{money.format(Number(row.total_cash_offer) || 0)}</Typography></Box>}
        </Box>
        <Typography sx={{ fontSize: 13, color: "text.secondary" }}>{formatPhone(row.customer_phone)}</Typography>
        {row.card_review_note && <Typography sx={{fontSize:12,color:'warning.main',overflowWrap:'anywhere'}}>Flagged card: {row.card_review_note}</Typography>}
        <BuyIntakeSummary buy={row} />
        <Typography sx={{ fontSize: 12, color: "text.secondary", mt: 0.25, overflowWrap: "anywhere" }}>By {staffNames || "Not recorded"}</Typography>
        {working && <BuyParticipants buyId={row.id} revision={row} />}
      </Box>
      {onContact && <Button disabled={updatingContact} onClick={onContact} sx={{ mx: 1, mb: 1 }} variant="outlined">Mark contacted</Button>}
      {onComplete && <Button onClick={onComplete} sx={{ mx: 1, mb: 1 }} variant="contained">Complete pickup</Button>}
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ borderTop: "1px solid", borderColor: "divider", pl: 1, pr: 0.5, minHeight: 44 }}>
        <Box component="span" sx={{ border: "1px solid", borderColor: `${statusColor}40`, color: statusColor, bgcolor: `${statusColor}09`, borderRadius: 1, px: 1, py: 0.5, fontSize: 11 }}>{status}</Box>
        {canStart && <Button size="small" startIcon={<PlayArrowIcon fontSize="small" />} onClick={onStart} disabled={starting || startDisabled || !onStart} aria-label={`Start Buy for ${name}`} sx={{ minHeight: 44, fontSize: 12 }}>{starting ? "Starting..." : "Start Buy"}</Button>}
        {!row.payment_review && stage === 'needs_payment' && onAddCash ? <Button size="small" onClick={onAddCash} sx={{ minHeight: 44, fontSize: 12 }}>Add Cash</Button> : canEdit && <Button size="small" startIcon={<EditOutlinedIcon sx={{ fontSize: "15px !important" }} />} onClick={onEdit} aria-label={`${working ? "Work on" : "Open"} buy from ${name}`} sx={{ minHeight: 44, fontSize: 12, color: "text.secondary", minWidth: 64 }}>{working ? "Work on buy" : "Open Buy"}</Button>}
      </Stack>
      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        {canStart && <MenuItem disabled={starting || startDisabled || !onStart} onClick={() => { setMenuAnchor(null); onStart?.(); }}>Start Buy</MenuItem>}
        {canEdit && <MenuItem onClick={() => { setMenuAnchor(null); onEdit(); }}>{working ? "Work on buy" : "Open buy"}</MenuItem>}
        {onContact && <MenuItem disabled={updatingContact} onClick={() => { setMenuAnchor(null); onContact(); }}>Mark contacted</MenuItem>}
      </Menu>
    </Paper>
  );
}
