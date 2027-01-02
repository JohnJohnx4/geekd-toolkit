import {getHeaders,requestJson} from '../services/supabase/client';
import { BuyReviewRules, cardPriceError, useBuyLimits } from './BuyReviewRules';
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
import { recordBuyContact } from '../services/supabase/buyWorkflow';
import { counterError } from "../services/supabase/counter";
import { cleanPhone, formatPhone, formatMoney } from '../utils/buyFormatting';
import { isValidBuyItemCount } from '../utils/buyItemCount';
import { getBuyStage as getSectionId } from "../utils/buyStages";
import { buyEditTypeOptions } from "../utils/buyTypes";
import { BuyOfferFields } from "./BuyOfferFields";
import { BuyTypeSelect } from "./BuyTypeSelect";
import { BuyWorkflowActions } from "./BuyWorkflowActions";
import { LootBuyPhotos } from "./LootBuyPhotos";
import LootPaymentDialog from "./LootPaymentDialog";

function InspectionPhotos({id,legacy}:{id:string;legacy:boolean}){
  const [images,setImages]=useState<string[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function load(){
    setBusy(true);setError(false);
    try{
      const result=await requestJson<string[]>('rpc/review_legacy_buy_photos',{
        method:'POST',headers:getHeaders(),body:JSON.stringify({p_buy_id:id}),
      });
      setImages(result);
    }catch{setError(true);}
    finally{setBusy(false);}
  }
  return <>
    <LootBuyPhotos transactionId={id} legacyPhotos={images ?? []}/>
    {legacy && !images && <Button variant="outlined" disabled={busy} onClick={()=>void load()}>Load public photos from Base44</Button>}
    {images?.length===0&&<Typography variant="body2">No public legacy photos available.</Typography>}
    {error&&<Alert severity="warning">Could not load historical photo references.</Alert>}
  </>;
}

export function BuyEditDialog({
  row,
  intakeStaffNames,
  canReviewLegacyPhotos = false,
  actorLabel,
  onClose,
  onSaved,
}: {
  row: LootBuyLogRecord | null;
  intakeStaffNames?: string;
  canReviewLegacyPhotos?: boolean;
  actorLabel: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const limits = useBuyLimits(row?.id);
  const [managerChecked, setManagerChecked] = useState(false);
  const [editForm, setEditForm] = useState<BuyEditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [completionRequested, setCompletionRequested] = useState(false);
  const [payment, setPayment] = useState<{ buy: LootBuyLogRecord; mode: 'prepare' | 'complete' } | null>(null);
  const [nextStep, setNextStep] = useState<'loading' | 'in_person' | 'unavailable' | null>(null);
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
  const closed = Boolean(row && ['completed', 'cancelled'].includes(getSectionId(row)));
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
    setPayment(null);
    setNextStep(null);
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

  const requestSaveEdit = (completePricing = false) => {
    if (!row || !editForm || saving) return;
    if (!limits) { setSaveError('Approval rules unavailable. Reopen this buy to retry.'); return; }
    const validationError = cardPriceError(limits, Number(editForm.appraised_value), editForm.highest_card_price, completePricing || (!working && !!row.pricing_completed_at)) || validateBuyEdit(editForm, {
      completePricing, working, hasChanges: editChangeSummary.length > 0,
    });
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    setSaveError(null);
    setManagerChecked(false);
    setCompletionRequested(completePricing);
    setSaveConfirmOpen(true);
  };

  const leavePayment = () => {
    setPayment(null);
    setNextStep(null);
    void onSaved();
  };

  // Never resubmit the previous transaction when refreshing after a successful write.
  const continueBuy = async (id: string, mode: 'prepare' | 'contact' | 'complete') => {
    setPayment(null);
    setNextStep('loading');
    try {
      const buy = await fetchLootBuyLogRecord(id);
      const stage = getSectionId(buy);
      setNextStep(null);
      if (mode === 'contact') {
        if (stage === 'ready_for_pickup') setNextStep('in_person');
        else leavePayment();
      } else if (mode === 'prepare' ? stage === 'needs_payment' : stage === 'ready_for_pickup' && buy.contact_status === 'contacted_awaiting_pickup') {
        setPayment({ buy, mode });
      } else leavePayment();
    } catch {
      setNextStep('unavailable');
    }
  };

  const handleSaveEdit = async (preparePayment = false) => {
    if (!row || !editForm) return;

    setSaving(true);
    setSaveError(null);

    try {
      await updateLootBuyTransactionWithEvent(row, createBuyEditPayload(row, editForm, {
        completePricing: completionRequested, working, actorLabel, managerChecked,
      }));
      setSaveConfirmOpen(false);
      if (completionRequested && preparePayment) await continueBuy(row.id,'prepare');
      else await onSaved();
    } catch (saveFailure) {
      setSaveError(counterError(saveFailure, "Unable to save this buy. Check your connection."));
      setSaveConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const payout = editForm ? (Math.round(Number(editForm.cash_offer)*100) + Math.round(Number(editForm.bulk_cash_offer)*100))/100 : 0;
  const cardReview = !!row?.card_review_note || !!(limits && editForm?.highest_card_price && Number(editForm.highest_card_price)>=limits.card);
  const payoutReview = !!limits && payout >= limits.payout;
  const confirmManager = completionRequested && (cardReview || payoutReview) && !managerChecked;
  return (
    <>
      <Dialog fullScreen open={Boolean(row && editForm)} onClose={requestClose} aria-labelledby="buy-title">
        <AppBar position="static" sx={{ '& .MuiToolbar-root':{minHeight:64} }}>
          <Toolbar sx={{ gap: 1.5, py: 1 }}>
            <Button startIcon={<CloseIcon />} onClick={requestClose} disabled={saving} sx={{px:1}}>Close</Button>
            <Box sx={{flex:1,minWidth:0}}>
              <Typography id="buy-title" component="h1" variant="h6">
                {working ? "Buy in Progress" : closed ? `${row && getSectionId(row) === 'cancelled' ? 'Cancelled' : 'Completed'} Buy` : "Edit Buy"}
              </Typography>
              <Typography color="text.secondary" variant="body2" noWrap>{row?.customer_name}</Typography>
            </Box>
            {working ? <Box sx={{textAlign:'right'}}>
              <Typography variant="caption" color="text.secondary">Total offer</Typography>
              <Typography variant="h3" sx={{fontVariantNumeric:'tabular-nums'}}>{formatMoney(payout)}</Typography>
            </Box> : <Button variant="contained" startIcon={<SaveIcon />} onClick={()=>requestSaveEdit()} disabled={saving || closed || !isEditDirty}>
              {saving?'Saving...':'Save Edit'}
            </Button>}
          </Toolbar>
        </AppBar>
        {saveError && <Alert severity="error">{saveError}</Alert>}
        {editForm && row && <DialogContent sx={{bgcolor:'background.default'}}>
          <Container maxWidth="xl" disableGutters>
            <Box sx={{display:'grid', gridTemplateColumns:{xs:'minmax(0,1fr)',lg:'minmax(0,1fr) 356px'}, alignItems:'start', gap:2.5}}>
              <Stack spacing={2.5} sx={{minWidth:0}}>
                <Box sx={{px:0.25}}>
                  <Typography variant="h2" sx={{overflowWrap:'anywhere'}}>{row.customer_name}</Typography>
                  <Typography color="text.secondary" sx={{overflowWrap:'anywhere'}}>
                    {[row.buy_type,row.number_of_items && row.number_of_items+' items',row.container,formatPhone(row.customer_phone)].filter(Boolean).join(' / ')}
                  </Typography>
                </Box>
                <Paper sx={{p:{xs:2,sm:2.5}}}>
                  <Stack spacing={2}>
                  <BuyOfferFields rates={categories.filter(game => game.is_active && game.is_buying && game.slug !== 'sealed-product')}
                    key={row?.id} disabled={closed || row.payment_review || saving}
                    values={{ singlesMarket: editForm.appraised_value, singlesOffer: editForm.cash_offer, bulkMarket: editForm.bulk_appraised_value, bulkOffer: editForm.bulk_cash_offer, bulkLots: editForm.bulk_lots }}
                    onChange={(values) => setEditForm((previous) => previous ? { ...previous, appraised_value: values.singlesMarket, cash_offer: values.singlesOffer, bulk_appraised_value: values.bulkMarket, bulk_cash_offer: values.bulkOffer, bulk_lots: values.bulkLots } : previous)} />

                  {Number(editForm.cash_offer)+Number(editForm.bulk_cash_offer)>Number(editForm.appraised_value)+Number(editForm.bulk_appraised_value) &&
                    <Alert severity="warning">This offer exceeds the market total. Check the prices before continuing.</Alert>}
                  {row.card_review_note && <Alert severity="info">Manager review: {row.card_review_note}</Alert>}
                  {!closed && <BuyReviewRules limits={limits} market={Number(editForm.appraised_value)} price={editForm.highest_card_price}
                    onChange={value=>{setSaveError(null); updateEditForm('highest_card_price',value);}} disabled={saving} />}
                  <div ref={setPaymentContainer} />
                  <TextField
                    label="Notes"
                    disabled={closed || row.payment_review || saving}
                    value={editForm.notes}
                    onChange={(event) => updateEditForm("notes", event.target.value)}
                    multiline
                    minRows={2}
                    fullWidth
                  />

                  </Stack>
                </Paper>
                <Paper sx={{p:{xs:2,sm:2.5}}}>
                  <Stack spacing={2}>
                    <Typography variant="h3">Customer and intake details</Typography>
                    {closed && <Typography color="text.secondary">Reopen this buy to make changes. Its payment history will remain intact.</Typography>}
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField
                      label="Customer name"
                      disabled={closed || row.payment_review || saving}
                      value={editForm.customer_name}
                      onChange={(event) =>
                        updateEditForm("customer_name", event.target.value)
                      }
                      fullWidth
                    />
                    <TextField
                      label="Phone"
                      disabled={closed || row.payment_review || saving}
                      type="tel"
                      value={formatPhone(editForm.customer_phone)}
                      onChange={(event) =>
                        updateEditForm("customer_phone", cleanPhone(event.target.value))
                      }
                      fullWidth
                    />
                  </Stack>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField
                      label="Transaction date"
                      disabled={closed || row.payment_review || saving}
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
                      unrecordedGameIds={row.buy_items?.filter(item => item.format === 'unspecified').map(item => item.category_id)}
                      legacyLabel={editForm.buy_items.length ? '' : editForm.buy_type}
                      disabled={closed || row.payment_review || saving || Boolean(categoryError)}
                      onChange={(values) => {
                        const selected = buyEditTypeOptions(categories, values).filter((option) => values.includes(option.value));
                        setEditForm((previous) => previous ? {
                          ...previous,
                          buy_type: selected.map((option) => option.label).join(', '),
                          buy_items: selected.map(({ category_id, format }) => ({ category_id, format })),
                        } : previous);
                      }} />
                  </Stack>
                  {categoryError && <Alert severity="error">{categoryError}</Alert>}
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                    <TextField label="Number of items" type="number" value={editForm.number_of_items} disabled={closed || row.payment_review || saving}
                      onChange={(event) => updateEditForm('number_of_items', event.target.value)}
                      error={!isValidBuyItemCount(editForm.number_of_items)}
                      helperText={!isValidBuyItemCount(editForm.number_of_items) ? 'Enter a whole number greater than zero.' : 'Total items accepted at intake, including singles and sealed products.'}
                      slotProps={{ htmlInput: { min: 1, max: 2147483647, step: 1 } }} fullWidth />
                    <TextField label="Container" value={editForm.container} disabled={closed || row.payment_review || saving}
                      onChange={(event) => updateEditForm('container', event.target.value)}
                      slotProps={{ htmlInput: { maxLength: 200 } }} helperText="The container the customer dropped off." fullWidth />
                  </Stack>


                  {!working && !closed && !row.payment_review && <TextField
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
              </Stack>
              <Stack component="aside" spacing={2} sx={{minWidth:0,position:{lg:'sticky'},top:0}}>
                <Paper sx={{p:2}}>
                  <Stack spacing={2}>
                    <BuyWorkflowActions buy={row} intakeStaffNames={intakeStaffNames} disabled={saving || isEditDirty} onChanged={onSaved} showPricingShortcut={false} paymentContainer={paymentContainer} />
                    <InspectionPhotos key={row.id} id={row.id} legacy={canReviewLegacyPhotos && !!(row.legacy_accepted_by||row.legacy_supervisor)} />
                  </Stack>
                </Paper>
              </Stack>
            </Box>
          </Container>
        </DialogContent>}
        {working && <DialogActions role="group" aria-label="Pricing actions" sx={{p:{xs:1,sm:2},display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:'auto auto'}, justifyContent:{sm:'end'},'& > :not(style) ~ :not(style)':{ml:0},'& button':{px:{xs:1,sm:2}}}}>
          <Button variant="outlined" startIcon={<SaveIcon />} disabled={saving || !isEditDirty} onClick={()=>requestSaveEdit()}>{saving?'Saving...':'Save Progress'}</Button>
          <Button variant="contained" startIcon={<CheckCircleIcon />} disabled={saving} onClick={()=>requestSaveEdit(true)}>Finish pricing</Button>
        </DialogActions>}
      </Dialog>

      {payment && <LootPaymentDialog key={payment.mode} buy={payment.buy} mode={payment.mode}
        actorLabel={actorLabel || 'Employee'} onClose={leavePayment}
        onComplete={()=>{ if (payment.mode === 'prepare') void continueBuy(payment.buy.id,'contact'); else leavePayment(); }} />}
      <Dialog open={!!nextStep} maxWidth="xs" fullWidth onClose={()=>{ if (!saving && nextStep!=='loading') leavePayment(); }}>
        <DialogTitle>{nextStep==='in_person'?'Payment prepared':nextStep==='unavailable'?'Changes saved':'Updating buy...'}</DialogTitle>
        {nextStep==='in_person' && <DialogContent><Stack spacing={2} pt={2}>
          {saveError && <Alert severity="error">{saveError}</Alert>}
          <Typography>Have you discussed the offer with {row?.customer_name} in person?</Typography>
          <Typography color="text.secondary">Continuing records in-person contact. Confirm the actual handoff on the next screen.</Typography>
        </Stack></DialogContent>}
        {nextStep==='unavailable' && <DialogContent>The buy was saved, but the latest details could not load. Reopen the buy to continue.</DialogContent>}
        {nextStep!=='loading' && <DialogActions>
          <Button disabled={saving} onClick={leavePayment}>{nextStep==='in_person'?'Contact later':'Close'}</Button>
          {nextStep==='in_person' && <Button variant="contained" disabled={saving || !row} onClick={async()=>{
            if(!row) return;
            setSaving(true);setSaveError(null);
            try {
              await recordBuyContact(row.id,'in_person');
              await continueBuy(row.id,'complete');
            } catch (cause) {setSaveError(counterError(cause,'Unable to record contact.'));}
            finally {setSaving(false);}
          }}>Yes, continue to pickup</Button>}
        </DialogActions>}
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
        <DialogTitle>{confirmManager ? "Have you checked with a manager?" : completionRequested ? "Finish pricing?" : working ? "Confirm buy progress" : "Confirm buy edit"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {working && <Typography variant="h3">Total offer: {formatMoney(payout)}</Typography>}
            {(cardReview || payoutReview) && <Alert severity="warning">
              {cardReview && <div>{row?.card_review_note || 'Highest card: '+formatMoney(Number(editForm?.highest_card_price))}</div>}
              {payoutReview && <div>Payout meets the {formatMoney(limits!.payout)} approval threshold.</div>}
              A manager must still authorize payment in the app.
            </Alert>}
            <Alert severity={working ? "info" : "warning"}>
              {completionRequested ? "Prepare payment now or send this buy to Needs Cash / Check. Finishing pricing does not withdraw funds." : working ? "This will save your progress and record the changes in the activity log." : "This will edit the buy transaction and record the changes in the activity log."}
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
            {confirmManager ? "Not yet" : working ? "Keep Working" : "Keep Editing"}
          </Button>
          {confirmManager ? <Button variant="contained" onClick={()=>setManagerChecked(true)}>Yes, I checked</Button> : <>
          {completionRequested && <Button variant="outlined" disabled={saving} onClick={()=>void handleSaveEdit()}>Send to payment queue</Button>}
          <Button
            variant="contained"
            onClick={()=>void handleSaveEdit(completionRequested)}
            disabled={saving}
            startIcon={<SaveIcon />}
          >
            {saving ? "Saving..." : completionRequested ? "Prepare payment now" : "Confirm and Save"}
          </Button>
          </>}
        </DialogActions>
      </Dialog>
    </>
  );
}
