import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, FormControlLabel, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tab, Tabs, Typography } from "@mui/material";
import TextField from "./NumericTextField";
import { authorizeLootBuy, fetchBuyApprovalStatus, completeLootBuyPaymentPlan, fetchBuyPaymentSummary, prepareBuyPayment, type BuyApprovalStatus, type LootBuyLogRecord, type LootCheckEntryRecord } from "../pages/reservationSupabase";

const cents = (value: string | number) => Math.round(Number(value) * 100);
type PaymentMethod = 'cash' | 'check' | 'mixed';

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
  useEffect(() => {
    let active = true;
    setApproval(null); setApprovalError(''); setApprovalMessage('');
    fetchBuyApprovalStatus(buy.id).then((status) => { if (active) setApproval(status); })
      .catch(() => { if (active) setApprovalError('Unable to check payout approval. Retry before preparing or completing payment.'); });
    return () => { active = false; };
  }, [buy, approvalRevision]);
  useEffect(() => {
    let active = true;
    setLoading(true); setPaymentsLoaded(false); setChecks([]);
    fetchBuyPaymentSummary(buy.id).then((summary) => {
      if (!active) return;
      const entries = summary.checks;
      setReconciliationRequired(Boolean(summary.reconciliation_required));
      setExisting(entries);
      setPreparedCash(Number(summary.cash_amount));
      setPaymentsLoaded(true);
      const remainder = (cents(buy.total_cash_offer) - entries.reduce((sum, entry) => sum + cents(entry.amount), 0) - cents(summary.cash_amount)) / 100;
      const nextCash = remainder < 500 ? Number(summary.cash_amount) + remainder : Number(summary.cash_amount);
      const hasChecks = entries.length > 0 || remainder >= 500;
      setCash(nextCash.toFixed(2));
      setChecks(remainder >= 500 ? [{ check_number: '', amount: remainder.toFixed(2) }] : []);
      setMethod(nextCash > 0 && hasChecks ? 'mixed' : hasChecks ? 'check' : 'cash');
    }).catch((error) => { if (active) setError(error instanceof Error ? error.message : "Unable to load payments."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buy.id, buy.total_cash_offer]);
  const existingCheckCents = existing.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const changeMethod = (next: PaymentMethod) => {
    if ((next === 'cash' && existing.length > 0) || (next === 'check' && preparedCash > 0)) return;
    setMethod(next);
    const available = Math.max(0, cents(buy.total_cash_offer) - existingCheckCents);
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
    if (method === 'mixed' && checks.length === 1 && Number.isFinite(cents(value))) {
      setChecks((entries) => entries.map((entry) => ({ ...entry, amount: (Math.max(0, cents(buy.total_cash_offer) - existingCheckCents - cents(value)) / 100).toFixed(2) })));
    }
  };
  const total = cents(cash) + existing.reduce((sum, entry) => sum + cents(entry.amount), 0) + checks.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const approvalNeeded = Boolean(approval?.required && !approval.approved);
  const valid = Boolean(approval && !approvalNeeded) && !reconciliationRequired && paymentsLoaded && cash.trim() !== "" && Number(cash) >= preparedCash && Number.isFinite(total) && total > 0 && (mode === 'prepare' ? total <= cents(buy.total_cash_offer) : total === cents(buy.total_cash_offer) && handoverConfirmed)
    && (method !== 'mixed' || cents(cash) > 0 && existingCheckCents + checks.reduce((sum, entry) => sum + cents(entry.amount), 0) > 0)
    && checks.every((entry) => entry.check_number.trim() && Number(entry.amount) > 0)
    && new Set([...existing, ...checks].map((entry) => entry.check_number.trim())).size === existing.length + checks.length;
  return <Dialog open onClose={() => { if (!saving) onClose(); }} fullWidth maxWidth="sm">
    <DialogTitle>{mode === 'prepare' ? 'Prepare payment' : 'Complete pickup'}: {buy.customer_name}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
      <Typography>Agreed payout: ${Number(buy.total_cash_offer).toFixed(2)}</Typography>
      <Typography variant="body2" color="text.secondary">Suggested payment: {Number(buy.total_cash_offer) >= 500 ? 'check ($500 or more)' : 'cash (under $500)'}.</Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {approvalError && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setApprovalRevision((value) => value + 1)}>Retry</Button>}>{approvalError}</Alert>}
      {reconciliationRequired && <Alert severity="warning">The previous payment was already collected. Reconcile it or use Finalize Correction - No New Payment on the buy screen.</Alert>}
      {approvalMessage ? <Alert severity="success">{approvalMessage}</Alert> : null}
      {approvalNeeded && !reconciliationRequired && <Alert severity="warning">{approval?.can_approve ? 'This payout requires approval before payment.' : 'An authorized approver must approve this payout before payment.'}</Alert>}
      {approvalNeeded && approval?.can_approve && !reconciliationRequired ? <Button disabled={saving || loading} onClick={async () => {
        setSaving(true); setError("");
        try {
          await authorizeLootBuy(buy.id);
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
      }}>Approve {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(buy.total_cash_offer))} Payout</Button> : null}
      {loading ? <Typography>Loading linked payments...</Typography> : <>
        <Tabs value={method} onChange={(_, next: PaymentMethod) => changeMethod(next)} variant="fullWidth" aria-label="Payment method">
          <Tab value="cash" label="Cash" disabled={saving || reconciliationRequired || existing.length > 0} id="payment-method-cash" aria-controls="payment-method-fields" />
          <Tab value="check" label="Check" disabled={saving || reconciliationRequired || preparedCash > 0} id="payment-method-check" aria-controls="payment-method-fields" />
          <Tab value="mixed" label="Mixed" disabled={saving || reconciliationRequired} id="payment-method-mixed" aria-controls="payment-method-fields" />
        </Tabs>
        {(preparedCash > 0 || existing.length > 0) && <Typography variant="body2" color="text.secondary">Return or reconcile linked payments before switching to a method that excludes them.</Typography>}
        <Stack role="tabpanel" id="payment-method-fields" aria-labelledby={`payment-method-${method}`} spacing={2}>
        {preparedCash > 0 && <Alert severity="info">${preparedCash.toFixed(2)} already pulled from the safe. It will not be deducted again.</Alert>}
        {method !== 'check' && <TextField label="Cash amount" type="number" value={cash} disabled={saving} helperText={preparedCash > 0 ? 'Total cash in the bag, including cash already pulled. Only the additional amount will be withdrawn.' : undefined} onChange={(event) => changeCash(event.target.value)} slotProps={{ htmlInput: { min: preparedCash, step: "0.01" } }} />}
        {existing.map((entry) => <Typography key={entry.id}>Linked check #{entry.check_number}: ${Number(entry.amount).toFixed(2)} ({entry.status})</Typography>)}
        {checks.map((entry, index) => <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField label="Check number" value={entry.check_number} disabled={saving} onChange={(event) => setChecks((entries) => entries.map((item, i) => i === index ? { ...item, check_number: event.target.value } : item))} />
          <TextField label="Check amount" type="number" value={entry.amount} disabled={saving} slotProps={{ htmlInput: { min: 0.01, step: "0.01" } }} onChange={(event) => setChecks((entries) => entries.map((item, i) => i === index ? { ...item, amount: event.target.value } : item))} />
          <Button disabled={saving} onClick={() => setChecks((entries) => entries.filter((_, i) => i !== index))}>Remove</Button>
        </Stack>)}
        {method !== 'cash' && <Button disabled={saving} onClick={() => setChecks((entries) => [...entries, { check_number: "", amount: "" }])}>Add check</Button>}
        </Stack>
        <Typography>Total entered: ${Number.isFinite(total) ? (total / 100).toFixed(2) : "0.00"}</Typography>
        {mode === 'prepare' ? <Typography variant="body2" color="text.secondary">Confirm after placing the cash/check in the buy bag. Partial preparation stays in Needs Cash / Check.</Typography> : <FormControlLabel control={<Checkbox checked={handoverConfirmed} onChange={(event) => setHandoverConfirmed(event.target.checked)} />} label="The customer accepted the final offer, received payment, and we retained the purchased cards." />}
      </>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={saving} onClick={onClose}>Cancel</Button><Button variant="contained" disabled={loading || saving || !valid} onClick={async () => {
      setSaving(true); setError("");
      try { await (mode === 'prepare' ? prepareBuyPayment : completeLootBuyPaymentPlan)(buy.id, Number(cash), checks.map((entry) => ({ check_number: entry.check_number.trim(), amount: Number(entry.amount) })), actorLabel); onComplete(); }
      catch (error) { setError(error instanceof Error ? error.message : "Unable to complete payment."); }
      finally { setSaving(false); }
    }}>{saving ? "Saving..." : mode === 'prepare' ? Number(cash) > preparedCash ? 'Pull cash and save payment' : 'Save prepared payment' : "Confirm payment and complete"}</Button></DialogActions>
  </Dialog>;
}
