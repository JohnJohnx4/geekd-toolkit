import {requestJson} from '../services/supabase/client';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '@tanstack/react-router';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton, ListItemIcon, Menu, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import CloseIcon from '@mui/icons-material/Close';
import HistoryIcon from '@mui/icons-material/History';
import PhoneIcon from '@mui/icons-material/Phone';
import PhoneMissedIcon from '@mui/icons-material/PhoneMissed';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { fetchBuyPaymentSummary, fetchLootBuyAcceptedBy, fetchLootBuyLogRecord, retainCollectedBuyPayment, returnBuyPayment, transitionLootBuy, type BuyPaymentSummary, type BuyWorkflowAction, type LootBuyLogRecord } from '../pages/reservationSupabase';
import { getBuyStage } from '../utils/buyStages';
import { BuyStatusIndicator } from './BuyStatusIndicator';
import { BuyParticipants } from './BuyParticipants';
import { BuyActivityHistory } from './BuyActivityHistory';
import LootPaymentDialog from './LootPaymentDialog';
import { BuyContactDialog } from './BuyContactDialog';
import { BuyCashLogLinks } from './BuyCashLogLinks';

export function BuyWorkflowActions({ buy, disabled = false, onChanged, showPricingShortcut = true, intakeStaffNames, paymentContainer }: { buy: LootBuyLogRecord; disabled?: boolean; onChanged: () => void | Promise<void>; showPricingShortcut?: boolean; intakeStaffNames?: string; paymentContainer?: HTMLElement | null }) {
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
  const canManage = Boolean(profile?.is_active && ['card_supervisor','manager','super_admin'].includes(profile.role));
  const actor = profile?.display_name || 'Employee';
  const stage = getBuyStage(buy);
  const closed = stage === 'completed' || stage === 'cancelled';
  const [summary, setSummary] = useState<BuyPaymentSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<BuyWorkflowAction | 'pass' | 'return_pass' | 'review' | 'return_payment' | 'retain_payment' | null>(null);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [payment, setPayment] = useState<{ buy: LootBuyLogRecord; mode: 'prepare' | 'complete' } | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const menuId = useId();
  const menuButtonId = useId();
  const staffKey = JSON.stringify(buy.accepted_by_staff_ids || []);
  const [acceptedBy, setAcceptedBy] = useState<{ key: string; names: string } | null>(null);
  useEffect(() => {
    const ids = JSON.parse(staffKey) as string[];
    if (intakeStaffNames !== undefined || !ids.length) return;
    let active = true;
    fetchLootBuyAcceptedBy(ids).then((names) => { if (active) setAcceptedBy({ key: staffKey, names }); })
      .catch(() => { if (active) setAcceptedBy({ key: staffKey, names: 'Unable to load account' }); });
    return () => { active = false; };
  }, [staffKey, intakeStaffNames]);
  useEffect(() => {
    let active = true;
    fetchBuyPaymentSummary(buy.id).then((result) => { if (active) setSummary(result); }).catch(() => { if (active) setError('Unable to load prepared payments.'); });
    return () => { active = false; };
  }, [buy]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); await onChanged(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update buy.'); } finally { setBusy(false); }
  };
  const request = (value: typeof action) => { setMenuAnchor(null); setAction(value); setReason(''); setConfirmed(false); };
  const funded = Boolean(summary && (Number(summary.cash_amount) > 0 || summary.checks.length));
  const blocked = busy || disabled;
  const openCashLog = () => { setMenuAnchor(null); void navigate({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId: buy.id } }); };
  const hasPrimaryActions = canManage && (stage === 'needs_pricing' || showPricingShortcut && stage === 'in_progress') || ['needs_payment','ready_for_pickup'].includes(stage);
  const optionsButton = <Tooltip title="More buy options"><span><IconButton id={menuButtonId} aria-label="More buy options" aria-haspopup="menu" aria-controls={menuAnchor ? menuId : undefined} aria-expanded={Boolean(menuAnchor)} disabled={busy} onClick={(event) => setMenuAnchor(event.currentTarget)}><MoreVertIcon /></IconButton></span></Tooltip>;
  const placePayment = (content: ReactNode) => paymentContainer ? createPortal(content, paymentContainer) : paymentContainer === null ? null : content;
  return <Stack spacing={1.5}>
    <BuyStatusIndicator stage={stage} actions={optionsButton} acceptedBy={intakeStaffNames ?? (acceptedBy?.key === staffKey ? acceptedBy.names : staffKey === '[]' ? '' : 'Loading...')} />
    {buy.payment_review && <Alert severity="error">Historical payment needs manager review. Check the buy bag, safe log and check register. Do not issue another payment.
      {['manager','super_admin'].includes(profile?.role||'')&&<Button disabled={blocked} onClick={()=>request('review')}>Review payment</Button>}</Alert>}
    {buy.passed_on && <Alert severity="info">Passed on Buy · No payout</Alert>}
    {stage === 'in_progress' && <BuyParticipants buyId={buy.id} revision={buy} />}
    {error && <Alert severity="error">{error}</Alert>}
    {placePayment(<Stack spacing={1.5}>
    {summary?.reconciliation_required && <Alert severity="warning">The original payment was already collected. Return/reconcile it before making a new payment, or finalize an unchanged-payout correction with no new payment.</Alert>}
    {disabled && (showPricingShortcut || stage!=='in_progress') && <Typography variant="body2" color="text.secondary">Save your changes before taking another action.</Typography>}
    {funded && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Typography variant="body2">Linked cash: ${Number(summary?.cash_amount).toFixed(2)}. Checks: ${summary?.checks.reduce((sum, item) => sum + Number(item.amount),0).toFixed(2)}.</Typography>{Number(summary?.cash_amount) > 0 && <Button size="small" disabled={blocked} onClick={openCashLog}>View Cash Log</Button>}</Stack>}
    <BuyCashLogLinks buyId={buy.id} revision={buy} disabled={blocked} />
    {stage === 'cancelled' && <Alert severity={funded || !summary?.cards_returned_at ? 'warning' : 'success'}>{!summary ? 'Checking payment and card-return records...' : <>{summary.cards_returned_at ? 'Cards returned.' : 'Cards still need to be returned.'} {funded ? 'Prepared cash/checks still need reconciliation.' : 'No outstanding prepared payment.'}</>}</Alert>}
    {canManage && stage==='in_progress' && !Number(buy.total_appraised_value) && !Number(buy.total_cash_offer) && <Button variant="outlined" disabled={blocked} onClick={()=>request('pass')}>Pass on buy</Button>}
    {buy.passed_on && stage==='ready_for_pickup' && <Stack><Button disabled={blocked} onClick={()=>setContactOpen(true)}>Mark contacted</Button>{canManage&&<Button disabled={blocked||buy.contact_status!=='contacted_awaiting_pickup'} onClick={()=>request('return_pass')}>Return cards to seller</Button>}</Stack>}
    {!buy.payment_review && !buy.passed_on && hasPrimaryActions && <Stack direction="row" gap={1} flexWrap="wrap">
      {canManage && stage === 'needs_pricing' && <Button disabled={blocked} variant="contained" onClick={() => void run(() => transitionLootBuy(buy.id,'start','',stage))}>Start Pricing</Button>}
      {canManage && showPricingShortcut && stage === 'in_progress' && <Button disabled={blocked} variant="outlined" onClick={async () => {
        setBusy(true); setError('');
        try { await transitionLootBuy(buy.id,'finish_pricing','',stage); const updated = await fetchLootBuyLogRecord(buy.id); setPayment({ buy: updated, mode: 'prepare' }); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to finish pricing.'); } finally { setBusy(false); }
      }}>Finish Pricing & Prepare Payment</Button>}
      {canManage && ['needs_payment','ready_for_pickup'].includes(stage) && <Button disabled={blocked || !summary} variant="contained" onClick={() => Number(summary?.cash_amount) > 0 ? request('return_payment') : setPayment({ buy, mode: 'prepare' })}>{Number(summary?.cash_amount) > 0 ? summary?.checks.length ? 'Return Cash / Checks' : 'Return Cash' : 'Pull Cash from Safe / Prepare Check'}</Button>}
      {stage === 'ready_for_pickup' && <Button disabled={blocked} variant="outlined" onClick={() => setContactOpen(true)}>Mark contacted</Button>}
      {(stage === 'ready_for_pickup' || stage === 'needs_payment' && canManage) && <Button disabled={blocked || buy.contact_status !== 'contacted_awaiting_pickup'} variant="outlined" onClick={() => setPayment({ buy, mode: 'complete' })}>Complete Pickup</Button>}
      {canManage && summary?.reconciliation_required && stage === 'needs_payment' && <Button disabled={blocked} variant="outlined" onClick={() => request('retain_payment')}>Finalize Correction - No New Payment</Button>}
    </Stack>}
    </Stack>)}
    <Menu id={menuId} anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)} MenuListProps={{ 'aria-labelledby': menuButtonId }}>
      <MenuItem onClick={() => { setMenuAnchor(null); setHistoryOpen(true); }}><ListItemIcon><HistoryIcon fontSize="small" /></ListItemIcon>Buy History - Logs</MenuItem>
      <MenuItem disabled={blocked} onClick={openCashLog}>Linked Cash Log</MenuItem>
      {!closed && !buy.payment_review && <Divider />}
      {!closed && !buy.payment_review && <MenuItem disabled={blocked || stage !== 'ready_for_pickup'} onClick={() => { setMenuAnchor(null); setContactOpen(true); }}><ListItemIcon><PhoneIcon fontSize="small" /></ListItemIcon>Mark Called</MenuItem>}
      {!closed && !buy.payment_review && <MenuItem disabled={blocked || stage !== 'ready_for_pickup'} onClick={() => { setMenuAnchor(null); setContactOpen(true); }}><ListItemIcon><PhoneMissedIcon fontSize="small" /></ListItemIcon>No Answer</MenuItem>}
      {canManage && !buy.payment_review && ['needs_payment','ready_for_pickup'].includes(stage) && <MenuItem disabled={blocked} onClick={() => request('resume')}>Resume Pricing / Revise Offer</MenuItem>}
      {canManage && closed && <MenuItem disabled={blocked} onClick={() => request('reopen')}>Reopen Buy</MenuItem>}
      {canManage && stage !== 'completed' && funded && <MenuItem disabled={blocked} onClick={() => request('return_payment')}>Reconcile / Return Payment</MenuItem>}
      {canManage && stage === 'cancelled' && !summary?.cards_returned_at && <MenuItem disabled={blocked || !summary} onClick={() => request('cards_returned')}>Record Cards Returned</MenuItem>}
      {canManage && !closed && !buy.payment_review && <Divider />}
      {canManage && !closed && !buy.payment_review && <MenuItem disabled={blocked} sx={{ color: 'error.main' }} onClick={() => request('cancel')}><ListItemIcon sx={{ color: 'inherit' }}><CancelOutlinedIcon fontSize="small" /></ListItemIcon>Cancel Buy</MenuItem>}
    </Menu>
    <Dialog open={historyOpen} onClose={() => setHistoryOpen(false)} fullWidth maxWidth="md">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>Buy History - Logs<IconButton aria-label="Close buy history" onClick={() => setHistoryOpen(false)}><CloseIcon /></IconButton></DialogTitle>
      <DialogContent sx={{ pt: 2 }}>{historyOpen && <BuyActivityHistory buyId={buy.id} customerId={buy.customer_id} revision={buy} embedded />}</DialogContent>
    </Dialog>
    {payment && <LootPaymentDialog buy={payment.buy} mode={payment.mode} actorLabel={actor} onClose={() => { setPayment(null); void onChanged(); }} onComplete={() => { setPayment(null); void onChanged(); }} />}
    {contactOpen && <BuyContactDialog buyId={buy.id} customerName={buy.customer_name} onClose={() => setContactOpen(false)} onSaved={onChanged} />}
    <Dialog open={action !== null} onClose={() => { if (!busy) setAction(null); }} fullWidth maxWidth="sm">
      <DialogTitle>{action==='pass'?'Pass on buy without an offer':action==='return_pass'?'Confirm all cards returned without payment':action==='review'?'Confirm no outstanding cash or check':action === 'retain_payment' ? 'Finalize correction without paying again' : action === 'return_payment' ? 'Reconcile prepared payment' : action === 'reopen' ? 'Reopen buy' : action === 'resume' ? 'Resume pricing' : action === 'cards_returned' ? 'Confirm cards returned' : 'Cancel buy'}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        {action==='review'&&<Alert severity="warning">Only continue if you verified there is no existing payment. This releases the buy for payment preparation. If cash or a check is already set aside, leave the hold in place.</Alert>}
        {action === 'reopen' && <Alert severity="info">Payment history stays intact. Return/reconcile existing payment before changing the payout, or retain it if the final payout is unchanged.</Alert>}
        {action === 'cancel' && funded && <Alert severity="warning">Cancellation does not return money automatically. Reconcile the prepared cash/checks after cancellation.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        {action !== 'cards_returned' && action!=='pass' && action!=='return_pass' && <TextField label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} multiline minRows={2} required disabled={busy} />}
        {['return_payment','cards_returned','retain_payment'].includes(action || '') && <FormControlLabel control={<Checkbox checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />} label={action === 'retain_payment' ? 'The payout has not changed. The original payment remains with the customer; no additional payment is being made.' : action === 'return_payment' ? 'All linked cash has physically returned to the safe, and all linked checks are returned or voided.' : 'The customer has received all their cards back.'} />}
      </Stack></DialogContent>
      <DialogActions><Button disabled={busy} onClick={() => setAction(null)}>Back</Button><Button disabled={busy || (action !== 'cards_returned' && action!=='pass' && action!=='return_pass' && !reason.trim()) || (['return_payment','cards_returned','retain_payment'].includes(action || '') && !confirmed)} variant="contained" onClick={() => void run(async () => {
        if (action==='pass'||action==='return_pass') await requestJson('rpc/pass_loot_buy',{method:'POST',body:JSON.stringify({p_id:buy.id,p_return:action==='return_pass'})});
        else if(action==='review')await requestJson('rpc/clear_payment_review',{method:'POST',body:JSON.stringify({p_id:buy.id,p_reason:reason})});
        else if (action === 'return_payment') await returnBuyPayment(buy.id,reason);
        else if (action === 'retain_payment') await retainCollectedBuyPayment(buy.id,reason);
        else if (action) await transitionLootBuy(buy.id,action,reason,stage);
        setAction(null);
      })}>{busy ? 'Saving...' : 'Confirm'}</Button></DialogActions>
    </Dialog>
  </Stack>;
}
