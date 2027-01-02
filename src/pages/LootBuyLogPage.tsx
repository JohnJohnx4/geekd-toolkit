import BuyCsvImport from '../components/BuyCsvImport';
import {completedCsv} from '../utils/trackerReports';
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ListAltIcon from "@mui/icons-material/ListAlt";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from "@mui/material";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { BuyContactDialog } from '../components/BuyContactDialog';
import { defaultBuyWorkflowSettings } from '../services/supabase/buyWorkflow';
import { BUY_HISTORY_PAGE_SIZE, fetchBuyHistoryPage, fetchCompletedHistoryForExport, type BuyHistoryFilters, type BuyHistoryPages, type BuyHistoryResponse, type BuyHistorySort } from '../services/supabase/buyHistory';
import { counterError } from '../services/supabase/counter';
import { getBuyQueueGroup } from '../utils/buyQueue';
import { BuyEditDialog } from '../components/BuyEditDialog';
import { BuyIntakeSummary } from '../components/BuyIntakeSummary';
import { BuyParticipants } from '../components/BuyParticipants';
import { LootBuyLogCard } from "../components/LootBuyLogCard";
import LootPaymentDialog from "../components/LootPaymentDialog";
import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { formatDate, formatMoney, formatPhone, getContactLabel, getDecisionLabel } from '../utils/buyFormatting';
import { getBuyStage as getSectionId, buyHistoryGroup, buyHistoryGroups as sections, buyStatusLabel, type BuyHistoryGroup, type BuyLogSectionId } from "../utils/buyStages";
import {
  assignLootBuyForPricing,
  fetchLootBuyLogRecord,
  fetchLootStaffProfiles,
  type LootBuyLogRecord,
  type LootStaffProfileRecord
} from "./reservationSupabase";

type BuyLogSort = BuyHistorySort;

const sortOptions: Array<{ value: BuyLogSort; label: string }> = [
  {value:"value",label:"Highest value"},
  {value:"employee",label:"Employee"},
  { value: "oldest", label: "Oldest first" },
  { value: "newest", label: "Newest first" },
];
const isPickupReady = (row: LootBuyLogRecord) => !row.payment_review && getSectionId(row) === 'ready_for_pickup';

export default function LootBuyLogPage({ completedOnly = false, sectionId, requestedBuyId, onRequestedBuyClosed }: { completedOnly?: boolean; sectionId?: BuyLogSectionId; requestedBuyId?: string; onRequestedBuyClosed?: () => void }) {
  const [view, setView] = useState<"table" | "cards">("table");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [staff, setStaff] = useState<LootStaffProfileRecord[]>([]);
  const [contactRow, setContactRow] = useState<LootBuyLogRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    if (!search) { setSearchQuery(''); return; }
    const timer = window.setTimeout(() => setSearchQuery(search),220);
    return () => window.clearTimeout(timer);
  },[search]);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const preferenceKey = sectionId ? `geekd.buyLog.${sectionId}.filters` : completedOnly ? "geekd.completedBuys.filters" : "geekd.buyLog.filters";
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(preferenceKey) || "null");
      setView(saved?.view === "cards" ? "cards" : "table");
      if (saved) {
        setSearch(saved.search || ""); setSearchQuery(saved.search || ""); setTypeFilter(saved.typeFilter || "");
        setDateFrom(saved.dateFrom || ""); setDateTo(saved.dateTo || "");
        setTimeFrom(saved.timeFrom || ""); setTimeTo(saved.timeTo || "");
      }
    } catch { setView("table"); }
    setPreferencesLoaded(true);
    fetchLootStaffProfiles().then(setStaff).catch(() => setStaff([]));
  }, [preferenceKey]);
  useEffect(() => {
    if (!preferencesLoaded) return;
    try { sessionStorage.setItem(preferenceKey, JSON.stringify({ view, search, typeFilter, dateFrom, dateTo, timeFrom, timeTo })); } catch { /* Storage is optional. */ }
  }, [preferencesLoaded, preferenceKey, view, search, typeFilter, dateFrom, dateTo, timeFrom, timeTo]);
  const focusedGroup = sectionId ? buyHistoryGroup(sectionId) : completedOnly ? "completed" : undefined;
  const visibleSections = focusedGroup ? sections.filter(section => section.id === focusedGroup) : sections;
  const { profile } = useEmployeeAuth();
  const [startingId, setStartingId] = useState<string | null>(null);
  const [sectionSorts, setSectionSorts] = useState<Record<BuyHistoryGroup, BuyLogSort>>({
    in_progress: "oldest",
    needs_pricing: "newest",
    needs_payment: "oldest",
    completed: "newest",
  });
  const [expandedSections, setExpandedSections] = useState<
    Record<BuyHistoryGroup, boolean>
  >({
    in_progress: true,
    needs_pricing: true,
    needs_payment: focusedGroup === "needs_payment",
    completed: focusedGroup === "completed",
  });
  const [error, setError] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<LootBuyLogRecord | null>(null);
  useEffect(() => {
    if (!requestedBuyId) return;
    let active = true;
    fetchLootBuyLogRecord(requestedBuyId).then((buy) => {
      if (active) setEditRow(buy);
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to open this buy.');
    });
    return () => { active = false; };
  }, [requestedBuyId]);
  const [paymentRow, setPaymentRow] = useState<LootBuyLogRecord | null>(null);
  const [pickupRow, setPickupRow] = useState<LootBuyLogRecord | null>(null);
  const isCardSupervisorView = profile?.role === "card_supervisor";
  const [heldOnly,setHeldOnly]=useState(false);
  const [revision,setRevision] = useState(0);
  const [data,setData] = useState<{ key:string; value:BuyHistoryResponse; offsets:Partial<Record<BuyHistoryGroup,number>> }|null>(null);
  const [loadError,setLoadError] = useState<{key:string;message:string}|null>(null);
  const [paging,setPaging] = useState<BuyHistoryGroup|null>(null);
  const [exporting,setExporting] = useState(false);
  const pagesInFlight = useRef<AbortController|null>(null);
  const exportInFlight = useRef<AbortController|null>(null);
  const names=(row:LootBuyLogRecord,pricing=false)=>(pricing?row.priced_by_staff_ids:row.accepted_by_staff_ids)?.map(id=>staff.find(p=>p.id===id)?.display_name).filter(Boolean).join(', ')||(pricing?row.legacy_supervisor:row.legacy_accepted_by)||'';
  const filters = useMemo<BuyHistoryFilters>(()=>({
    search:searchQuery,type:typeFilter,dateFrom,dateTo,timeFrom,timeTo,
    timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,stage:sectionId,completedOnly,heldOnly,
  }),[searchQuery,typeFilter,dateFrom,dateTo,timeFrom,timeTo,sectionId,completedOnly,heldOnly]);
  const firstPages = useMemo<BuyHistoryPages>(()=>Object.fromEntries(
    sections.filter(section=>heldOnly ? section.id==='needs_payment' : !focusedGroup || section.id===focusedGroup)
      .map(section=>[section.id,{offset:0,sort:sectionSorts[section.id]}])
  ),[sectionSorts,focusedGroup,heldOnly]);
  const key = JSON.stringify([filters,firstPages,revision]);
  const current = data?.key===key ? data : null;
  const queryError = loadError?.key===key ? loadError.message : '';
  const loading = !current && !queryError;
  const result = current?.value;
  const hasMoreLoaded = Object.values(current?.offsets ?? {}).some(offset => offset > 0);
  const searchPending = search !== searchQuery;
  const held = result?.held ?? 0;
  const total = Object.values(result?.counts ?? {}).reduce((sum,count)=>sum+count,0);
  const contacts = useMemo(()=>new Map(result?.contacts.map(contact=>[contact.buy_transaction_id,contact])),[result]);
  const workflowSettings = result?.settings ?? defaultBuyWorkflowSettings;
  const clock = result ? Date.parse(result.asOf) : Date.now();

  useEffect(()=>{
    if (!preferencesLoaded) return;
    const controller=new AbortController();
    setPaging(null);
    void fetchBuyHistoryPage(filters,firstPages,controller.signal)
      .then(value=>{if(!controller.signal.aborted)setData({key,value,offsets:{}});})
      .catch(cause=>{if(!controller.signal.aborted)setLoadError({key,message:counterError(cause,'Unable to load buy history.')});});
    return ()=>{
      controller.abort();
      pagesInFlight.current?.abort();
      pagesInFlight.current=null;
    };
  },[firstPages,filters,key,preferencesLoaded]);

  useEffect(()=>{
    const refresh=()=>{
      if(!hasMoreLoaded && !pagesInFlight.current && !exportInFlight.current) setRevision(value=>value+1);
    };
    const timer=window.setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return ()=>{
      window.clearInterval(timer);
      window.removeEventListener('focus',refresh);
    };
  },[hasMoreLoaded]);
  useEffect(()=>()=>{exportInFlight.current?.abort();},[]);

  const loadRows = () => {setError(null);setRevision(value=>value+1);};
  async function loadMore(group:BuyHistoryGroup) {
    if(!current || pagesInFlight.current) return;
    const controller=new AbortController();
    pagesInFlight.current=controller;
    setError(null);
    setPaging(group);
    const offset=(current.offsets[group] ?? 0)+BUY_HISTORY_PAGE_SIZE;
    try {
      const next=await fetchBuyHistoryPage({...filters,asOf:current.value.asOf},{[group]:{offset,sort:sectionSorts[group]}},controller.signal);
      if(controller.signal.aborted) return;
      setData(previous=>{
        if(previous?.key!==key) return previous;
        const rows=new Map((previous.value.groups[group] ?? []).map(row=>[row.id,row]));
        for(const row of next.groups[group] ?? []) rows.set(row.id,row);
        return {key,offsets:{...previous.offsets,[group]:offset},value:{
          ...previous.value,counts:next.counts,held:next.held,
          groups:{...previous.value.groups,[group]:[...rows.values()]},
          contacts:[...previous.value.contacts,...next.contacts],
        }};
      });
    } catch(cause) {
      if(!controller.signal.aborted)setError(counterError(cause,'Unable to load more buys.'));
    } finally {
      if(pagesInFlight.current===controller){pagesInFlight.current=null;setPaging(null);}
    }
  }

  async function exportCsv() {
    if (!result || exportInFlight.current) return;
    const controller=new AbortController();
    exportInFlight.current=controller;setExporting(true);setError(null);
    try {
      const rows=await fetchCompletedHistoryForExport({...filters,asOf:result.asOf},sectionSorts.completed,controller.signal);
      if(controller.signal.aborted) return;
      const file=new Blob([completedCsv(rows,names)],{type:'text/csv;charset=utf-8'});
      const link=document.createElement('a');link.href=URL.createObjectURL(file);link.download='completed-buys.csv';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    } catch(cause) {
      if(!controller.signal.aborted)setError(counterError(cause,'Unable to export completed buys.'));
    } finally {
      if(exportInFlight.current===controller){exportInFlight.current=null;setExporting(false);}
    }
  }

  const openEditDialog = (row: LootBuyLogRecord) => {
    setEditRow(row);
  };

  const startBuy = async (row: LootBuyLogRecord) => {
    if (startingId || getSectionId(row) !== "needs_pricing") return;
    setStartingId(row.id); setError(null);
    try {
      await assignLootBuyForPricing(row, { staff_profile_id: profile?.staff_profile_id ?? null, actor_label: profile?.display_name || profile?.contact || null });
      const started = await fetchLootBuyLogRecord(row.id);
      loadRows();
      if (getSectionId(started) === "in_progress") setEditRow(started);
    } catch (cause) {
      loadRows();
      setError(cause instanceof Error ? cause.message : "Unable to start this buy.");
    } finally { setStartingId(null); }
  };

  const closeEditDialog = () => {
    setEditRow(null);
    if (requestedBuyId) onRequestedBuyClosed?.();
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Container maxWidth="xl" sx={{ py: { xs: 2.5, md: 4 } }}>
        <Stack spacing={3}>
          <Box sx={{ pb: 1 }}>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              alignItems={{ xs: "stretch", md: "center" }}
              justifyContent="space-between"
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <ListAltIcon color="primary" sx={{ fontSize: 36 }} />
                <Box>
                  <Typography variant="h1">Buy History</Typography>
                  <Typography color="text.secondary">
                    {completedOnly ? "Review completed purchases and transaction details." : "Review customer buys and prioritize the next pickup."}
                  </Typography>
                </Box>
              </Stack>

              <Stack direction="row" gap={1} useFlexGap flexWrap="wrap" alignItems="center">
                <Chip label={`${total} buys`} color="primary" variant="outlined" />
                {['manager','super_admin'].includes(profile?.role||'')&&<Button href="/loot-tracker/ActivityLog" size="small">Activity log</Button>}
                {!focusedGroup&&profile?.role==='super_admin'&&<BuyCsvImport onSaved={()=>void loadRows()}/>}
                {completedOnly&&<Button variant="outlined" disabled={loading||exporting||searchPending||!!queryError} onClick={()=>void exportCsv()}>{exporting?'Exporting...':'Export CSV'}</Button>}
                {focusedGroup && <Button href="/loot-tracker/BuyLog" size="small">All statuses</Button>}
              </Stack>
            </Stack>
          </Box>

          {!focusedGroup && (held>0||heldOnly) && <Alert severity="warning" action={<Button onClick={()=>{
            setHeldOnly(!heldOnly);setSearch('');setTypeFilter('');setDateFrom('');setDateTo('');setTimeFrom('');setTimeTo('');
            setExpandedSections(prev=>({...prev,needs_payment:true}));
          }}>{heldOnly?'All statuses':'Review payments'}</Button>}>
            {held} historical payments on hold. Verify existing cash and checks before preparing payment.
          </Alert>}
          <Stack direction={{ xs: "column", md: "row" }} spacing={2} useFlexGap flexWrap="wrap">
            <ToggleButtonGroup
              exclusive
              value={view}
              onChange={(_, next: "table" | "cards" | null) => { if (next) setView(next); }}
              size="small"
              aria-label="Buy display"
            >
              <ToggleButton value="table">Table</ToggleButton>
              <ToggleButton value="cards">Cards</ToggleButton>
            </ToggleButtonGroup>
            <TextField label="Search name or phone" value={search} onChange={(event) => setSearch(event.target.value)} slotProps={{htmlInput:{maxLength:200}}} fullWidth />
            <TextField select label="Buy type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} sx={{ minWidth: 180 }}>
              <MenuItem value="">All types</MenuItem>
              {[...new Set([...(result?.types ?? []),typeFilter].filter(Boolean))].map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
            </TextField>
            <TextField label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Submitted after" type="time" value={timeFrom} onChange={(event) => setTimeFrom(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Submitted before" type="time" value={timeTo} onChange={(event) => setTimeTo(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <Button onClick={() => { setSearch(""); setTypeFilter(""); setDateFrom(""); setDateTo(""); setTimeFrom(""); setTimeTo(""); }}>Clear</Button>
          </Stack>

          {error ? <Alert severity="error">{error}</Alert> : null}
          {queryError && <Alert severity="error" action={<Button onClick={loadRows}>Retry</Button>}>{queryError}</Alert>}

          <Stack spacing={1.5}>
            {loading ? (
              <Paper>
                <Stack direction="row" spacing={2} alignItems="center" sx={{ p: 3 }}>
                  <CircularProgress size={24} />
                  <Typography>Loading buy log...</Typography>
                </Stack>
              </Paper>
            ) : queryError ? null : (
              visibleSections.filter(section=>!heldOnly||section.id==='needs_payment').map((section) => {
                const sectionRows = result?.groups[section.id] ?? [];
                const sectionTotal = result?.counts[section.id] ?? 0;
                const groupFor = (row: LootBuyLogRecord) => getBuyQueueGroup(row, workflowSettings, contacts.get(row.id), profile?.staff_profile_id ?? undefined, clock);

                return (
                  <Accordion
                    key={section.id}
                    expanded={expandedSections[section.id]}
                    onChange={(_, expanded) =>
                      setExpandedSections((previous) => ({
                        ...previous,
                        [section.id]: expanded,
                      }))
                    }
                    disableGutters
                    sx={{
                      borderRadius: 2,
                      overflow: "hidden",
                      "&:before": { display: "none" },
                    }}
                  >
                    <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                      <Stack
                        direction={{ xs: "column", md: "row" }}
                        spacing={1.5}
                        alignItems={{ xs: "flex-start", md: "center" }}
                        justifyContent="space-between"
                        sx={{ width: "100%", pr: 2 }}
                      >
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography fontWeight={900}>{heldOnly?'Payment review':section.title}</Typography>
                            <Chip
                              label={sectionTotal}
                              size="small"
                              sx={
                                expandedSections[section.id] ||
                                  sectionTotal === 0
                                  ? undefined
                                  : {
                                    bgcolor: "primary.main",
                                    color: "primary.contrastText",
                                    fontWeight: 800,
                                  }
                              }
                            />
                          </Stack>
                          <Typography variant="body2" color="text.secondary">
                            {section.description}
                          </Typography>
                        </Box>

                        <TextField
                          select
                          label="Sort"
                          size="small"
                          value={sectionSorts[section.id]}
                          onClick={(event) => event.stopPropagation()}
                          onFocus={(event) => event.stopPropagation()}
                          onChange={(event) =>
                            setSectionSorts((previous) => ({
                              ...previous,
                              [section.id]: event.target.value as BuyLogSort,
                            }))
                          }
                          sx={{ minWidth: 180 }}
                        >
                          {sortOptions.map((option) => (
                            <MenuItem key={option.value} value={option.value}>
                              {option.label}
                            </MenuItem>
                          ))}
                          {section.id === 'needs_payment' && <MenuItem value="pickup_ready">Pickup ready first</MenuItem>}
                        </TextField>
                      </Stack>
                    </AccordionSummary>
                    <AccordionDetails sx={{ p: 0 }}>
                      {sectionRows.length === 0 ? (
                        <Box sx={{ px: 3, py: 2, borderTop: "1px solid #e5e7eb" }}>
                          <Typography color="text.secondary">
                            No buys in this status.
                          </Typography>
                        </Box>
                      ) : view === "cards" ? (
                        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(auto-fill, minmax(0, 240px))" }, alignItems: "start", gap: 1.5, p: 1.5 }}>
                          {sectionRows.map((row, index) => (
                            <Fragment key={row.id}>
                            {groupFor(row) && (index === 0 || groupFor(sectionRows[index - 1])?.id !== groupFor(row)?.id) && <Typography component="h3" sx={{ gridColumn: '1 / -1', fontSize: 15, fontWeight: 700, pt: index ? 2 : 0.5, color: groupFor(row)?.severity ? `${groupFor(row)?.severity}.main` : 'text.primary' }}>{groupFor(row)?.label}</Typography>}
                            <LootBuyLogCard
                              row={row}
                              status={row.payment_review?'Payment review':row.passed_on?'Passed on Buy':buyStatusLabel(getSectionId(row))}
                              staffNames={names(row)}
                              showOffer={!isCardSupervisorView}
                              updatingContact={false}
                              priority={groupFor(row)?.severity}
                              contactSummary={contacts.get(row.id)}
                              onEdit={() => openEditDialog(row)}
                              onAddCash={row.payment_review?()=>openEditDialog(row):() => setPaymentRow(row)}
                              onStart={() => void startBuy(row)}
                              starting={startingId === row.id}
                              startDisabled={Boolean(startingId)}
                              onContact={!row.payment_review&&getSectionId(row) === 'ready_for_pickup' ? () => setContactRow(row) : undefined}
                              onComplete={!row.payment_review&&!row.passed_on&&getSectionId(row) === 'ready_for_pickup' && row.contact_status === 'contacted_awaiting_pickup' ? () => setPickupRow(row) : undefined}
                            />
                            </Fragment>
                          ))}
                        </Box>
                      ) : (
                        <TableContainer>
                          <Table sx={{ minWidth: isCardSupervisorView ? 760 : 1120 }}>
                            <TableHead>
                              <TableRow>
                                <TableCell>Customer</TableCell>
                                <TableCell>Phone</TableCell>
                                <TableCell>Buy</TableCell>
                                <TableCell align="right">Priced Value</TableCell>
                                {!isCardSupervisorView ? (
                                  <>
                                    <TableCell align="right">Cash Offer</TableCell>
                                    <TableCell>Status</TableCell>
                                    <TableCell>Decision</TableCell>
                                    <TableCell>Date</TableCell>
                                    <TableCell>Notes</TableCell>
                                  </>
                                ) : null}
                                <TableCell>Action</TableCell>
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {sectionRows.map((row, index) => (
                                <Fragment key={row.id}>
                                {groupFor(row) && (index === 0 || groupFor(sectionRows[index - 1])?.id !== groupFor(row)?.id) && <TableRow><TableCell colSpan={isCardSupervisorView ? 5 : 10} sx={{ fontWeight: 700, color: groupFor(row)?.severity ? `${groupFor(row)?.severity}.main` : 'text.primary', bgcolor: 'background.default' }}>{groupFor(row)?.label}</TableCell></TableRow>}
                                <TableRow
                                  hover
                                  onClick={() => openEditDialog(row)}
                                  sx={{
                                    cursor: "pointer",
                                    "&:focus-visible": {
                                      outline: "2px solid",
                                      outlineColor: "primary.main",
                                      outlineOffset: -2,
                                    },
                                  }}
                                  tabIndex={0}
                                  onKeyDown={(event) => {
                                    if (
                                      event.key === "Enter" ||
                                      event.key === " "
                                    ) {
                                      event.preventDefault();
                                      openEditDialog(row);
                                    }
                                  }}
                                >
                                  <TableCell>
                                    <Typography fontWeight={800}>
                                      {row.customer_name || "Unknown customer"}
                                    </Typography>
                                    {getSectionId(row) === 'in_progress' && <BuyParticipants buyId={row.id} revision={row} />}
                                    {row.payment_review&&<Chip size="small" color="error" label="Payment review"/>}
                                    {row.passed_on&&<Chip size="small" label="Passed on Buy"/>}
                                    {section.id === 'completed' && <Typography variant="caption" color="text.secondary">{buyStatusLabel(getSectionId(row))}</Typography>}
                                  </TableCell>
                                  <TableCell>{formatPhone(row.customer_phone)}</TableCell>
                                  <TableCell>
                                    <Stack spacing={0.5}>
                                      <Typography>
                                        {row.buy_type || "Unspecified"}
                                      </Typography>
                                      <BuyIntakeSummary buy={row} />
                                      {row.bulk_appraised_value ||
                                        row.bulk_cash_offer ? (
                                        <Typography
                                          variant="body2"
                                          color="text.secondary"
                                        >
                                          Includes bulk cards
                                        </Typography>
                                      ) : null}
                                    </Stack>
                                  </TableCell>
                                  <TableCell align="right">
                                    <Typography fontWeight={800}>
                                      {formatMoney(row.total_appraised_value)}
                                    </Typography>
                                  </TableCell>

                                  {!isCardSupervisorView ? (
                                    <>
                                      <TableCell align="right">
                                        {formatMoney(row.total_cash_offer)}
                                      </TableCell>
                                      <TableCell>
                                        <Stack
                                          direction="row"
                                          spacing={0.75}
                                          flexWrap="wrap"
                                        >
                                          {isPickupReady(row) ? (
                                            <Chip
                                              label="Pickup ready"
                                              color="success"
                                              size="small"
                                            />
                                          ) : null}
                                          <Chip
                                            label={getContactLabel(row.contact_status)}
                                            size="small"
                                            variant="outlined"
                                          />
                                        </Stack>
                                      </TableCell>
                                      <TableCell>
                                        <Chip
                                          label={getDecisionLabel(
                                            row.customer_decision
                                          )}
                                          size="small"
                                          color={
                                            row.customer_decision === "accepted"
                                              ? "success"
                                              : row.customer_decision === "declined"
                                                ? "error"
                                                : "default"
                                          }
                                          variant={
                                            row.customer_decision
                                              ? "filled"
                                              : "outlined"
                                          }
                                        />
                                      </TableCell>
                                      <TableCell>
                                        {formatDate(row.transaction_date)}
                                      </TableCell>
                                      <TableCell sx={{ maxWidth: 260 }}>
                                        <Typography
                                          variant="body2"
                                          color={
                                            row.notes
                                              ? "text.primary"
                                              : "text.secondary"
                                          }
                                          sx={{
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            whiteSpace: "nowrap",
                                          }}
                                        >
                                          {row.notes || "No notes"}
                                        </Typography>
                                      </TableCell>
                                    </>
                                  ) : null}
                                  <TableCell onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                                    {getSectionId(row) === "needs_pricing" ? <Button startIcon={<PlayArrowIcon />} disabled={Boolean(startingId)} onClick={() => void startBuy(row)}>{startingId === row.id ? "Starting..." : "Start Buy"}</Button> :
                                      <Button startIcon={<EditOutlinedIcon />} onClick={() => openEditDialog(row)}>Open Buy</Button>}
                                  </TableCell>
                                </TableRow>
                                </Fragment>
                              ))}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      )}
                      {sectionTotal>((current?.offsets[section.id]??0)+BUY_HISTORY_PAGE_SIZE)&&<Button fullWidth disabled={!!paging||searchPending} onClick={()=>void loadMore(section.id)}>{paging===section.id?'Loading more...':'Load more'}</Button>}
                    </AccordionDetails>
                  </Accordion>
                );
              })
            )}
          </Stack>
        </Stack>
      </Container>

      {paymentRow && <LootPaymentDialog buy={paymentRow} mode="prepare" actorLabel={profile?.display_name || 'Employee'} onClose={() => { setPaymentRow(null); void loadRows(); }} onComplete={() => { setPaymentRow(null); void loadRows(); }} />}
      {pickupRow && <LootPaymentDialog buy={pickupRow} mode="complete" actorLabel={profile?.display_name || 'Employee'} onClose={() => setPickupRow(null)} onComplete={() => { setPickupRow(null); void loadRows(); }} />}
      {contactRow && <BuyContactDialog buyId={contactRow.id} customerName={contactRow.customer_name} onClose={() => setContactRow(null)} onSaved={loadRows} />}
      <BuyEditDialog
        canReviewLegacyPhotos={Boolean(profile?.is_active && ['manager','super_admin'].includes(profile.role))}
        row={editRow}
        intakeStaffNames={editRow?names(editRow):''}
        actorLabel={profile?.display_name || profile?.contact || null}
        onClose={closeEditDialog}
        onSaved={async () => {
          closeEditDialog();
          await loadRows();
        }}
      />
    </Box>
  );
}

export { BuyEditDialog } from '../components/BuyEditDialog';
