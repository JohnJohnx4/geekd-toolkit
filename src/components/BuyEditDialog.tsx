import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CloseIcon from "@mui/icons-material/Close";
import SaveIcon from "@mui/icons-material/Save";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Toolbar,
  Typography
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import type { BuyEditForm } from '../forms/buyEditForm';
import { areFormsEqual, createEditForm, getChangeSummary, validateBuyEdit, createBuyEditPayload } from '../forms/buyEditForm';
import {
  fetchLootBuyCategories,
  fetchLootBuyLogRecord,
  updateLootBuyTransactionWithEvent,
  type LootBuyCategoryRecord,
  type LootBuyLogRecord
} from "../pages/reservationSupabase";
import { cleanPhone, formatPhone } from '../utils/buyFormatting';
import { isValidBuyItemCount } from '../utils/buyItemCount';
import { getBuyStage as getSectionId } from "../utils/buyStages";
import { buyTypeOptions } from "../utils/buyTypes";
import { BuyOfferFields } from "./BuyOfferFields";
import { BuyTypeSelect } from "./BuyTypeSelect";
import { BuyWorkflowActions } from "./BuyWorkflowActions";
import { LootBuyPhotos } from "./LootBuyPhotos";
import LootPaymentDialog from "./LootPaymentDialog";
import { BuyPricingCalculator } from './BuyPricingCalculator';
import { fetchBuyPricingWorksheet } from '../services/supabase/buyPricing';
import { pricingWorksheetTotals, type SavedBuyPricingWorksheet, type BuyPricingWorksheet } from '../forms/buyPricingWorksheet';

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
  const [pricingFinished, setPricingFinished] = useState(false);
  const [paymentContainer, setPaymentContainer] = useState<HTMLDivElement | null>(null);
  const [categories, setCategories] = useState<LootBuyCategoryRecord[]>([]);
  const [categoryError, setCategoryError] = useState('');
  const [worksheet, setWorksheet] = useState<SavedBuyPricingWorksheet | null>(null);
  const [worksheetBaseline, setWorksheetBaseline] = useState('null');
  const [worksheetReady, setWorksheetReady] = useState(false);
  const [worksheetError, setWorksheetError] = useState('');
  useEffect(() => {
    setWorksheet(null); setWorksheetBaseline('null'); setWorksheetReady(false); setWorksheetError('');
    if (!row) return;
    let active = true;
    fetchBuyPricingWorksheet(row.id).then(value => { if (active) { setWorksheet(value); setWorksheetBaseline(JSON.stringify(value)); setWorksheetReady(true); } }).catch(() => { if (active) setWorksheetError('Unable to load the saved card calculator. Close and reopen this buy before saving.'); });
    return () => { active = false; };
  }, [row]);
  const worksheetDirty = JSON.stringify(worksheet) !== worksheetBaseline;
  useEffect(() => {
    if (!row) return;
    let active = true;
    fetchLootBuyCategories().then((result) => { if (active) { setCategories(result); setCategoryError(''); } })
      .catch(() => { if (active) setCategoryError('Unable to load buy types. Reopen this buy to try again.'); });
    return () => { active = false; };
  }, [row]);
  const working = Boolean(row && getSectionId(row) === "in_progress");
  const closed = Boolean(row && ['completed', 'cancelled'].includes(getSectionId(row)));
  const editChangeSummary = useMemo(
    () => (row && editForm ? getChangeSummary(row, editForm) : []),
    [editForm, row]
  );
  const isEditDirty = useMemo(() => {
    if (!row || !editForm) return false;

    return worksheetDirty || !areFormsEqual(createEditForm(row), editForm);
  }, [editForm, row, worksheetDirty]);
  const changeWorksheet = (values: BuyPricingWorksheet) => {
    setWorksheet({ ...values, revision: worksheet?.revision || 0 });
    const totals = pricingWorksheetTotals(values);
    setEditForm(previous => {
      if (!previous) return previous;
      const offer = (market: string, cash: string, total: number | null) => {
        const rate = Number(market) > 0 ? Number(cash) / Number(market) : 0.6;
        return total === null ? cash : (Math.round(total * rate) / 100).toFixed(2);
      };
      return { ...previous,
        appraised_value: totals.singles === null ? previous.appraised_value : (totals.singles / 100).toFixed(2),
        bulk_appraised_value: totals.bulk === null ? previous.bulk_appraised_value : (totals.bulk / 100).toFixed(2),
        cash_offer: offer(previous.appraised_value,previous.cash_offer,totals.singles),
        bulk_cash_offer: offer(previous.bulk_appraised_value,previous.bulk_cash_offer,totals.bulk),
      };
    });
  };

  useEffect(() => {
    setCompletionRequested(false);
    setPricingFinished(false);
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
    if (!worksheetReady) { setSaveError('Wait for the saved card calculator to load before saving.'); return; }
    if (worksheet) {
      const totals = pricingWorksheetTotals(worksheet);
      if (totals.singles === null || totals.bulk === null) { setSaveError('Complete the quantity and price on every calculator row before saving.'); return; }
    }
    const validationError = validateBuyEdit(editForm, {
      completePricing, working, hasChanges: editChangeSummary.length > 0 || worksheetDirty,
    });
    if (validationError) {
      setSaveError(validationError);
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
      await updateLootBuyTransactionWithEvent(row, { ...createBuyEditPayload(row, editForm, {
        completePricing: completionRequested, working, actorLabel,
      }), ...(working && worksheet ? { pricing_worksheet: { singles: worksheet.singles, bulk: worksheet.bulk }, pricing_revision: worksheet.revision } : {}) });
      setSaveConfirmOpen(false);
      if (completionRequested && prepareAfterPricing) setFundingBuy(await fetchLootBuyLogRecord(row.id));
      else if (completionRequested) setPricingFinished(true);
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
              <Typography variant="body2" noWrap sx={{ color: "text.secondary" }}>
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
                  {worksheetError && <Alert severity="error">{worksheetError}</Alert>}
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
                        setEditForm((previous) => previous ? {
                          ...previous,
                          buy_type: selected.map((option) => option.label).join(', '),
                          buy_items: selected.map(({ category_id, format }) => ({ category_id, format })),
                        } : previous);
                      }} />
                  </Stack>
                  {categoryError && <Alert severity="error">{categoryError}</Alert>}
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                    <TextField label="Number of items" type="number" value={editForm.number_of_items} disabled={closed || saving}
                      onChange={(event) => updateEditForm('number_of_items', event.target.value)}
                      error={!isValidBuyItemCount(editForm.number_of_items)}
                      helperText={!isValidBuyItemCount(editForm.number_of_items) ? 'Enter a whole number greater than zero.' : 'Total items accepted at intake, including singles and sealed products.'}
                      slotProps={{ htmlInput: { min: 1, max: 2147483647, step: 1 } }} fullWidth />
                    <TextField label="Container" value={editForm.container} disabled={closed || saving}
                      onChange={(event) => updateEditForm('container', event.target.value)}
                      slotProps={{ htmlInput: { maxLength: 200 } }} helperText="The container the customer dropped off." fullWidth />
                  </Stack>

                  {worksheet ? <BuyPricingCalculator value={worksheet} onChange={changeWorksheet} disabled={saving || !working} /> : working && <Button variant="outlined" disabled={!worksheetReady || saving} onClick={() => changeWorksheet({
                    singles: Number(editForm.appraised_value) > 0 ? [{ id: crypto.randomUUID(), name: 'Previously priced singles', quantity: '1', unit_price: editForm.appraised_value }] : [],
                    bulk: Number(editForm.bulk_appraised_value) > 0 ? [{ id: crypto.randomUUID(), name: 'Previously priced bulk', quantity: '1', unit_price: editForm.bulk_appraised_value }] : [],
                  })}>Enable saved card calculator</Button>}
                  <BuyOfferFields key={row?.id} disabled={closed || saving} marketReadOnly={Boolean(worksheet)}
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
      <Dialog open={pricingFinished} fullWidth maxWidth="sm" onClose={() => { if (!saving) { setPricingFinished(false); void onSaved(); } }}>
        <DialogTitle>Pricing complete</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 2 }}>
          {saveError && <Alert severity="error">{saveError}</Alert>}
          <Alert severity="success">This buy is now in Needs Cash / Check.</Alert>
          <Typography>Prepare the payment now, or return to your in-progress buys.</Typography>
        </Stack></DialogContent>
        <DialogActions><Button disabled={saving} onClick={() => { setPricingFinished(false); void onSaved(); }}>Return to queue</Button><Button variant="contained" disabled={saving || !row} onClick={async () => {
          if (!row) return;
          setSaving(true); setSaveError(null);
          try { const updated = await fetchLootBuyLogRecord(row.id); setPricingFinished(false); setFundingBuy(updated); } catch (cause) { setSaveError(cause instanceof Error ? cause.message : 'Unable to load payment details.'); } finally { setSaving(false); }
        }}>Prepare cash / check</Button></DialogActions>
      </Dialog>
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
