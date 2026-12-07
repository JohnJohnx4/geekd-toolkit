import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import TextField from "./NumericTextField";
import { authorizeLootBuy, hasEmployeePermission, completeLootBuyPaymentPlan, fetchLootChecksForBuy, type LootBuyLogRecord, type LootCheckEntryRecord } from "../pages/reservationSupabase";

const cents = (value: string | number) => Math.round(Number(value) * 100);

export default function LootPaymentDialog({ buy, actorLabel, onClose, onComplete }: {
  buy: LootBuyLogRecord; actorLabel: string; onClose: () => void; onComplete: () => void;
}) {
  const [existing, setExisting] = useState<LootCheckEntryRecord[]>([]);
  const [checks, setChecks] = useState<Array<{ check_number: string; amount: string }>>([]);
  const [cash, setCash] = useState("");
  const [loading, setLoading] = useState(true);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [canApprove, setCanApprove] = useState(false);
  const [approvalMessage, setApprovalMessage] = useState("");
  useEffect(() => { hasEmployeePermission("high_value_approval").then(setCanApprove).catch(() => setCanApprove(false)); }, []);
  useEffect(() => {
    let active = true;
    fetchLootChecksForBuy(buy.id).then((entries) => {
      if (!active) return;
      setExisting(entries);
      setPaymentsLoaded(true);
      setCash(((cents(buy.total_cash_offer) - entries.reduce((sum, entry) => sum + cents(entry.amount), 0)) / 100).toFixed(2));
    }).catch((error) => { if (active) setError(error instanceof Error ? error.message : "Unable to load payments."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buy.id, buy.total_cash_offer]);
  const total = cents(cash) + existing.reduce((sum, entry) => sum + cents(entry.amount), 0) + checks.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const valid = paymentsLoaded && cash.trim() !== "" && Number(cash) >= 0 && Number.isFinite(total) && total === cents(buy.total_cash_offer)
    && checks.every((entry) => entry.check_number.trim() && Number(entry.amount) > 0)
    && new Set([...existing, ...checks].map((entry) => entry.check_number.trim())).size === existing.length + checks.length;
  return <Dialog open onClose={() => { if (!saving) onClose(); }} fullWidth maxWidth="sm">
    <DialogTitle>Payment for {buy.customer_name}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
      <Typography>Agreed payout: ${Number(buy.total_cash_offer).toFixed(2)}</Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {approvalMessage ? <Alert severity="success">{approvalMessage}</Alert> : null}
      {canApprove ? <Button disabled={saving || loading} onClick={async () => {
        setSaving(true); setError("");
        try { await authorizeLootBuy(buy.id); setApprovalMessage("Current payout authorized."); }
        catch (error) { setError(error instanceof Error ? error.message : "Unable to authorize."); }
        finally { setSaving(false); }
      }}>Authorize current payout</Button> : null}
      {loading ? <Typography>Loading linked payments...</Typography> : <>
        <TextField label="Cash amount" type="number" value={cash} disabled={saving} onChange={(event) => setCash(event.target.value)} slotProps={{ htmlInput: { min: 0, step: "0.01" } }} />
        {existing.map((entry) => <Typography key={entry.id}>Linked check #{entry.check_number}: ${Number(entry.amount).toFixed(2)} ({entry.status})</Typography>)}
        {checks.map((entry, index) => <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField label="Check number" value={entry.check_number} disabled={saving} onChange={(event) => setChecks((entries) => entries.map((item, i) => i === index ? { ...item, check_number: event.target.value } : item))} />
          <TextField label="Check amount" type="number" value={entry.amount} disabled={saving} slotProps={{ htmlInput: { min: 0.01, step: "0.01" } }} onChange={(event) => setChecks((entries) => entries.map((item, i) => i === index ? { ...item, amount: event.target.value } : item))} />
          <Button disabled={saving} onClick={() => setChecks((entries) => entries.filter((_, i) => i !== index))}>Remove</Button>
        </Stack>)}
        <Button disabled={saving} onClick={() => setChecks((entries) => [...entries, { check_number: "", amount: "" }])}>Add check</Button>
        <Typography>Total entered: ${Number.isFinite(total) ? (total / 100).toFixed(2) : "0.00"}</Typography>
        <Typography variant="body2" color="text.secondary">Confirm only after the customer has received all cash and checks. Payments will be linked to this buy.</Typography>
      </>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={saving} onClick={onClose}>Cancel</Button><Button variant="contained" disabled={loading || saving || !valid} onClick={async () => {
      setSaving(true); setError("");
      try { await completeLootBuyPaymentPlan(buy.id, Number(cash), checks.map((entry) => ({ check_number: entry.check_number.trim(), amount: Number(entry.amount) })), actorLabel); onComplete(); }
      catch (error) { setError(error instanceof Error ? error.message : "Unable to complete payment."); }
      finally { setSaving(false); }
    }}>{saving ? "Saving..." : "Confirm payment and complete"}</Button></DialogActions>
  </Dialog>;
}
