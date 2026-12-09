import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, FormControlLabel, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import TextField from "./NumericTextField";
import { authorizeLootBuy, fetchBuyApprovalStatus, completeLootBuyPaymentPlan, fetchBuyPaymentSummary, prepareBuyPayment, type BuyApprovalStatus, type LootBuyLogRecord, type LootCheckEntryRecord } from "../pages/reservationSupabase";

const cents = (value: string | number) => Math.round(Number(value) * 100);

export default function LootPaymentDialog({ buy, actorLabel, onClose, onComplete, mode = 'complete' }: {
  buy: LootBuyLogRecord; actorLabel: string; onClose: () => void; onComplete: () => void; mode?: 'prepare' | 'complete';
}) {
  const [existing, setExisting] = useState<LootCheckEntryRecord[]>([]);
  const [checks, setChecks] = useState<Array<{ check_number: string; amount: string }>>([]);
  const [cash, setCash] = useState("");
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
    fetchBuyPaymentSummary(buy.id).then((summary) => {
      if (!active) return;
      const entries = summary.checks;
      setReconciliationRequired(Boolean(summary.reconciliation_required));
      setExisting(entries);
      setPreparedCash(Number(summary.cash_amount));
      setPaymentsLoaded(true);
      const remainder = (cents(buy.total_cash_offer) - entries.reduce((sum, entry) => sum + cents(entry.amount), 0) - cents(summary.cash_amount)) / 100;
      setCash(remainder < 500 ? (Number(summary.cash_amount) + remainder).toFixed(2) : String(summary.cash_amount));
      if (remainder >= 500) setChecks([{ check_number: '', amount: remainder.toFixed(2) }]);
    }).catch((error) => { if (active) setError(error instanceof Error ? error.message : "Unable to load payments."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buy.id, buy.total_cash_offer]);
  const total = cents(cash) + existing.reduce((sum, entry) => sum + cents(entry.amount), 0) + checks.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const approvalNeeded = Boolean(approval?.required && !approval.approved);
  const valid = Boolean(approval && !approvalNeeded) && !reconciliationRequired && paymentsLoaded && cash.trim() !== "" && Number(cash) >= preparedCash && Number.isFinite(total) && total > 0 && (mode === 'prepare' ? total <= cents(buy.total_cash_offer) : total === cents(buy.total_cash_offer) && handoverConfirmed)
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
        {preparedCash > 0 && <Alert severity="info">${preparedCash.toFixed(2)} already pulled from the safe. It will not be deducted again.</Alert>}
        <TextField label="Cash amount" type="number" value={cash} disabled={saving} helperText={preparedCash > 0 ? 'Total cash in the bag, including cash already pulled. Only the additional amount will be withdrawn.' : undefined} onChange={(event) => setCash(event.target.value)} slotProps={{ htmlInput: { min: preparedCash, step: "0.01" } }} />
        {existing.map((entry) => <Typography key={entry.id}>Linked check #{entry.check_number}: ${Number(entry.amount).toFixed(2)} ({entry.status})</Typography>)}
        {checks.map((entry, index) => <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField label="Check number" value={entry.check_number} disabled={saving} onChange={(event) => setChecks((entries) => entries.map((item, i) => i === index ? { ...item, check_number: event.target.value } : item))} />
          <TextField label="Check amount" type="number" value={entry.amount} disabled={saving} slotProps={{ htmlInput: { min: 0.01, step: "0.01" } }} onChange={(event) => setChecks((entries) => entries.map((item, i) => i === index ? { ...item, amount: event.target.value } : item))} />
          <Button disabled={saving} onClick={() => setChecks((entries) => entries.filter((_, i) => i !== index))}>Remove</Button>
        </Stack>)}
        <Button disabled={saving} onClick={() => setChecks((entries) => [...entries, { check_number: "", amount: "" }])}>Add check</Button>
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
