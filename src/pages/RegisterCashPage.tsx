import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Table, TableBody, TableHead, TableRow, TableCell, TableContainer, Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, Chip, CircularProgress, Container,
  Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, LinearProgress, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DownloadIcon from '@mui/icons-material/Download';
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import { coinRollValues } from '../components/CashMovementDialog';
import CashCalculator from './CashCalculator';
import { RegisterDenominationCounter } from '../components/RegisterDenominationCounter';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { depositRegisterBatch, depositRegisterDrop, fetchRegisterWorkspace, finishRegisterSession, type RegisterCashSession, type RegisterPhase, type RegisterWorkspace } from '../services/supabase/registerCash';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { intakeRequestId } from '../utils/intakeRequestId';
import { planTillFloat, REGISTER_BILLS, REGISTER_COINS, sumDenominations, TILL_COUNT, TILL_NAMES, TILL_FLOAT_CENTS, type DenominationCounts } from '../utils/registerCash';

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

const countNames = [...TILL_NAMES, "Buy Cash"];
type Stage = 'coins' | 'bills' | 'check';
const rollUnits=[25,10,5,1] as const;
const rollNames={25:'Quarters',10:'Dimes',5:'Nickels',1:'Pennies'};
const describeRolls=(counts:DenominationCounts)=>rollUnits.map(key=>rollNames[key]+': '+(counts[key]??0)).join(', ');
type Draft = {rolls?:DenominationCounts;stage?:Stage;step:number;counts:DenominationCounts[];notes:string};
const freshDraft = (): Draft => ({step:0,counts:Array.from({length:countNames.length},()=>({})),notes:''});
function readDraft(key: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Draft | null;
    // Preserve the rest of a draft made before half-dollar inputs were removed.
    if (Array.isArray(saved?.counts)) saved.counts.forEach(row=>{ delete row[50]; });
    if (!saved || !Number.isInteger(saved.step) || saved.step<0 || saved.step>countNames.length+1 || typeof saved.notes!=='string' ||
      !Array.isArray(saved.counts) || saved.counts.length!==countNames.length ||
      saved.counts.some(row=>!row || typeof row!=='object' || Array.isArray(row) || Object.entries(row).some(([key,value])=>
        !REGISTER_BILLS.includes(Number(key)) && !REGISTER_COINS.includes(Number(key)) ||
        !Number.isInteger(value) || value<0 || value>9999))) return freshDraft();
    if(saved.rolls && (!rollUnits.every(key=>Number.isInteger(saved.rolls?.[key]) && saved.rolls![key]>=0 && saved.rolls![key]<=9999))) delete saved.rolls;
    return saved;
  } catch { return freshDraft(); }
}

function TillWizard({ phase, workspace, draftKey, onSaved }: {phase:RegisterPhase;workspace:RegisterWorkspace;draftKey:string;onSaved:()=>void}) {
  const [initial] = useState(()=>readDraft(draftKey));
  const [stage,setStage]=useState<Stage>(initial.stage==='bills'||initial.stage==='check'?initial.stage:'coins');
  const [rolls,setRolls]=useState(initial.rolls);
  const rollTotal=rollUnits.reduce((sum,key)=>sum+(rolls?.[key]??0)*coinRollValues[key]*100,0);
  const rollCount=rollUnits.reduce((sum,key)=>sum+(rolls?.[key]??0),0);
  const setRoll=(key:number,n:number)=>setRolls(prev=>({1:0,5:0,10:0,25:0,...prev,[key]:n}));
  const [step,setStep] = useState(Math.min(initial.step,(phase==='closing'?TILL_COUNT:countNames.length)+(initial.rolls?1:0)));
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
    try { sessionStorage.setItem(draftKey,JSON.stringify({step,stage,counts,notes,rolls})); } catch { /* Counting still works without storage. */ }
  },[draftKey,step,stage,counts,notes,rolls]);
  const closing = phase==='closing';
  const rollStep = closing ? TILL_COUNT : countNames.length;
  const reviewStep=rollStep+1;
  const countingRolls=step===rollStep;
  const review = step===reviewStep;
  const buying = !closing && step===TILL_COUNT;
  const openingTill=!closing && step<TILL_COUNT;
  const coinsOnly=openingTill && stage==='coins';
  const checking=openingTill && stage==='check';
  const currentStep=closing?step+1:step<TILL_COUNT?step*3+['coins','bills','check'].indexOf(stage)+1:TILL_COUNT*3+(review?3:countingRolls?2:1);
  const totalSteps=closing?reviewStep+1:TILL_COUNT*3+3;
  const locked = !!request.current;
  const prior = workspace.previous_close;
  const tills = useMemo(()=>counts.slice(0,rollStep).map((denoms,index)=>{
    const kept = closing ? planTillFloat(denoms) : null;
    const cash = sumDenominations(denoms);
    const change = sumDenominations(denoms,REGISTER_COINS);
    const expected = index===TILL_COUNT ? workspace.buy_expected_cents :
      prior?.tills[index]?.retained_cents ?? TILL_FLOAT_CENTS+change%100;
    const retained = TILL_FLOAT_CENTS+change%100;
    const remove = Object.fromEntries(REGISTER_BILLS.map(bill=>[bill,(denoms[bill] ?? 0)-(kept?.[bill] ?? 0)]));
    return {denoms,kept,cash,change,expected,retained,remove,variance:cash-expected};
  }),[counts,closing,prior,rollStep,workspace.buy_expected_cents]);
  const drop = tills.reduce((sum,till)=>sum+(till.kept ? till.cash-till.retained : 0),0);
  const missingFloat = closing && tills.some(till=>!till.kept);
  const discrepancy = !closing && tills.some(till=>till.variance!==0);
  const till = tills[step];
  const needsBills=!closing && !countingRolls && !review && !coinsOnly && !REGISTER_BILLS.some(key=>till.denoms[key]!==undefined);
  const tillTotal = tills.slice(0,TILL_COUNT).reduce((sum,row)=>sum+row.cash,0);
  const empty = !rolls || tills.some(row=>!Object.keys(row.denoms).length);
  const complete = workspace.sessions.some(entry=>entry.business_day===workspace.day && entry.phase===phase);
  const closed = workspace.sessions.some(entry=>entry.business_day===workspace.day && entry.phase==='closing');
  if (complete || (!closing && closed)) return <Alert severity="info">{complete
    ? 'This business day already has an '+(closing?'closing':'opening')+' count. View it in the Register log.'
    : 'This business day is already closed.'}</Alert>;

  const go = (next: number, nextStage:Stage='coins') => {
    setStage(nextStage);
    setStep(next);
    setVerified(false);
    requestAnimationFrame(()=>heading.current?.scrollIntoView?.({block:'start'}));
  };
  const update = (denom:number, change:(previous:number)=>number) => setCounts(previous=>previous.map((row,index)=>
    index===step ? {...row,[denom]:Math.max(0,Math.min(9999,change(row[denom] ?? 0)))} : row));
  const back=()=>{
    if(openingTill && stage!=='coins')return go(step,checking?'bills':'coins');
    setEditingFromReview(false);
    if(editingFromReview)return go(reviewStep);
    go(step-1,!closing && step<=TILL_COUNT?'check':'coins');
  };
  const advance=()=>{
    if(coinsOnly)return go(step,'bills');
    if(openingTill && !checking)return go(step,'check');
    go(editingFromReview ? reviewStep : step+1);
    setEditingFromReview(false);
  };
  const nextLabel=coinsOnly?(till.change?'Count bills':'No coins · Count bills'):
    openingTill && !checking?'Check till':
    editingFromReview || countingRolls?'Review counts':step===rollStep-1?'Count safe rolls':
    closing?'Next till':step===TILL_COUNT-1?'Count Buy Cash':'Next: '+countNames[step+1];
  const fields = (label:string,denominations:number[]) => <Box component="section" aria-label={label}>
    <Typography variant="subtitle2">{label}</Typography>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},columnGap:3}}>
      {denominations.map(denom=><RegisterDenominationCounter key={denom} denomination={denom} count={till.denoms[denom]} disabled={locked}
        onSet={value=>update(denom,()=>value)} onStep={delta=>update(denom,count=>count+delta)} />)}
    </Box>
  </Box>;
  async function save() {
    if (!rolls || !verified || empty || busy || missingFloat || (discrepancy && !notes.trim())) return;
    request.current ??= intakeRequestId();
    setBusy(true);
    setError('');
    try {
      await finishRegisterSession(request.current,workspace.day,phase,tills.slice(0,TILL_COUNT).map(row=>({counts:row.denoms,kept:row.kept ?? undefined})),notes,closing ? undefined : counts[TILL_COUNT],rolls);
      try {sessionStorage.removeItem(draftKey);} catch { /* The server has already recorded the count. */ }
      onSaved();
    } catch (cause) { request.current=null; setError(counterError(cause,'Unable to save the count. Retry before starting a new one.')); }
    finally { setBusy(false); }
  }

  return <Stack component={Paper} variant="outlined" spacing={{xs:2,sm:2.5}}
    sx={{bgcolor:'background.paper',p:{xs:1.5,sm:3,md:4},pb:{xs:1,sm:2}}}>
    <Stack spacing={1}>
    <Typography ref={heading} variant="h2" sx={{scrollMarginTop:80}}>{review ? (closing ? 'Review Safe Deposit' : 'Review opening counts') : countingRolls?'Safe coin rolls':countNames[step]+(buying?'':' Register')}</Typography>
      <Typography variant="body2" color="text.secondary">Step {currentStep} of {totalSteps} · {review?'Verify and record':countingRolls?'Count full rolls in the safe. Leave loose coins and till cash out.':buying?'Count only the bills in the Buy Cash safe.':closing?'Count loose change first, then bills.':coinsOnly?'Count loose coins in this drawer. Leave bills for the next step.':checking?'Verify the total before moving on.':'Count the bills in this drawer. Your coins are already included.'}</Typography>
      <LinearProgress value={currentStep/totalSteps*100} variant="determinate" aria-label="Count progress" />
    </Stack>
    {error && <Alert severity="error">{error}</Alert>}
    {openingTill && !prior && <Alert severity="info">No prior close is on file. Check for $300.00 to $300.99 including coins.</Alert>}
    {countingRolls ? <>
      {rollUnits.map(key=>{
        const n=rolls?.[key]??0;
        return <Stack key={key} direction="row" alignItems="center" gap={0.5} sx={{borderBottom:1,borderColor:'divider',pb:1}}>
          <Box flex={1}>
            <Typography fontWeight={600}>{rollNames[key]}</Typography>
            <Typography variant="caption">{money(coinRollValues[key]*100)} per roll</Typography>
            <Typography variant="body2">{money(n*coinRollValues[key]*100)}</Typography>
          </Box>
          <IconButton aria-label={'Remove '+rollNames[key]} disabled={!n} onClick={()=>setRoll(key,n-1)}><Remove/></IconButton>
          <TextField size="small" sx={{width:72}} value={n||''} placeholder="0"
            slotProps={{htmlInput:{inputMode:'numeric','aria-label':rollNames[key]+' rolls',style:{textAlign:'center'}}}}
            onChange={event=>{if(/^\d{0,4}$/.test(event.target.value))setRoll(key,Number(event.target.value));}}/>
          <IconButton aria-label={'Add '+rollNames[key]} disabled={n>=9999} onClick={()=>setRoll(key,n+1)}><Add/></IconButton>
        </Stack>;
      })}
      {!rolls && <Button onClick={()=>setRoll(1,0)}>Confirm no rolls in safe</Button>}
    </> : review ? <>
      <Stack spacing={1.5}>{tills.map((row,index)=><Paper key={index} variant="outlined" sx={{p:{xs:1.5,sm:2}}}>
        <Stack direction="row" gap={1} justifyContent="space-between" alignItems="center">
          <Typography component="h3" variant="h6">{countNames[index]}</Typography>
          <Button size="small" sx={{minHeight:44}} aria-label={'Edit '+countNames[index]} disabled={locked} onClick={()=>{setEditingFromReview(true);go(index);}}>Edit</Button>
        </Stack>
        <Box component="dl" sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',
          sm:closing && row.kept?'repeat(3,minmax(0,1fr))':'repeat(2,minmax(0,1fr))'},gap:1,m:0}}>
          <ReviewAmount label="Counted" cents={row.cash} />
          {closing && row.kept && <>
            <ReviewAmount label="Keep in till" cents={row.retained} />
            <ReviewAmount label="Safe Deposit" cents={row.cash-row.retained} highlight />
          </>}
          {!closing && <ReviewAmount label={index===TILL_COUNT?'Buy Cash ledger':prior?'Expected from previous close':'Target including coins'} cents={row.expected} />}
        </Box>
        {closing ? row.kept ? <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" gap={0.75} mt={1.5}>
          <Typography variant="body2" fontWeight={600}>Keep:</Typography>
          {Object.entries(row.kept).filter(([,qty])=>qty>0).sort(([a],[b])=>Number(b)-Number(a))
            .map(([bill,qty])=><Chip key={bill} size="small" variant="outlined" label={denomination(Number(bill))+' x '+qty} />)}
          <Chip size="small" variant="outlined" label={money(row.change)+' in coins'} />
        </Stack> : <Alert severity="warning" sx={{mt:1}}>Cannot make a $300 float. Make change or resolve the shortage, then recount this till.</Alert>
          : <Typography mt={1} variant="body2" color={row.variance ? 'warning.main' : 'text.secondary'}>
            {row.variance ? money(row.variance)+' difference' : 'Matches expected amount'}
          </Typography>}
        {closing && row.kept && <Typography mt={1} variant="body2"><strong>Move to safe:</strong> {describe(row.remove)}</Typography>}
      </Paper>)}</Stack>
      <Box component="dl" sx={{m:0}}><ReviewAmount label="Three tills combined" cents={tillTotal} /></Box>
      {closing && !missingFloat && <Box component="dl" sx={{m:0}}>
        <ReviewAmount label="Total Safe Deposit" cents={drop} highlight />
      </Box>}
      {rolls && <Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography fontWeight={700}>Safe coin rolls: {rollCount} · {money(rollTotal)}</Typography>
          <Button aria-label="Edit safe rolls" onClick={()=>go(rollStep)} disabled={locked}>Edit</Button>
        </Stack>
        <Typography variant="body2">{describeRolls(rolls)}</Typography>
      </Box>}
      <TextField label={discrepancy ? 'Discrepancy notes' : 'Notes'} required={discrepancy} value={notes} disabled={locked}
        onChange={event=>setNotes(event.target.value)} slotProps={{htmlInput:{maxLength:500}}} />
      {!missingFloat && <FormControlLabel control={<Checkbox checked={verified} disabled={locked} onChange={event=>setVerified(event.target.checked)} />}
        label={closing ? drop ? 'I left the listed bills and coins in each till and completed the Safe Deposit.' : 'I left the listed bills and coins in each till. No Safe Deposit is needed.' : 'I verified all three tills and counted Buy Cash separately.'} />}
    </> : <>
      {buying && <Typography>Opening Buy Cash balance: {money(till.expected)}</Typography>}
      {!closing && !buying && prior && <Typography color="text.secondary">Expected from {prior.business_day} close: {money(till.expected)}</Typography>}
      {(closing||coinsOnly) && fields('Loose change',REGISTER_COINS)}
      {openingTill && !coinsOnly && <Typography>Coins counted: <strong>{money(till.change)}</strong></Typography>}
      {!coinsOnly && !checking && fields('Bills',REGISTER_BILLS)}
      {checking && <Stack spacing={1}>
        <Typography>Bills counted: <strong>{money(till.cash-till.change)}</strong></Typography>
        <Box component="dl" sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1}}>
          <ReviewAmount label="Expected" cents={till.expected}/>
          <ReviewAmount label="Counted" cents={till.cash}/>
        </Box>
        <Alert severity={till.variance?'warning':'success'}>{till.variance?
          money(Math.abs(till.variance))+(till.variance<0?' short':' over')+'. Recount now or explain the difference at final review.':'Count matches. Return the cash to this drawer.'}</Alert>
        <Button onClick={()=>go(step)}>Recount this till</Button>
      </Stack>}
      {closing ? till.kept ? <Alert severity="success">
        <strong>Leave {money(till.retained)} in {countNames[step]}</strong><br/>
        All coins ({money(till.change)}) and {describe(till.kept)}<br/>
        <strong>Set aside {money(till.cash-till.retained)}:</strong> {describe(till.remove)}
      </Alert> : <Alert severity="warning">{till.change>=30100 ? 'Coins alone exceed $300.99. Resolve the excess before closing.' :
        till.cash<30000 ? 'Count remaining cash or resolve the shortage.' : 'Make change and recount. These bills cannot complete the float.'}</Alert>
        : checking || coinsOnly ? null : buying && Object.keys(till.denoms).length>0 ? <Alert severity={till.variance?'warning':'success'}>
          {till.variance ? money(Math.abs(till.variance))+(till.variance<0?' short':' over')+'. Recount or explain the difference at review.' : 'Count matches.'}
        </Alert> : needsBills && <Button onClick={()=>update(100,()=>0)}>{buying?'Confirm Buy Cash is empty':'Confirm no bills in this till'}</Button>}
      {!checking && <Button sx={{alignSelf:'flex-start',minHeight:44}} disabled={locked || !till.cash} onClick={()=>setClearOpen(true)}>{buying?'Clear Buy Cash':'Clear this till'}</Button>}
    </>}
    <Stack spacing={1} sx={{position:'sticky',bottom:0,zIndex:2,bgcolor:'background.paper',borderTop:'1px solid',
      borderColor:'divider',pt:1,pb:'max(8px, env(safe-area-inset-bottom))'}}>
      {!review && <Stack direction="row" justifyContent="space-between" gap={1}>
        <Typography variant="body2">{countingRolls?rollCount+' rolls':countNames[step]}</Typography>
        <Typography fontWeight={700} aria-live="polite">{money(countingRolls?rollTotal:coinsOnly?till.change:till.cash)}</Typography>
      </Stack>}
      <Stack direction="row" gap={1} justifyContent="space-between" sx={{'& .MuiButton-root':{minHeight:48}}}>
        {(step>0||editingFromReview||stage!=='coins') && <Button variant="outlined" disabled={locked} onClick={back}>Back</Button>}
        {review ? <Button variant="contained" sx={{flex:1}} disabled={busy || empty || !verified || missingFloat || (discrepancy && !notes.trim())}
          onClick={()=>void save()}>{busy ? 'Saving...' : error ? 'Retry save' : closing ? 'Record closing' : 'Record opening'}</Button>
          : <Button variant="contained" sx={{flex:1}} disabled={countingRolls?!rolls:needsBills || (closing && !till.kept)} onClick={advance}>{nextLabel}</Button>}
      </Stack>
    </Stack>
    <Dialog open={clearOpen} onClose={()=>setClearOpen(false)} aria-labelledby="clear-till-title">
      <DialogTitle id="clear-till-title">Clear {countNames[step]}?</DialogTitle>
      <DialogContent>Other tills will keep their counts.</DialogContent>
      <DialogActions><Button onClick={()=>setClearOpen(false)}>Cancel</Button>
        <Button color="error" onClick={()=>{setCounts(rows=>rows.map((row,index)=>index===step ? {} : row));setClearOpen(false);go(step);}}>{buying?'Clear Buy Cash':'Clear till'}</Button></DialogActions>
    </Dialog>
  </Stack>;
}

function registerReceipt(row: RegisterCashSession) {
  return [
    'Register '+row.phase+' / '+row.business_day, row.staff_label+' / '+dateTime(row.recorded_at)+' ET',
    ...row.tills.map((till,index)=>TILL_NAMES[index]+': '+money(till.counted_cents)+' counted ('+describe(till.counts)+')'+
      (till.retained_cents!==undefined ? '; kept '+money(till.retained_cents)+' (all coins and '+describe(till.kept ?? {})+')'+'; Safe Deposit '+money(till.drop_cents ?? 0)
        : '; expected '+money(till.expected_cents ?? 0)+(till.matches?' (matched)':' (difference)'))),
    ...(row.safe_rolls ? [rollSummary(row.safe_rolls)] : []),
    ...(row.buy_cash ? [buySummary(row.buy_cash)] : []),
    'Total registers: '+money(row.counted_cents),
    ...(row.safe_drop_cents ? ['Safe Deposit: '+money(row.safe_drop_cents),row.bank_deposited_at
      ? 'Bank deposit: '+row.bank_staff_label+' / '+row.bank_reference+' / '+dateTime(row.bank_deposited_at)+' ET' : 'Awaiting bank deposit'] : []),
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

function rollSummary(snapshot:NonNullable<RegisterCashSession['safe_rolls']>){
  return 'Safe coin rolls: '+money(snapshot.counted_cents)+' ('+describeRolls(snapshot.counts)+'). Expected: '+money(snapshot.expected_cents)+'.';
}

function buySummary(buy: NonNullable<RegisterCashSession['buy_cash']>) {
  return 'Buy Cash: '+money(buy.counted_cents)+' ('+describe(buy.counts)+'). Expected: '+money(buy.expected_cents)+
    '. Difference: '+money(buy.counted_cents-buy.expected_cents)+'.';
}

function DailyLog({sessions}:{sessions:RegisterCashSession[]}) {
  const days = new Map<string,Partial<Record<RegisterPhase,RegisterCashSession>>>();
  for (const row of sessions) days.set(row.business_day,{...days.get(row.business_day),[row.phase]:row});
  const initials = (row?:RegisterCashSession)=> row
    ? <abbr title={row.staff_label}>{row.staff_label.trim().split(/\s+/).map(word=>word[0]).join('').toUpperCase()}</abbr> : '-';
  const amount = (value?:number)=>value===undefined?'-':money(value);
  const headers = ['Date',...TILL_NAMES.map(name=>'Open: '+name),'Buy Cash','Opener','Closing total','Deposit','Lead'];
  return <TableContainer component={Paper} variant="outlined">
    <Table size="small" aria-label="Daily register log" sx={{
      '& th, & td':{p:1,fontVariantNumeric:'tabular-nums'},
      '& th':{bgcolor:'#e3f5e7',fontWeight:700},'& th:nth-of-type(n+7)':{bgcolor:'#e2ecfa'},
      '@media(max-width:899px)':{
        '& thead':{display:'none'},'& table, & tbody, & tr':{display:'block'},
        '& td':{display:'flex',justifyContent:'space-between'},
        '& td:first-of-type':{bgcolor:'primary.main',color:'white'},
        '& td::before':{content:'attr(data-label)',fontWeight:600}
      }
    }}>
      <TableHead><TableRow>{headers.map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
      <TableBody>{Array.from(days,([day,{opening,closing}])=><TableRow key={day}>
        {[day,...TILL_NAMES.map((_,i)=>amount(opening?.tills[i]?.counted_cents)),amount(opening?.buy_cash?.counted_cents),
          initials(opening),amount(closing?.counted_cents),amount(closing?.safe_drop_cents),initials(closing)]
          .map((value,i)=><TableCell key={headers[i]} data-label={headers[i]}>{value}</TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
  </TableContainer>;
}

function RegisterLog({workspace,refresh}: {workspace:RegisterWorkspace;refresh:()=>void}) {
  const [selected,setSelected] = useState<RegisterCashSession[] | null>(null);
  const [checked,setChecked] = useState<string[]>([]);
  const batch = workspace.pending.filter(row=>checked.includes(row.id));
  const [reference,setReference] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [receiptMessage,setReceiptMessage] = useState('');
  return <Stack spacing={2}>
    {!!workspace.sessions.length && <><Typography variant="h2">Daily register log</Typography><DailyLog sessions={workspace.sessions}/></>}
    <Typography variant="h2">Safe Deposits awaiting bank deposit</Typography>
    {!workspace.pending.length && <Typography color="text.secondary">No pending Safe Deposits.</Typography>}
    {workspace.pending.map(row=><Paper key={row.id} variant="outlined" sx={{p:1.5}}>
      <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} justifyContent="space-between" alignItems="center">
        {workspace.can_deposit && workspace.pending.length>1 && <Checkbox checked={checked.includes(row.id)}
          slotProps={{input:{'aria-label':'Include '+row.business_day}}}
          onChange={(_,include)=>setChecked(ids=>include?[...ids,row.id]:ids.filter(id=>id!==row.id))}/>}
        <Typography>{row.business_day} / {row.staff_label} / <strong>{money(row.safe_drop_cents)}</strong></Typography>
        {workspace.can_deposit && <Button variant="outlined" onClick={()=>{setSelected([row]);setReference('');setError('');}}>Record bank deposit</Button>}
      </Stack>
    </Paper>)}
    {workspace.can_deposit && batch.length>1 && <Button variant="contained" onClick={()=>{setSelected(batch);setReference('');setError('');}}>
      Record {batch.length} deposits together · {money(batch.reduce((sum,row)=>sum+row.safe_drop_cents,0))}
    </Button>}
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
          <Typography variant="subtitle2">{TILL_NAMES[index]}: {money(till.counted_cents)}</Typography>
          <Typography variant="body2">{describe(till.counts)}</Typography>
          {row.phase==='closing' ? <Typography variant="body2">Kept {money(till.retained_cents ?? 0)} including {money(till.coins_cents)} change. Safe Deposit: {money(till.drop_cents ?? 0)}. Bills kept: {describe(till.kept ?? {})}.</Typography>
            : <Typography variant="body2">{till.matches ? 'Matched expected amount.' : 'Opening discrepancy.'} Expected: {money(till.expected_cents ?? 0)}.</Typography>}
        </Box>)}
        {row.safe_rolls && <Typography variant="body2">{rollSummary(row.safe_rolls)}</Typography>}
        {row.buy_cash && <Typography variant="body2">{buySummary(row.buy_cash)}</Typography>}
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
        <Typography>Confirm bank deposit of {money(selected.reduce((sum,row)=>sum+row.safe_drop_cents,0))} for {selected.map(row=>row.business_day).join(', ')}.</Typography>
        <TextField autoFocus label="Bank deposit reference" value={reference} disabled={busy} onChange={event=>setReference(event.target.value)}
          slotProps={{htmlInput:{maxLength:100}}} />
      </Stack></DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={()=>setSelected(null)}>Cancel</Button>
        <Button variant="contained" disabled={busy || !reference.trim()} onClick={async ()=>{
          setBusy(true);setError('');
          try {if(selected.length===1) await depositRegisterDrop(selected[0].id,reference.trim());
            else await depositRegisterBatch(selected.map(row=>row.id),reference.trim());
            setChecked([]);setSelected(null);refresh();}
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
      <Typography variant="h1">Opening &amp; Closing Procedures</Typography>
      {workspace && <Typography variant="body2" color="text.secondary">Business date: {workspace.day}</Typography>}
    </Stack>
    <Tabs value={tab} onChange={(_,value)=>setTab(value)} variant="scrollable" scrollButtons="auto" aria-label="Opening &amp; Closing Procedures views">
      <Tab value="opening" label="Opening" /><Tab value="closing" label="Closing" />
      <Tab value="log" label="Register log" /><Tab value="quick" label="Quick calculator" />
    </Tabs>
    {tab==='quick' ? <CashCalculator /> : error ? <Alert severity="error" action={<Button color="inherit" onClick={refresh}>Retry</Button>}>{error}</Alert>
      : loading || !workspace ? <CircularProgress size={24} aria-label="Loading register cash" />
      : tab==='log' ? <RegisterLog workspace={workspace} refresh={refresh} />
      : <TillWizard key={tab+workspace.day+(profile?.id ?? '')} draftKey={(tab==='opening'?'geekd.opening.v2.':'geekd.guided.till.')+(profile?.id ?? '')+'.'+workspace.day+'.'+tab}
        phase={tab} workspace={workspace} onSaved={()=>{setTab('log');refresh();}} />}
  </Stack></Container>;
}
