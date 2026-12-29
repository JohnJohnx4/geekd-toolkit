import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, Chip, CircularProgress, Container,
  Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, LinearProgress, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DownloadIcon from '@mui/icons-material/Download';
import CashCalculator from './CashCalculator';
import { RegisterDenominationCounter } from '../components/RegisterDenominationCounter';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { depositRegisterDrop, fetchRegisterWorkspace, finishRegisterSession, type RegisterCashSession, type RegisterPhase, type RegisterWorkspace } from '../services/supabase/registerCash';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { intakeRequestId } from '../utils/intakeRequestId';
import { planTillFloat, REGISTER_BILLS, REGISTER_COINS, sumDenominations, TILL_COUNT, TILL_FLOAT_CENTS, type DenominationCounts } from '../utils/registerCash';

const money = (cents: number) => formatMoney(cents/100);
const denomination = (cents: number) => cents%100===0 ? '$'+(cents/100) : money(cents);
const dateTime = (value: string) => new Intl.DateTimeFormat('en-US',{
  timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short',
}).format(new Date(value));
const describe = (counts: DenominationCounts) => Object.entries(counts)
  .filter(([,qty])=>qty>0).sort(([a],[b])=>Number(b)-Number(a)).map(([denom,qty])=>denomination(Number(denom))+' x '+qty).join(', ') || 'None';

function ReviewAmount({label,cents,highlight=false}: {label:string;cents:number;highlight?:boolean}) {
  return <Box sx={{minWidth:0,px:1.5,py:1,borderRadius:1,bgcolor:highlight?'primary.main':'background.default',
    color:highlight?'primary.contrastText':'text.primary',gridColumn:highlight?{xs:'1 / -1',sm:'auto'}:undefined}}>
    <Typography component="dt" variant="body2" color={highlight?'inherit':'text.secondary'}>{label}</Typography>
    <Typography component="dd" sx={{m:0,fontSize:20,fontWeight:700,fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{money(cents)}</Typography>
  </Box>;
}

type Draft = {step:number;counts:DenominationCounts[];notes:string};
const freshDraft = (): Draft => ({step:0,counts:Array.from({length:TILL_COUNT},()=>({})),notes:''});
function readDraft(key: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Draft | null;
    if (!saved || !Number.isInteger(saved.step) || saved.step<0 || saved.step>TILL_COUNT || typeof saved.notes!=='string' ||
      !Array.isArray(saved.counts) || saved.counts.length!==TILL_COUNT ||
      saved.counts.some(row=>!row || typeof row!=='object' || Array.isArray(row) || Object.entries(row).some(([key,value])=>
        !REGISTER_BILLS.includes(Number(key)) && !REGISTER_COINS.includes(Number(key)) ||
        !Number.isInteger(value) || value<0 || value>9999))) return freshDraft();
    return saved;
  } catch { return freshDraft(); }
}

function TillWizard({ phase, workspace, draftKey, onSaved }: {phase:RegisterPhase;workspace:RegisterWorkspace;draftKey:string;onSaved:()=>void}) {
  const [initial] = useState(()=>readDraft(draftKey));
  const [step,setStep] = useState(initial.step);
  const [counts,setCounts] = useState(initial.counts);
  const [notes,setNotes] = useState(initial.notes);
  const [verified,setVerified] = useState(false);
  const [editingFromReview,setEditingFromReview] = useState(false);
  const [clearOpen,setClearOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const request = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(()=>{
    try { sessionStorage.setItem(draftKey,JSON.stringify({step,counts,notes})); } catch { /* Counting still works without storage. */ }
  },[draftKey,step,counts,notes]);
  const closing = phase==='closing';
  const review = step===TILL_COUNT;
  const locked = !!request.current;
  const prior = workspace.previous_close;
  const tills = useMemo(()=>counts.map((denoms,index)=>{
    const kept = closing ? planTillFloat(denoms) : null;
    const cash = sumDenominations(denoms);
    const change = sumDenominations(denoms,REGISTER_COINS);
    const expected = prior?.tills[index]?.retained_cents ?? TILL_FLOAT_CENTS;
    return {denoms,kept,cash,change,expected,variance:(prior ? cash : cash-change)-expected};
  }),[counts,closing,prior]);
  const drop = tills.reduce((sum,till)=>sum+(till.kept ? till.cash-till.change-TILL_FLOAT_CENTS : 0),0);
  const missingFloat = closing && tills.some(till=>!till.kept);
  const discrepancy = !closing && tills.some(till=>till.variance!==0);
  const till = tills[step];
  const complete = workspace.sessions.some(entry=>entry.business_day===workspace.day && entry.phase===phase);
  const closed = workspace.sessions.some(entry=>entry.business_day===workspace.day && entry.phase==='closing');
  if (complete || (!closing && closed)) return <Alert severity="info">{complete
    ? 'This business day already has an '+(closing?'closing':'opening')+' count. View it in the Register log.'
    : 'This business day is already closed.'}</Alert>;

  const go = (next: number) => {
    setStep(next);
    setVerified(false);
    requestAnimationFrame(()=>heading.current?.scrollIntoView?.({block:'start'}));
  };
  const update = (denom:number, change:(previous:number)=>number) => setCounts(previous=>previous.map((row,index)=>
    index===step ? {...row,[denom]:Math.max(0,Math.min(9999,change(row[denom] ?? 0)))} : row));
  const fields = (label:string,denominations:number[]) => <Box component="section" aria-label={label}>
    <Typography variant="subtitle2">{label}</Typography>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},columnGap:3}}>
      {denominations.map(denom=><RegisterDenominationCounter key={denom} denomination={denom} count={till.denoms[denom]} disabled={locked}
        onSet={value=>update(denom,()=>value)} onStep={delta=>update(denom,count=>count+delta)} />)}
    </Box>
  </Box>;
  async function save() {
    if (!verified || busy || missingFloat || (discrepancy && !notes.trim())) return;
    request.current ??= intakeRequestId();
    setBusy(true);
    setError('');
    try {
      await finishRegisterSession(request.current,workspace.day,phase,tills.map(row=>({counts:row.denoms,kept:row.kept ?? undefined})),notes);
      try {sessionStorage.removeItem(draftKey);} catch { /* The server has already recorded the count. */ }
      onSaved();
    } catch (cause) { setError(counterError(cause,'Unable to save the count. Retry before starting a new one.')); }
    finally { setBusy(false); }
  }

  return <Stack spacing={2.5}>
    <Stack spacing={1}>
    <Typography ref={heading} variant="h2" sx={{scrollMarginTop:80}}>{review ? (closing ? 'Review Safe Deposit' : 'Review opening counts') : 'Count till '+(step+1)+' of '+TILL_COUNT}</Typography>
      <LinearProgress value={(step+1)/(TILL_COUNT+1)*100} variant="determinate" aria-label="Count progress" />
    </Stack>
    {error && <Alert severity="error">{error}</Alert>}
    {!closing && !prior && <Alert severity="info">No prior close is on file. Verify $300 in bills and record the loose change.</Alert>}
    {review ? <>
      <Stack spacing={1.5}>{tills.map((row,index)=><Paper key={index} variant="outlined" sx={{p:{xs:1.5,sm:2}}}>
        <Stack direction="row" gap={1} justifyContent="space-between" alignItems="center">
          <Typography component="h3" variant="h6">Till {index+1}</Typography>
          <Button size="small" sx={{minHeight:44}} aria-label={'Edit till '+(index+1)} disabled={locked} onClick={()=>{setEditingFromReview(true);go(index);}}>Edit</Button>
        </Stack>
        <Box component="dl" sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',
          sm:closing && row.kept?'repeat(3,minmax(0,1fr))':'repeat(2,minmax(0,1fr))'},gap:1,m:0}}>
          <ReviewAmount label="Counted" cents={row.cash} />
          {closing && row.kept && <>
            <ReviewAmount label="Keep in till" cents={TILL_FLOAT_CENTS+row.change} />
            <ReviewAmount label="Safe Deposit" cents={row.cash-row.change-TILL_FLOAT_CENTS} highlight />
          </>}
          {!closing && <ReviewAmount label={prior?'Expected from previous close':'Expected in bills'} cents={row.expected} />}
        </Box>
        {closing ? row.kept ? <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" gap={0.75} mt={1.5}>
          <Typography variant="body2" fontWeight={600}>Keep:</Typography>
          {Object.entries(row.kept).filter(([,qty])=>qty>0).sort(([a],[b])=>Number(b)-Number(a))
            .map(([bill,qty])=><Chip key={bill} size="small" variant="outlined" label={denomination(Number(bill))+' x '+qty} />)}
          <Chip size="small" variant="outlined" label={money(row.change)+' in coins'} />
        </Stack> : <Alert severity="warning" sx={{mt:1}}>Cannot make a $300 float. Make change or resolve the shortage, then recount this till.</Alert>
          : <Typography mt={1} variant="body2" color={row.variance ? 'warning.main' : 'text.secondary'}>
            {row.variance ? money(row.variance)+' difference' : 'Matches expected '+(prior?'amount':'bill total')}
          </Typography>}
      </Paper>)}</Stack>
      {closing && !missingFloat && <Box component="dl" sx={{m:0}}>
        <ReviewAmount label="Total Safe Deposit" cents={drop} highlight />
      </Box>}
      <TextField label={discrepancy ? 'Discrepancy notes' : 'Notes'} required={discrepancy} value={notes} disabled={locked}
        onChange={event=>setNotes(event.target.value)} slotProps={{htmlInput:{maxLength:500}}} />
      {!missingFloat && <FormControlLabel control={<Checkbox checked={verified} disabled={locked} onChange={event=>setVerified(event.target.checked)} />}
        label={closing ? drop ? 'I left the listed bills and coins in each till and completed the Safe Deposit.' : 'I left the listed bills and coins in each till. No Safe Deposit is needed.' : 'I physically counted all three tills.'} />}
    </> : <>
      {!closing && prior && <Typography color="text.secondary">Expected from {prior.business_day} close: {money(till.expected)}</Typography>}
      {closing && <Typography color="text.secondary">Count everything in this till before setting aside the Safe Deposit.</Typography>}
      {fields('Bills',REGISTER_BILLS)}{fields('Loose change',REGISTER_COINS)}
      <Button sx={{alignSelf:'flex-start',minHeight:44}} disabled={locked || !till.cash} onClick={()=>setClearOpen(true)}>Clear this till</Button>
    </>}
    <Stack spacing={1} sx={{position:'sticky',bottom:0,zIndex:2,bgcolor:'background.paper',borderTop:'1px solid',
      borderColor:'divider',pt:1,pb:'max(8px, env(safe-area-inset-bottom))'}}>
      {!review && <Stack direction="row" justifyContent="space-between" gap={1}>
        <Typography variant="body2">Till {step+1} / {TILL_COUNT}</Typography>
        <Typography fontWeight={700} aria-live="polite">{money(till.cash)}</Typography>
      </Stack>}
      <Stack direction="row" gap={1} justifyContent="space-between" sx={{'& .MuiButton-root':{minHeight:48}}}>
        {step>0 && <Button variant="outlined" disabled={locked} onClick={()=>go(step-1)}>Back</Button>}
        {review ? <Button variant="contained" sx={{flex:1}} disabled={busy || !verified || missingFloat || (discrepancy && !notes.trim())}
          onClick={()=>void save()}>{busy ? 'Saving...' : error ? 'Retry save' : closing ? 'Record closing' : 'Record opening'}</Button>
          : <Button variant="contained" sx={{flex:1}} onClick={()=>{
            go(editingFromReview ? TILL_COUNT : step+1);
            setEditingFromReview(false);
          }}>{editingFromReview || step===TILL_COUNT-1 ? 'Review counts' : 'Next till'}</Button>}
      </Stack>
    </Stack>
    <Dialog open={clearOpen} onClose={()=>setClearOpen(false)} aria-labelledby="clear-till-title">
      <DialogTitle id="clear-till-title">Clear till {step+1}?</DialogTitle>
      <DialogContent>Other tills will keep their counts.</DialogContent>
      <DialogActions><Button onClick={()=>setClearOpen(false)}>Cancel</Button>
        <Button color="error" onClick={()=>{setCounts(rows=>rows.map((row,index)=>index===step ? {} : row));setClearOpen(false);}}>Clear till</Button></DialogActions>
    </Dialog>
  </Stack>;
}

function registerReceipt(row: RegisterCashSession) {
  return [
    'Register '+row.phase+' / '+row.business_day, row.staff_label+' / '+dateTime(row.recorded_at)+' ET',
    ...row.tills.map((till,index)=>'Till '+(index+1)+': '+money(till.counted_cents)+' counted ('+describe(till.counts)+')'+
      (till.retained_cents!==undefined ? '; kept '+money(till.retained_cents)+'; Safe Deposit '+money(till.drop_cents ?? 0)
        : '; expected '+money(till.expected_cents ?? 0)+(till.matches?' (matched)':' (difference)'))),
    'Total counted: '+money(row.counted_cents),
    ...(row.safe_drop_cents ? ['Safe Deposit: '+money(row.safe_drop_cents),row.bank_deposited_at
      ? 'Bank deposit: '+row.bank_staff_label+' / '+row.bank_reference : 'Awaiting bank deposit'] : []),
    ...(row.notes ? ['Notes: '+row.notes] : []),
  ].join('\n');
}

function downloadReceipt(row: RegisterCashSession) {
  const url=URL.createObjectURL(new Blob([registerReceipt(row)],{type:'text/plain'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='register-'+row.phase+'-'+row.business_day+'.txt';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function RegisterLog({workspace,refresh}: {workspace:RegisterWorkspace;refresh:()=>void}) {
  const [selected,setSelected] = useState<RegisterCashSession | null>(null);
  const [reference,setReference] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [receiptMessage,setReceiptMessage] = useState('');
  return <Stack spacing={2}>
    <Typography variant="h2">Safe Deposits awaiting bank deposit</Typography>
    {!workspace.pending.length && <Typography color="text.secondary">No pending Safe Deposits.</Typography>}
    {workspace.pending.map(row=><Paper key={row.id} variant="outlined" sx={{p:1.5}}>
      <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} justifyContent="space-between" alignItems="center">
        <Typography>{row.business_day} / {row.staff_label} / <strong>{money(row.safe_drop_cents)}</strong></Typography>
        {workspace.can_deposit && <Button variant="outlined" onClick={()=>{setSelected(row);setReference('');setError('');}}>Record bank deposit</Button>}
      </Stack>
    </Paper>)}
    <Typography variant="h2">Recent opening and closing records</Typography>
    {receiptMessage && <Typography variant="body2" role="status">{receiptMessage}</Typography>}
    {!workspace.sessions.length && <Typography color="text.secondary">No register counts recorded yet.</Typography>}
    <Box>{workspace.sessions.map(row=><Accordion key={row.id} disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={1.5}>
          <Typography fontWeight={600}>{row.business_day} / {row.phase==='opening'?'Opening':'Closing'}</Typography>
          <Typography color="text.secondary">{row.staff_label} / {money(row.counted_cents)} counted</Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails><Stack spacing={1}>
        <Typography variant="caption">{dateTime(row.recorded_at)} ET</Typography>
        {row.tills.map((till,index)=><Box key={index}>
          <Typography variant="subtitle2">Till {index+1}: {money(till.counted_cents)}</Typography>
          <Typography variant="body2">{describe(till.counts)}</Typography>
          {row.phase==='closing' ? <Typography variant="body2">Kept {money(till.retained_cents ?? 0)} including {money(till.coins_cents)} change. Safe Deposit: {money(till.drop_cents ?? 0)}. Bills kept: {describe(till.kept ?? {})}.</Typography>
            : <Typography variant="body2">{till.matches ? 'Matched expected amount.' : 'Opening discrepancy.'} Expected: {money(till.expected_cents ?? 0)}.</Typography>}
        </Box>)}
        {row.safe_drop_cents>0 && <Typography variant="body2">Safe Deposit: {money(row.safe_drop_cents)}. {row.bank_deposited_at
          ? 'Bank deposit: '+row.bank_staff_label+' / '+dateTime(row.bank_deposited_at)+' ET / '+row.bank_reference : 'Awaiting bank deposit.'}</Typography>}
        {row.notes && <Typography variant="body2" sx={{overflowWrap:'anywhere'}}>{row.notes}</Typography>}
        <Stack direction="row" gap={1}>
          <Tooltip title="Download receipt"><IconButton aria-label="Download receipt" sx={{width:48,height:48}}
            onClick={()=>downloadReceipt(row)}><DownloadIcon /></IconButton></Tooltip>
          {!!navigator.clipboard && <Tooltip title="Copy receipt"><IconButton aria-label="Copy receipt" sx={{width:48,height:48}} onClick={async()=>{
            try { await navigator.clipboard.writeText(registerReceipt(row));setReceiptMessage('Receipt copied.'); }
            catch {setReceiptMessage('Could not copy the receipt. Use Download receipt instead.');}
          }}><ContentCopyIcon /></IconButton></Tooltip>}
        </Stack>
      </Stack></AccordionDetails>
    </Accordion>)}</Box>
    {selected && <Dialog open onClose={busy ? undefined : ()=>setSelected(null)} fullWidth maxWidth="xs" aria-labelledby="register-bank-title">
      <DialogTitle id="register-bank-title">Record bank deposit</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{pt:1}}>
        {error && <Alert severity="error">{error}</Alert>}
        <Typography>Confirm that the {selected.business_day} Safe Deposit of {money(selected.safe_drop_cents)} was deposited at the bank.</Typography>
        <TextField autoFocus label="Bank deposit reference" value={reference} disabled={busy} onChange={event=>setReference(event.target.value)}
          slotProps={{htmlInput:{maxLength:100}}} />
      </Stack></DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={()=>setSelected(null)}>Cancel</Button>
        <Button variant="contained" disabled={busy || !reference.trim()} onClick={async ()=>{
          setBusy(true);setError('');
          try {await depositRegisterDrop(selected.id,reference.trim());setSelected(null);refresh();}
          catch (cause) {setError(counterError(cause,'Unable to record bank deposit.'));}
          finally {setBusy(false);}
        }}>Confirm deposit</Button>
      </DialogActions>
    </Dialog>}
  </Stack>;
}

export default function RegisterCashPage() {
  const { profile } = useEmployeeAuth();
  const allowed = !!profile?.is_active && ['lead','manager','super_admin'].includes(profile.role);
  const [tab,setTab] = useState<'opening' | 'closing' | 'log' | 'quick'>('opening');
  const [workspace,setWorkspace] = useState<RegisterWorkspace | null>(null);
  const [version,setVersion] = useState(0);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const refresh = () => setVersion(value=>value+1);
  useEffect(()=>{
    if (!allowed) return;
    let active = true;
    setLoading(true);setError('');
    void fetchRegisterWorkspace().then(data=>{if(active)setWorkspace(data);})
      .catch(cause=>{if(active)setError(counterError(cause,'Unable to load the register log.'));})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[allowed,version]);
  if (!allowed) return <CashCalculator />;
  return <Container maxWidth="md" sx={{py:{xs:2.5,md:4}}}><Stack spacing={2.5}>
    <Stack direction="row" alignItems="baseline" useFlexGap flexWrap="wrap" gap={1} justifyContent="space-between">
      <Typography variant="h1">Cash Calculator</Typography>
      {workspace && <Typography variant="body2" color="text.secondary">Business date: {workspace.day}</Typography>}
    </Stack>
    <Tabs value={tab} onChange={(_,value)=>setTab(value)} variant="scrollable" scrollButtons="auto" aria-label="Cash Calculator views">
      <Tab value="opening" label="Opening" /><Tab value="closing" label="Closing" />
      <Tab value="log" label="Register log" /><Tab value="quick" label="Quick calculator" />
    </Tabs>
    {tab==='quick' ? <CashCalculator /> : error ? <Alert severity="error" action={<Button color="inherit" onClick={refresh}>Retry</Button>}>{error}</Alert>
      : loading || !workspace ? <CircularProgress size={24} aria-label="Loading register cash" />
      : tab==='log' ? <RegisterLog workspace={workspace} refresh={refresh} />
      : <TillWizard key={tab+workspace.day+(profile?.id ?? '')} draftKey={'geekd.till.'+(profile?.id ?? '')+'.'+workspace.day+'.'+tab}
        phase={tab} workspace={workspace} onSaved={()=>{setTab('log');refresh();}} />}
  </Stack></Container>;
}
