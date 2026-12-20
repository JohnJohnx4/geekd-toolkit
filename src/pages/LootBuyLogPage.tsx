import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Accordion,
  AccordionDetails,
  AccordionSummary,
  AppBar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  TextField,
  Toolbar,
  Typography,
} from "@mui/material";
import ListAltIcon from "@mui/icons-material/ListAlt";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import CloseIcon from "@mui/icons-material/Close";
import SaveIcon from "@mui/icons-material/Save";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";

import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { LootBuyPhotos } from "../components/LootBuyPhotos";
import { LootBuyLogCard } from "../components/LootBuyLogCard";
import { BuyOfferFields } from "../components/BuyOfferFields";
import { BuyTypeSelect } from "../components/BuyTypeSelect";
import { BuyWorkflowActions } from "../components/BuyWorkflowActions";
import { BuyParticipants } from '../components/BuyParticipants';
import { BuyIntakeSummary } from '../components/BuyIntakeSummary';
import LootPaymentDialog from "../components/LootPaymentDialog";
import { buyTypeOptions, type BuyGameSelection } from "../utils/buyTypes";
import { isValidBuyItemCount } from '../utils/buyItemCount';
import { buyLogSections as sections, getBuyStage as getSectionId, type BuyLogSectionId } from "../utils/buyStages";
import {
  fetchLootBuyLog,
  fetchLootBuyLogRecord,
  assignLootBuyForPricing,
  fetchLootBuyCategories,
  type LootBuyCategoryRecord,
  type LootBuyLogRecord,
  updateLootBuyTransactionWithEvent,
  fetchLootStaffProfiles,
  type LootStaffProfileRecord,
  updateLootPickupWorkflow,
} from "./reservationSupabase";

type BuyLogSort = "oldest" | "newest" | "pickup_ready";

const sortOptions: Array<{ value: BuyLogSort; label: string }> = [
  { value: "oldest", label: "Oldest first" },
  { value: "newest", label: "Newest first" },
];


const moneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const toNumber = (value: number | string | null | undefined) =>
  Number(value ?? 0) || 0;

const formatMoney = (value: number | string | null | undefined) =>
  moneyFormatter.format(toNumber(value));

const formatDate = (value: string | null | undefined) =>
  value ? dateFormatter.format(new Date(value)) : "Not set";

const formatPhone = (value: string | null) => {
  const digits = value?.replace(/\D/g, "").slice(0, 10) ?? "";

  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  return value || "No phone";
};

const cleanPhone = (value: string) => value.replace(/\D/g, "").slice(0, 10);

const getRowTime = (row: LootBuyLogRecord) =>
  new Date(row.transaction_date || row.submitted_at).getTime();

const isPickupReady = (row: LootBuyLogRecord) =>
  getSectionId(row) === "ready_for_pickup";

const getContactLabel = (status: LootBuyLogRecord["contact_status"]) => {
  switch (status) {
    case "contacted_awaiting_pickup":
      return "Awaiting pickup";
    case "no_answer":
      return "No answer";
    case "picked_up":
      return "Picked up";
    case "not_contacted":
    default:
      return "Not contacted";
  }
};

const getDecisionLabel = (decision: LootBuyLogRecord["customer_decision"]) => {
  if (decision === "accepted") return "Accepted";
  if (decision === "declined") return "Declined";
  return "Pending";
};

const sortRows = (rows: LootBuyLogRecord[], sort: BuyLogSort) =>
  [...rows].sort((left, right) => {
    const leftTime = getRowTime(left);
    const rightTime = getRowTime(right);

    if (sort === "newest") return rightTime - leftTime;

    if (sort === "pickup_ready") {
      const readyDelta = Number(isPickupReady(right)) - Number(isPickupReady(left));
      if (readyDelta !== 0) return readyDelta;
    }

    return leftTime - rightTime;
  });

type BuyEditForm = {
  number_of_items: string;
  container: string;
  buy_items: BuyGameSelection[];
  customer_name: string;
  customer_phone: string;
  transaction_date: string;
  buy_type: string;
  appraised_value: string;
  cash_offer: string;
  bulk_appraised_value: string;
  bulk_cash_offer: string;
  notes: string;
  is_in_progress: boolean;
  cash_ready: boolean;
  contact_status: LootBuyLogRecord["contact_status"];
  customer_decision: LootBuyLogRecord["customer_decision"] | "";
  edit_reason: string;
};

type ChangeSummaryItem = {
  field: string;
  before: string;
  after: string;
};

const createEditForm = (row: LootBuyLogRecord): BuyEditForm => ({
  number_of_items: row.number_of_items == null ? '' : String(row.number_of_items),
  container: row.container || '',
  buy_items: row.buy_items || [],
  customer_name: row.customer_name || "",
  customer_phone: cleanPhone(row.customer_phone || ""),
  transaction_date: row.transaction_date || new Date().toISOString().slice(0, 10),
  buy_type: row.buy_type || "",
  appraised_value: String(toNumber(row.appraised_value)),
  cash_offer: String(toNumber(row.cash_offer)),
  bulk_appraised_value: String(toNumber(row.bulk_appraised_value)),
  bulk_cash_offer: String(toNumber(row.bulk_cash_offer)),
  notes: row.notes || "",
  is_in_progress: row.is_in_progress,
  cash_ready: row.cash_ready,
  contact_status: row.contact_status,
  customer_decision: row.customer_decision || "",
  edit_reason: "",
});

const normalizeFormForCompare = (form: BuyEditForm) => ({
  ...form,
  customer_name: form.customer_name.trim(),
  customer_phone: form.customer_phone.replace(/\D/g, ""),
  buy_type: form.buy_type.trim(),
  number_of_items: form.number_of_items.trim() ? String(Number(form.number_of_items)) : '',
  container: form.container.trim(),
  appraised_value: String(toNumber(form.appraised_value)),
  cash_offer: String(toNumber(form.cash_offer)),
  bulk_appraised_value: String(toNumber(form.bulk_appraised_value)),
  bulk_cash_offer: String(toNumber(form.bulk_cash_offer)),
  notes: form.notes.trim(),
  edit_reason: form.edit_reason.trim(),
});

const areFormsEqual = (left: BuyEditForm, right: BuyEditForm) =>
  JSON.stringify(normalizeFormForCompare(left)) ===
  JSON.stringify(normalizeFormForCompare(right));

const getChangeSummary = (
  original: LootBuyLogRecord,
  form: BuyEditForm
): ChangeSummaryItem[] => {
  const originalForm = createEditForm(original);
  const normalizedOriginal = normalizeFormForCompare(originalForm);
  const normalizedForm = normalizeFormForCompare(form);
  const changes: ChangeSummaryItem[] = [];

  const addTextChange = (key: keyof BuyEditForm, field: string) => {
    if (key === "edit_reason") return;
    if (normalizedOriginal[key] === normalizedForm[key]) return;

    changes.push({
      field,
      before:
        key === "customer_phone"
          ? formatPhone(String(originalForm[key] || ""))
          : String(originalForm[key] || "Blank"),
      after:
        key === "customer_phone"
          ? formatPhone(String(form[key] || ""))
          : String(form[key] || "Blank"),
    });
  };

  addTextChange("customer_name", "Customer name");
  addTextChange("customer_phone", "Phone");
  addTextChange("transaction_date", "Transaction date");
  addTextChange("buy_type", "Buy Type");
  addTextChange('number_of_items', 'Number of items');
  addTextChange('container', 'Container');
  if (normalizedOriginal.buy_type === normalizedForm.buy_type && JSON.stringify(originalForm.buy_items) !== JSON.stringify(form.buy_items)) {
    changes.push({ field: 'Buy Type', before: `${originalForm.buy_type || 'Unspecified'} (previous selections)`, after: form.buy_type });
  }

  if (normalizedOriginal.appraised_value !== normalizedForm.appraised_value) {
    changes.push({
      field: "Market value total",
      before: formatMoney(originalForm.appraised_value),
      after: formatMoney(form.appraised_value),
    });
  }

  if (normalizedOriginal.cash_offer !== normalizedForm.cash_offer) {
    changes.push({
      field: "Priced offer amount",
      before: formatMoney(originalForm.cash_offer),
      after: formatMoney(form.cash_offer),
    });
  }

  if (
    normalizedOriginal.bulk_appraised_value !==
    normalizedForm.bulk_appraised_value
  ) {
    changes.push({
      field: "Bulk market value",
      before: formatMoney(originalForm.bulk_appraised_value),
      after: formatMoney(form.bulk_appraised_value),
    });
  }

  if (normalizedOriginal.bulk_cash_offer !== normalizedForm.bulk_cash_offer) {
    changes.push({
      field: "Bulk offer amount",
      before: formatMoney(originalForm.bulk_cash_offer),
      after: formatMoney(form.bulk_cash_offer),
    });
  }

  addTextChange("notes", "Notes");

  if (originalForm.is_in_progress !== form.is_in_progress) {
    changes.push({
      field: "In progress",
      before: originalForm.is_in_progress ? "Yes" : "No",
      after: form.is_in_progress ? "Yes" : "No",
    });
  }

  if (originalForm.cash_ready !== form.cash_ready) {
    changes.push({
      field: "Cash ready",
      before: originalForm.cash_ready ? "Yes" : "No",
      after: form.cash_ready ? "Yes" : "No",
    });
  }

  if (originalForm.contact_status !== form.contact_status) {
    changes.push({
      field: "Contact status",
      before: getContactLabel(originalForm.contact_status),
      after: getContactLabel(form.contact_status),
    });
  }

  if (originalForm.customer_decision !== form.customer_decision) {
    changes.push({
      field: "Customer decision",
      before: getDecisionLabel(original.customer_decision),
      after: getDecisionLabel(form.customer_decision || null),
    });
  }

  return changes;
};

export default function LootBuyLogPage({ completedOnly = false, sectionId, requestedBuyId, onRequestedBuyClosed }: { completedOnly?: boolean; sectionId?: BuyLogSectionId; requestedBuyId?: string; onRequestedBuyClosed?: () => void }) {
  const [view, setView] = useState<"table" | "cards">("cards");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [staff, setStaff] = useState<LootStaffProfileRecord[]>([]);
  const [updatingContact, setUpdatingContact] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const preferenceKey = sectionId ? `geekd.buyLog.${sectionId}.filters` : completedOnly ? "geekd.completedBuys.filters" : "geekd.buyLog.filters";
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(preferenceKey) || "null");
      if (saved) {
        setView(saved.view === "table" ? "table" : "cards");
        setSearch(saved.search || ""); setTypeFilter(saved.typeFilter || "");
        setDateFrom(saved.dateFrom || ""); setDateTo(saved.dateTo || "");
        setTimeFrom(saved.timeFrom || ""); setTimeTo(saved.timeTo || "");
      }
    } catch { /* Ignore unavailable or outdated preferences. */ }
    setPreferencesLoaded(true);
    fetchLootStaffProfiles().then(setStaff).catch(() => setStaff([]));
  }, [preferenceKey]);
  useEffect(() => {
    if (!preferencesLoaded) return;
    try { sessionStorage.setItem(preferenceKey, JSON.stringify({ view, search, typeFilter, dateFrom, dateTo, timeFrom, timeTo })); } catch { /* Storage is optional. */ }
  }, [preferencesLoaded, preferenceKey, view, search, typeFilter, dateFrom, dateTo, timeFrom, timeTo]);
  const visibleSections = sectionId ? sections.filter((section) => section.id === sectionId) : completedOnly ? sections.filter((section) => section.id === "completed") : sections;
  const { profile } = useEmployeeAuth();
  const [rows, setRows] = useState<LootBuyLogRecord[]>([]);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [sectionSorts, setSectionSorts] = useState<Record<BuyLogSectionId, BuyLogSort>>({
    in_progress: "oldest",
    needs_pricing: "oldest",
    ready_for_pickup: "oldest",
    needs_payment: "oldest",
    completed: "newest",
    cancelled: "newest",
  });
  const [expandedSections, setExpandedSections] = useState<
    Record<BuyLogSectionId, boolean>
  >({
    in_progress: true,
    needs_pricing: true,
    ready_for_pickup: sectionId === "ready_for_pickup",
    needs_payment: sectionId === "needs_payment",
    completed: completedOnly || sectionId === "completed",
    cancelled: sectionId === 'cancelled',
  });
  const [loading, setLoading] = useState(true);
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
  const isCardSupervisorView = profile?.role === "card_supervisor";
  const rowsBySection = useMemo(() => {
    const grouped = new Map<BuyLogSectionId, LootBuyLogRecord[]>(
      sections.map((section) => [section.id, []])
    );

    rows.forEach((row) => {
      const query = search.trim().toLowerCase();
      const digits = query.replace(/\D/g, "");
      if (query && !row.customer_name?.toLowerCase().includes(query) &&
        !(digits && row.customer_phone?.replace(/\D/g, "").includes(digits))) return;
      if (typeFilter && row.buy_type !== typeFilter) return;
      const date = (row.transaction_date || row.submitted_at).slice(0, 10);
      if ((dateFrom && date < dateFrom) || (dateTo && date > dateTo)) return;
      const submitted = new Date(row.submitted_at);
      const time = `${String(submitted.getHours()).padStart(2, "0")}:${String(submitted.getMinutes()).padStart(2, "0")}`;
      if ((timeFrom && time < timeFrom) || (timeTo && time > timeTo)) return;
      grouped.get(getSectionId(row))?.push(row);
    });

    return grouped;
  }, [rows, search, typeFilter, dateFrom, dateTo, timeFrom, timeTo]);

  const loadRows = async () => {
    setLoading(true);
    setError(null);

    try {
      const nextRows = await fetchLootBuyLog();
      setRows(nextRows);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load the buy log."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const loadInitialRows = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextRows = await fetchLootBuyLog();
        if (isMounted) setRows(nextRows);
      } catch (loadError) {
        if (isMounted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load the buy log."
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadInitialRows();

    return () => {
      isMounted = false;
    };
  }, []);

  const openEditDialog = (row: LootBuyLogRecord) => {
    setEditRow(row);
  };

  const startBuy = async (row: LootBuyLogRecord) => {
    if (startingId || getSectionId(row) !== "needs_pricing") return;
    setStartingId(row.id); setError(null);
    try {
      await assignLootBuyForPricing(row, { staff_profile_id: profile?.staff_profile_id ?? null, actor_label: profile?.display_name || profile?.contact || null });
      const started = await fetchLootBuyLogRecord(row.id);
      setRows((previous) => previous.map((existing) => existing.id === started.id ? started : existing));
      if (getSectionId(started) === "in_progress") setEditRow(started);
    } catch (cause) {
      await loadRows();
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
          <Paper sx={{ p: { xs: 2, md: 3 } }}>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              alignItems={{ xs: "stretch", md: "center" }}
              justifyContent="space-between"
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <ListAltIcon color="primary" sx={{ fontSize: 36 }} />
                <Box>
                  <Typography variant="h1">{sectionId ? sections.find((section) => section.id === sectionId)?.title : completedOnly ? "Completed" : "All Buys"}</Typography>
                  <Typography color="text.secondary">
                    {completedOnly ? "Review completed purchases and transaction details." : "Review customer buys and prioritize the next pickup."}
                  </Typography>
                </Box>
              </Stack>

              <Chip label={`${visibleSections.reduce((count, section) => count + (rowsBySection.get(section.id)?.length ?? 0), 0)} buys`} color="primary" variant="outlined" />
            </Stack>
          </Paper>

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
            <TextField label="Search name or phone" value={search} onChange={(event) => setSearch(event.target.value)} fullWidth />
            <TextField select label="Buy type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} sx={{ minWidth: 180 }}>
              <MenuItem value="">All types</MenuItem>
              {[...new Set(rows.map((row) => row.buy_type).filter(Boolean))].sort().map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
            </TextField>
            <TextField label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Submitted after" type="time" value={timeFrom} onChange={(event) => setTimeFrom(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Submitted before" type="time" value={timeTo} onChange={(event) => setTimeTo(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <Button onClick={() => { setSearch(""); setTypeFilter(""); setDateFrom(""); setDateTo(""); setTimeFrom(""); setTimeTo(""); }}>Clear</Button>
          </Stack>

          {error ? <Alert severity="error">{error}</Alert> : null}

          <Stack spacing={1.5}>
            {loading ? (
              <Paper>
                <Stack direction="row" spacing={2} alignItems="center" sx={{ p: 3 }}>
                <CircularProgress size={24} />
                <Typography>Loading buy log...</Typography>
                </Stack>
              </Paper>
            ) : rows.length === 0 ? (
              <Paper sx={{ p: 3 }}>
                <Typography fontWeight={800}>No buys found.</Typography>
                <Typography color="text.secondary">
                  New buy entries will show here once they are submitted.
                </Typography>
              </Paper>
            ) : (
              visibleSections.map((section) => {
                const sectionRows = sortRows(
                  rowsBySection.get(section.id) ?? [],
                  sectionSorts[section.id]
                );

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
                            <Typography fontWeight={900}>{section.title}</Typography>
                            <Chip
                              label={sectionRows.length}
                              size="small"
                              sx={
                                expandedSections[section.id] ||
                                sectionRows.length === 0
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
                          {sectionRows.map((row) => (
                            <LootBuyLogCard
                              key={row.id}
                              row={row}
                              status={section.title}
                              staffNames={row.accepted_by_staff_ids.map((id) => staff.find((person) => person.id === id)?.display_name || "Unknown staff").join(", ")}
                              showOffer={!isCardSupervisorView}
                              updatingContact={updatingContact}
                              onEdit={() => openEditDialog(row)}
                              onAddCash={() => setPaymentRow(row)}
                              onStart={() => void startBuy(row)}
                              starting={startingId === row.id}
                              startDisabled={Boolean(startingId)}
                              onContact={!["completed", "cancelled"].includes(section.id) ? async (status) => {
                                    setUpdatingContact(true); setError(null);
                                    try {
                                      await updateLootPickupWorkflow(row, { contact_status: status }, { action: "customer_contact_updated", description: `Contact status changed to ${getContactLabel(status)}`, actor_label: profile?.display_name });
                                      await loadRows();
                                    } catch (error) { setError(error instanceof Error ? error.message : "Unable to update contact status."); }
                                    finally { setUpdatingContact(false); }
                              } : undefined}
                            />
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
                              {sectionRows.map((row) => (
                                <TableRow
                                  key={row.id}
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
                              ))}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      )}
                    </AccordionDetails>
                  </Accordion>
                );
              })
            )}
          </Stack>
        </Stack>
      </Container>

      {paymentRow && <LootPaymentDialog buy={paymentRow} mode="prepare" actorLabel={profile?.display_name || 'Employee'} onClose={() => { setPaymentRow(null); void loadRows(); }} onComplete={() => { setPaymentRow(null); void loadRows(); }} />}
      <BuyEditDialog
        row={editRow}
        intakeStaffNames={editRow?.accepted_by_staff_ids.map((id) => staff.find((person) => person.id === id)?.display_name || 'Unknown account').join(', ')}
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

export function BuyEditDialog({
  row,
  intakeStaffNames,
  actorLabel,
  onClose,
  onSaved,
}: {
  row: LootBuyLogRecord | null;
  intakeStaffNames?: string;
  actorLabel: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [editForm, setEditForm] = useState<BuyEditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [completionRequested, setCompletionRequested] = useState(false);
  const [prepareAfterPricing, setPrepareAfterPricing] = useState(false);
  const [fundingBuy, setFundingBuy] = useState<LootBuyLogRecord | null>(null);
  const [paymentContainer, setPaymentContainer] = useState<HTMLDivElement | null>(null);
  const [categories, setCategories] = useState<LootBuyCategoryRecord[]>([]);
  const [categoryError, setCategoryError] = useState('');
  useEffect(() => {
    if (!row) return;
    let active = true;
    fetchLootBuyCategories().then((result) => { if (active) { setCategories(result); setCategoryError(''); } })
      .catch(() => { if (active) setCategoryError('Unable to load buy types. Reopen this buy to try again.'); });
    return () => { active = false; };
  }, [row]);
  const working = Boolean(row && getSectionId(row) === "in_progress");
  const closed = Boolean(row && ['completed','cancelled'].includes(getSectionId(row)));
  const editChangeSummary = useMemo(
    () => (row && editForm ? getChangeSummary(row, editForm) : []),
    [editForm, row]
  );
  const isEditDirty = useMemo(() => {
    if (!row || !editForm) return false;

    return !areFormsEqual(createEditForm(row), editForm);
  }, [editForm, row]);

  useEffect(() => {
    setCompletionRequested(false);
    if (!row) {
      setEditForm(null);
      setSaveError(null);
      setDiscardConfirmOpen(false);
      setSaveConfirmOpen(false);
      setSaving(false);
      return;
    }

    setEditForm(createEditForm(row));
    setSaveError(null);
    setDiscardConfirmOpen(false);
    setSaveConfirmOpen(false);
    setSaving(false);
  }, [row]);

  const closeImmediately = () => {
    setEditForm(null);
    setSaveError(null);
    setDiscardConfirmOpen(false);
    setSaveConfirmOpen(false);
    onClose();
  };

  const requestClose = () => {
    if (saving) return;

    if (isEditDirty) {
      setDiscardConfirmOpen(true);
      return;
    }

    closeImmediately();
  };

  const updateEditForm = <Key extends keyof BuyEditForm>(
    key: Key,
    value: BuyEditForm[Key]
  ) => {
    setEditForm((previous) =>
      previous ? { ...previous, [key]: value } : previous
    );
  };

  const requestSaveEdit = (completePricing = false, preparePayment = false) => {
    if (!row || !editForm || saving) return;
    if (!isValidBuyItemCount(editForm.number_of_items) || editForm.container.trim().length > 200) {
      setSaveError('Enter a positive whole number of items and a container description of 200 characters or fewer.');
      return;
    }
    if (!editForm.buy_type.trim()) {
      setSaveError('Select at least one buy type.');
      return;
    }

    if (completePricing && (!working || toNumber(editForm.appraised_value) + toNumber(editForm.bulk_appraised_value) <= 0 || toNumber(editForm.cash_offer) + toNumber(editForm.bulk_cash_offer) <= 0)) {
      setSaveError("Enter market value and offer totals before completing pricing.");
      return;
    }
    if (!completePricing && editChangeSummary.length === 0) {
      setSaveError("Make at least one change before saving this buy.");
      return;
    }

    setSaveError(null);
    setCompletionRequested(completePricing);
    setPrepareAfterPricing(preparePayment);
    setSaveConfirmOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!row || !editForm) return;

    setSaving(true);
    setSaveError(null);

    try {
      await updateLootBuyTransactionWithEvent(row, {
        customer_name: editForm.customer_name,
        customer_phone: editForm.customer_phone || null,
        transaction_date: editForm.transaction_date,
        buy_type: editForm.buy_type,
        number_of_items: editForm.number_of_items.trim() ? Number(editForm.number_of_items) : null,
        container: editForm.container.trim() || null,
        ...(JSON.stringify(editForm.buy_items) !== JSON.stringify(row.buy_items || []) ? { buy_items: editForm.buy_items } : {}),
        appraised_value: toNumber(editForm.appraised_value),
        cash_offer: toNumber(editForm.cash_offer),
        bulk_appraised_value: toNumber(editForm.bulk_appraised_value),
        bulk_cash_offer: toNumber(editForm.bulk_cash_offer),
        notes: editForm.notes || null,
        is_in_progress: completionRequested ? false : editForm.is_in_progress,
        cash_ready: completionRequested ? false : editForm.cash_ready,
        contact_status: editForm.contact_status,
        customer_decision: completionRequested ? null : editForm.customer_decision || null,
        edit_reason: completionRequested ? "Pricing completed; ready for cash/check" : working ? "Buy progress updated" : editForm.edit_reason,
        ...(completionRequested ? { complete_pricing: true } : {}),
        actor_label: actorLabel,
      });
      setSaveConfirmOpen(false);
      if (completionRequested && prepareAfterPricing) setFundingBuy(await fetchLootBuyLogRecord(row.id));
      else await onSaved();
    } catch (saveFailure) {
      setSaveError(
        saveFailure instanceof Error
          ? saveFailure.message
          : working ? "Unable to save buy progress." : "Unable to save the buy edit."
      );
      setSaveConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog fullScreen open={Boolean(row && editForm)} onClose={requestClose}>
        <AppBar sx={{ position: "sticky", top: 0, zIndex: 1 }}>
          <Toolbar sx={{ flexWrap: { xs: "wrap", sm: "nowrap" }, gap: 0.5, py: { xs: 1, sm: 0 } }}>
            <Button
              color="inherit"
              startIcon={<CloseIcon />}
              onClick={requestClose}
              disabled={saving}
            >
              Close
            </Button>
            <Box sx={{ flex: 1, minWidth: 0, px: { xs: 0, sm: 2 }, flexBasis: { xs: "100%", sm: "auto" }, order: { xs: 3, sm: 0 } }}>
              <Typography variant="h6" component="div" noWrap>
                {working ? "Buy in Progress" : closed ? `${row && getSectionId(row) === 'cancelled' ? 'Cancelled' : 'Completed'} Buy` : "Edit Buy"}
              </Typography>
              <Typography variant="body2" noWrap sx={{ color: "rgba(255,255,255,0.7)" }}>
                {row?.customer_name || "Customer buy"}
              </Typography>
            </Box>
            {!working && <Button
              color="inherit"
              startIcon={<SaveIcon />}
              onClick={() => requestSaveEdit()}
              sx={{ ml: { xs: "auto", sm: 0 } }}
              disabled={saving || !editForm || closed}
            >
              {saving ? "Saving..." : "Save Edit"}
            </Button>}
          </Toolbar>
        </AppBar>

        {editForm ? (
          <Container maxWidth="lg" sx={{ py: { xs: 2.5, md: 4 } }}>
            <Stack spacing={3}>
              <Paper sx={{ p: { xs: 2, md: 3 } }}>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="h1">{working ? "Buy in Progress" : closed ? `${row && getSectionId(row) === 'cancelled' ? 'Cancelled' : 'Completed'} Buy` : "Edit Buy Transaction"}</Typography>
                    <Typography color="text.secondary" sx={{ mt: 1 }}>Entered by: {intakeStaffNames || 'Not recorded'}</Typography>
                    <Typography color="text.secondary">
                      {closed ? 'Reopen this buy to make changes. Its payment history will remain intact.' : working ? "Update pricing, notes, and progress for this buy. Changes are saved to the activity log." : "Changes are saved to the activity log. An edit reason is optional."}
                    </Typography>
                  </Box>

                  {saveError ? <Alert severity="error">{saveError}</Alert> : null}
                  {row ? <LootBuyPhotos transactionId={row.id} legacyPhotos={row.photo_urls} /> : null}
                  {row && <BuyWorkflowActions buy={row} intakeStaffNames={intakeStaffNames} disabled={saving || isEditDirty} onChanged={onSaved} showPricingShortcut={false} paymentContainer={paymentContainer} />}

                  {!working && !closed && <TextField
                    label="Reason for editing (optional)"
                    value={editForm.edit_reason}
                    onChange={(event) =>
                      updateEditForm("edit_reason", event.target.value)
                    }
                    multiline
                    minRows={2}
                    helperText="Example: Corrected customer phone number entered during intake."
                    fullWidth
                  />}
                </Stack>
              </Paper>

              <Paper sx={{ p: { xs: 2, md: 3 } }}>
                <Stack spacing={2}>
                  <Typography variant="h2">Customer</Typography>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <TextField
                      label="Customer name"
                      disabled={closed || saving}
                      value={editForm.customer_name}
                      onChange={(event) =>
                        updateEditForm("customer_name", event.target.value)
                      }
                      fullWidth
                    />
                    <TextField
                      label="Phone"
                      disabled={closed || saving}
                      type="tel"
                      value={formatPhone(editForm.customer_phone)}
                      onChange={(event) =>
                        updateEditForm("customer_phone", cleanPhone(event.target.value))
                      }
                      fullWidth
                    />
                  </Stack>
                </Stack>
              </Paper>

              <Paper sx={{ p: { xs: 2, md: 3 } }}>
                <Stack spacing={2}>
                  <Typography variant="h2">Buy Details</Typography>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <TextField
                      label="Transaction date"
                      disabled={closed || saving}
                      type="date"
                      value={editForm.transaction_date}
                      onChange={(event) =>
                        updateEditForm("transaction_date", event.target.value)
                      }
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                    />
                    <BuyTypeSelect categories={categories}
                      value={editForm.buy_items.map((item) => `${item.category_id}:${item.format}`)}
                      legacyLabel={editForm.buy_items.length ? '' : editForm.buy_type}
                      disabled={closed || saving || Boolean(categoryError)}
                      onChange={(values) => {
                        const selected = buyTypeOptions(categories).filter((option) => values.includes(option.value));
                        setEditForm((previous) => previous ? { ...previous,
                          buy_type: selected.map((option) => option.label).join(', '),
                          buy_items: selected.map(({ category_id, format }) => ({ category_id, format })),
                        } : previous);
                      }} />
                  </Stack>
                  {categoryError && <Alert severity="error">{categoryError}</Alert>}
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                    <TextField label="Number of items" type="number" value={editForm.number_of_items} disabled={closed || saving}
                      onChange={(event) => updateEditForm('number_of_items',event.target.value)}
                      error={!isValidBuyItemCount(editForm.number_of_items)}
                      helperText={!isValidBuyItemCount(editForm.number_of_items) ? 'Enter a whole number greater than zero.' : 'Total items accepted at intake, including singles and sealed products.'}
                      slotProps={{ htmlInput: { min: 1, max: 2147483647, step: 1 } }} fullWidth />
                    <TextField label="Container" value={editForm.container} disabled={closed || saving}
                      onChange={(event) => updateEditForm('container',event.target.value)}
                      slotProps={{ htmlInput: { maxLength: 200 } }} helperText="The container the customer dropped off." fullWidth />
                  </Stack>

                  <BuyOfferFields key={row?.id} disabled={closed || saving}
                    values={{ singlesMarket: editForm.appraised_value, singlesOffer: editForm.cash_offer, bulkMarket: editForm.bulk_appraised_value, bulkOffer: editForm.bulk_cash_offer }}
                    onChange={(values) => setEditForm((previous) => previous ? { ...previous, appraised_value: values.singlesMarket, cash_offer: values.singlesOffer, bulk_appraised_value: values.bulkMarket, bulk_cash_offer: values.bulkOffer } : previous)} />

                  <div ref={setPaymentContainer} />
                  <TextField
                    label="Notes"
                    disabled={closed || saving}
                    value={editForm.notes}
                    onChange={(event) => updateEditForm("notes", event.target.value)}
                    multiline
                    minRows={3}
                    fullWidth
                  />
                </Stack>
              </Paper>

              {working && <Stack role="group" aria-label="Pricing actions" direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Button fullWidth variant="outlined" startIcon={<SaveIcon />} disabled={saving} onClick={() => requestSaveEdit()}>{saving ? 'Saving...' : 'Save Progress'}</Button>
                <Button fullWidth variant="contained" startIcon={<CheckCircleIcon />} disabled={saving} onClick={() => requestSaveEdit(true)}>Pricing Complete - Ready for Cash</Button>
              </Stack>}
              {working && <Button fullWidth variant="outlined" disabled={saving} onClick={() => requestSaveEdit(true, true)}>Finish Pricing & Prepare Payment</Button>}
            </Stack>
          </Container>
        ) : null}
      </Dialog>

      {fundingBuy && <LootPaymentDialog buy={fundingBuy} mode="prepare" actorLabel={actorLabel || 'Employee'} onClose={() => { setFundingBuy(null); void onSaved(); }} onComplete={() => { setFundingBuy(null); void onSaved(); }} />}
      <Dialog
        open={discardConfirmOpen}
        onClose={() => setDiscardConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Discard changes?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            {working ? "This buy has unsaved progress. Closing now will discard those changes." : "This buy has unsaved edits. Closing now will discard those changes."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDiscardConfirmOpen(false)}>{working ? "Keep Working" : "Keep Editing"}</Button>
          <Button color="error" variant="contained" onClick={closeImmediately}>
            Discard Changes
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={saveConfirmOpen}
        onClose={() => {
          if (!saving) setSaveConfirmOpen(false);
        }}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>{completionRequested ? "Complete pricing and send to cash?" : working ? "Confirm buy progress" : "Confirm buy edit"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Alert severity={working ? "info" : "warning"}>
              {completionRequested ? "Save the current pricing and move this buy to Needs Cash / Check. Cash will still need to be prepared." : working ? "This will save your progress and record the changes in the activity log." : "This will edit the buy transaction and record the changes in the activity log."}
            </Alert>

            {!working && <Box>
              <Typography fontWeight={800}>Reason</Typography>
              <Typography color="text.secondary">
                {editForm?.edit_reason.trim() || "No reason provided"}
              </Typography>
            </Box>}

            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Changes
              </Typography>
              <TableContainer component={Paper} variant="outlined">
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Field</TableCell>
                      <TableCell>Before</TableCell>
                      <TableCell>After</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {completionRequested && <TableRow><TableCell>Stage</TableCell><TableCell>In Progress</TableCell><TableCell>Needs Cash / Check</TableCell></TableRow>}
                    {editChangeSummary.map((change) => (
                      <TableRow key={change.field}>
                        <TableCell sx={{ fontWeight: 800 }}>
                          {change.field}
                        </TableCell>
                        <TableCell>{change.before}</TableCell>
                        <TableCell>{change.after}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSaveConfirmOpen(false)} disabled={saving}>
            {working ? "Keep Working" : "Keep Editing"}
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveEdit}
            disabled={saving}
            startIcon={<SaveIcon />}
          >
            {saving ? "Saving..." : completionRequested ? "Complete Pricing" : "Confirm and Save"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
