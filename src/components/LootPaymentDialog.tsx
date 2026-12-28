import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, FormControlLabel, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tab, Tabs, Typography } from "@mui/material";
import TextField from "./NumericTextField";
import { authorizeLootBuy, fetchBuyApprovalStatus, completeLootBuyPaymentPlan, fetchBuyPaymentSummary, prepareBuyPayment, saveAdjustedBuyPayment, type BuyApprovalStatus, type LootBuyLogRecord, type LootCheckEntryRecord } from "../pages/reservationSupabase";

import { cents, isBuyPaymentValid, type PaymentMethod } from '../forms/buyPaymentForm';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';

export default function LootPaymentDialog({ buy, actorLabel, onClose, onComplete, mode = 'complete' }: {
  buy: LootBuyLogRecord; actorLabel: string; onClose: () => void; onComplete: () => void; mode?: 'prepare' | 'complete';
}) {
  const [existing, setExisting] = useState<LootCheckEntryRecord[]>([]);
  const [checks, setChecks] = useState<Array<{ check_number: string; amount: string }>>([]);
  const [cash, setCash] = useState("");
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [loading, setLoading] = useState(true);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [approval, setApproval] = useState<BuyApprovalStatus | null>(null);
  const [approvalError, setApprovalError] = useState('');
  const [approvalRevision, setApprovalRevision] = useState(0);
  const [approvalMessage, setApprovalMessage] = useState("");
  const [preparedCash, setPreparedCash] = useState(0);
  const [handoverConfirmed, setHandoverConfirmed] = useState(false);
  const [reconciliationRequired, setReconciliationRequired] = useState(false);
  const [cashEdited, setCashEdited] = useState(false);
  const [cashReturnConfirmed, setCashReturnConfirmed] = useState(false);
  const savedOffer = Number(buy.total_cash_offer);
  useEffect(() => {
    let active = true;
    setApproval(null); setApprovalError(''); setApprovalMessage('');
    fetchBuyApprovalStatus(buy.id).then((status) => { if (active) setApproval(status); })
      .catch(() => { if (active) setApprovalError('Unable to check payout approval. Retry before preparing or completing payment.'); });
    return () => { active = false; };
  }, [buy, approvalRevision]);
  useEffect(() => {
    let active = true;
    setLoading(true); setPaymentsLoaded(false); setChecks([]); setHandoverConfirmed(false); setError(''); setCashEdited(false); setCashReturnConfirmed(false);
    fetchBuyPaymentSummary(buy.id).then((summary) => {
      if (!active) return;
      const entries = summary.checks;
      setReconciliationRequired(Boolean(summary.reconciliation_required));
      setExisting(entries);
      setPreparedCash(Number(summary.cash_amount));
      setPaymentsLoaded(true);
      const remainder = (cents(savedOffer) - entries.reduce((sum, entry) => sum + cents(entry.amount), 0) - cents(summary.cash_amount)) / 100;
      const nextCash = remainder < 500 ? Number(summary.cash_amount) + remainder : Number(summary.cash_amount);
      const hasChecks = entries.length > 0 || remainder >= 500;
      setCash(nextCash.toFixed(2));
      setChecks(remainder >= 500 ? [{ check_number: '', amount: remainder.toFixed(2) }] : []);
      setMethod(nextCash > 0 && hasChecks ? 'mixed' : hasChecks ? 'check' : 'cash');
    }).catch((error) => { if (active) setError(error instanceof Error ? error.message : "Unable to load payments."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buy.id, savedOffer]);
  const existingCheckCents = existing.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const changeMethod = (next: PaymentMethod) => {
    if ((next === 'cash' && existing.length > 0) || (next === 'check' && preparedCash > 0)) return;
    setMethod(next);
    setCashEdited(false); setCashReturnConfirmed(false); setHandoverConfirmed(false);
    const available = Math.max(0, cents(savedOffer) - existingCheckCents);
    if (next === 'cash') { setCash((available / 100).toFixed(2)); setChecks([]); }
    else if (next === 'check') {
      setCash('0');
      setChecks((entries) => available > 0 ? [{ check_number: entries[0]?.check_number || '', amount: (available / 100).toFixed(2) }] : []);
    } else {
      setCash(preparedCash.toFixed(2));
      const remainder = Math.max(0, available - cents(preparedCash));
      setChecks((entries) => remainder > 0 ? [{ check_number: entries[0]?.check_number || '', amount: (remainder / 100).toFixed(2) }] : []);
    }
  };
  const changeCash = (value: string) => {
    setCash(value);
    setCashEdited(true); setCashReturnConfirmed(false); setHandoverConfirmed(false);
  };
  const total = cents(cash) + existing.reduce((sum, entry) => sum + cents(entry.amount), 0) + checks.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const offer = cashEdited ? total / 100 : savedOffer;
  const adjustingPayment = cashEdited && (total !== cents(savedOffer) || Number(cash) < preparedCash);
  const cashToReturn = Math.max(0, cents(preparedCash) - cents(cash)) / 100;
  const additionalCash = Math.max(0, cents(cash) - cents(preparedCash)) / 100;
  const adjustedApprovalNeeded = Boolean(adjustingPayment && approval && (approval.review_note || offer >= Number(approval.threshold)));
  const approvalNeeded = !adjustingPayment && Boolean(approval?.required && !approval.approved);
  const valid = isBuyPaymentValid({
    approval, reconciliationRequired, paymentsLoaded, cash, preparedCash,
    existing, checks, method, mode, offer, handoverConfirmed, adjustPayout: adjustingPayment, cashReturnConfirmed,
  });
  return <Dialog open onClose={() => { if (!saving) onClose(); }} fullWidth maxWidth="sm">
    <DialogTitle>{mode === 'prepare' ? 'Prepare payment' : 'Complete pickup'}: {buy.customer_name}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
      <Typography>{adjustingPayment ? 'Adjusted payout' : 'Agreed payout'}: ${Number.isFinite(offer) ? offer.toFixed(2) : '0.00'}</Typography>
      {Number(buy.total_appraised_value) > 0 && <Typography variant="body2">Offer: {Number.isFinite(offer) ? (offer / Number(buy.total_appraised_value) * 100).toFixed(2) : '0.00'}%</Typography>}
      <Typography variant="body2" color="text.secondary">Suggested payment: {offer >= 500 ? 'check ($500 or more)' : 'cash (under $500)'}.</Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {approvalError && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setApprovalRevision((value) => value + 1)}>Retry</Button>}>{approvalError}</Alert>}
      {reconciliationRequired && <Alert severity="warning">The previous payment was already collected. Reconcile it or use Finalize Correction - No New Payment on the buy screen.</Alert>}
      {approvalMessage ? <Alert severity="success">{approvalMessage}</Alert> : null}
      {adjustingPayment && !approval?.can_adjust && <Alert severity="warning">A Card Supervisor must adjust this payout.</Alert>}
      {adjustedApprovalNeeded && <Alert severity={approval?.can_approve ? 'info' : 'warning'}>{approval?.can_approve ? 'Saving also approves this adjusted high-value payout.' : 'An authorized approver must make this high-value payout adjustment.'}</Alert>}
      {approval?.review_note && <Alert severity="info">Flagged card: {approval.review_note}</Alert>}
      {approvalNeeded && !reconciliationRequired && <Alert severity="warning" action={!approval?.can_approve && <Button color="inherit" disabled={saving} onClick={()=>setApprovalRevision(v=>v+1)}>Refresh</Button>}>{approval?.can_approve ? 'This payout requires approval before payment.' : 'A manager must approve this payout before payment.'}</Alert>}
      {approvalNeeded && approval?.can_approve && !reconciliationRequired ? <Button disabled={saving || loading} onClick={async () => {
        setSaving(true); setError("");
        try {
          await authorizeLootBuy(buy.id, buy.updated_at || '');
          setApproval(null);
          const status = await fetchBuyApprovalStatus(buy.id).catch((cause) => {
            setApprovalError('Unable to check payout approval. Retry before preparing or completing payment.');
            throw cause;
          });
          setApproval(status);
          if (status.approved) setApprovalMessage('Payout approved.');
        }
        catch (error) { setError(error instanceof Error ? error.message : "Unable to authorize."); }
        finally { setSaving(false); }
      }}>Approve {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(offer)} Payout</Button> : null}
      {loading ? <Typography>Loading linked payments...</Typography> : <>
        <Tabs value={method} onChange={(_, next: PaymentMethod) => changeMethod(next)} variant="fullWidth" aria-label="Payment method">
          <Tab value="cash" label="Cash" disabled={saving || reconciliationRequired || existing.length > 0} id="payment-method-cash" aria-controls="payment-method-fields" />
          <Tab value="check" label="Check" disabled={saving || reconciliationRequired || preparedCash > 0} id="payment-method-check" aria-controls="payment-method-fields" />
          <Tab value="mixed" label="Mixed" disabled={saving || reconciliationRequired} id="payment-method-mixed" aria-controls="payment-method-fields" />
        </Tabs>
        {(preparedCash > 0 || existing.length > 0) && <Typography variant="body2" color="text.secondary">Return or reconcile linked payments before switching to a method that excludes them.</Typography>}
        <Stack role="tabpanel" id="payment-method-fields" aria-labelledby={`payment-method-${method}`} spacing={2}>
        {preparedCash > 0 && <Alert severity="info">${preparedCash.toFixed(2)} already pulled from the safe. It will not be deducted again.</Alert>}
        {method !== 'check' && <>
          <TextField label="Cash amount" type="number" value={cash} disabled={saving || reconciliationRequired} onChange={(event) => changeCash(event.target.value)} slotProps={{ htmlInput: { min: 0, step: "0.01", inputMode: 'decimal' } }} />
          {approval?.can_adjust && <Stack direction="row" spacing={1}>
            <Button variant="outlined" fullWidth startIcon={<ArrowDownwardIcon />} disabled={saving || reconciliationRequired || cash.trim() === '' || !Number.isFinite(Number(cash)) || Number(cash) <= 0} onClick={() => changeCash(Math.floor(Number(cash)).toFixed(2))}>Round down</Button>
            <Button variant="outlined" fullWidth startIcon={<ArrowUpwardIcon />} disabled={saving || reconciliationRequired || cash.trim() === '' || !Number.isFinite(Number(cash)) || Number(cash) < 0} onClick={() => changeCash(Math.ceil(Number(cash)).toFixed(2))}>Round up</Button>
          </Stack>}
          {cashToReturn > 0 && <FormControlLabel control={<Checkbox checked={cashReturnConfirmed} disabled={saving} onChange={event => setCashReturnConfirmed(event.target.checked)} />} label={`I returned $${cashToReturn.toFixed(2)} from the buy bag to the safe.`} />}
        </>}
        {existing.map((entry) => <Typography key={entry.id}>Linked check #{entry.check_number}: ${Number(entry.amount).toFixed(2)} ({entry.status})</Typography>)}
        {checks.map((entry, index) => <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField label="Check number" value={entry.check_number} disabled={saving} onChange={(event) => { setHandoverConfirmed(false); setChecks((entries) => entries.map((item, i) => i === index ? { ...item, check_number: event.target.value } : item)); }} />
          <TextField label="Check amount" type="number" value={entry.amount} disabled={saving} slotProps={{ htmlInput: { min: 0.01, step: "0.01" } }} onChange={(event) => { setHandoverConfirmed(false); setCashReturnConfirmed(false); setChecks((entries) => entries.map((item, i) => i === index ? { ...item, amount: event.target.value } : item)); }} />
          <Button disabled={saving} onClick={() => { setHandoverConfirmed(false); setCashReturnConfirmed(false); setChecks((entries) => entries.filter((_, i) => i !== index)); }}>Remove</Button>
        </Stack>)}
        {method !== 'cash' && <Button disabled={saving} onClick={() => { setHandoverConfirmed(false); setCashReturnConfirmed(false); setChecks((entries) => [...entries, { check_number: "", amount: "" }]); }}>Add check</Button>}
        </Stack>
        <Typography>Total entered: ${Number.isFinite(total) ? (total / 100).toFixed(2) : "0.00"}</Typography>
        {mode === 'complete' && !reconciliationRequired && Number.isFinite(additionalCash) && additionalCash > 0 && <Alert severity="warning">Confirming pickup will withdraw an additional ${additionalCash.toFixed(2)} from the safe and create a new cash log entry linked to this buy. Existing cash log entries will be kept.</Alert>}
        {mode === 'prepare' ? <Typography variant="body2" color="text.secondary">Confirm after placing the cash/check in the buy bag. Partial preparation stays in Needs Cash / Check.</Typography> : <FormControlLabel control={<Checkbox checked={handoverConfirmed} onChange={(event) => setHandoverConfirmed(event.target.checked)} />} label="The customer accepted the final offer, received payment, and we retained the purchased cards." />}
      </>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={saving} onClick={onClose}>Cancel</Button><Button variant="contained" disabled={loading || saving || !valid} onClick={async () => {
      setSaving(true); setError("");
      try {
        const newChecks = checks.map(entry => ({ check_number: entry.check_number.trim(), amount: Number(entry.amount) }));
        if (adjustingPayment) await saveAdjustedBuyPayment(buy.id, Number(cash), newChecks, savedOffer, preparedCash, cashReturnConfirmed, mode === 'complete', actorLabel);
        else await (mode === 'prepare' ? prepareBuyPayment : completeLootBuyPaymentPlan)(buy.id, Number(cash), newChecks, actorLabel);
        onComplete();
      }
      catch (error) { setError(error instanceof Error ? error.message : "Unable to complete payment."); }
      finally { setSaving(false); }
    }}>{saving ? "Saving..." : adjustedApprovalNeeded && approval?.can_approve ? mode === 'prepare' ? 'Approve payout and save payment' : 'Approve payout and complete' : mode === 'prepare' ? Number(cash) > preparedCash ? 'Pull cash and save payment' : 'Save prepared payment' : "Confirm payment and complete"}</Button></DialogActions>
  </Dialog>;
}
