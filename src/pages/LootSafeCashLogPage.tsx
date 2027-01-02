import {getHeaders} from '../services/supabase/client';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import {
  Snackbar, Tab, Tabs, Pagination, Dialog, DialogContent, DialogTitle, IconButton, Tooltip, Alert, Box, Button, Chip, CircularProgress, Container, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import CalculateOutlined from '@mui/icons-material/CalculateOutlined';
import Refresh from '@mui/icons-material/Refresh';
import BankDepositDialog from '../components/BankDepositDialog';
import { LinkedBuySummaryDialog, type LinkedBuySelection } from '../components/LinkedBuySummaryDialog';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import SafeEntryDialog from '../components/SafeEntryDialog';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import MoreVert from '@mui/icons-material/MoreVert';
import Add from '@mui/icons-material/Add';
import { CashMovementDialog, coinRollValues } from '../components/CashMovementDialog';
import CashCountDialog from '../components/CashCountDialog';
import { cashSources, fetchCashCounts, type CashCount, fetchSafeHistory, type SafeHistory, type CountRow, fetchCashDay,  type CashDay, type CashLogEntry, type CashSource, type CashTotals } from '../services/supabase/cashLedger';
import { counterError } from '../services/supabase/counter';
import { formatMoney } from '../utils/buyFormatting';
import { fetchLootSafeCashEntries, type LootSafeCashEntryRecord } from './reservationSupabase';

const sourceKeys = Object.keys(cashSources) as CashSource[];
const emptyTotals: CashTotals = { opening: 0, closing: 0, deposits: 0, withdrawals: 0 };
const storeTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year:'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const showTime = (value: string) => storeTime.format(new Date(value));

const responsiveTable = {
  '& th':{color:'text.secondary',fontSize:12,fontWeight:600},
  '& td':{fontSize:13,py:1.5,overflowWrap:'anywhere'},
  '@media(max-width:799px)':{
    '& thead':{display:'none'}, '& tbody':{display:'block'},
    '& tr':{display:'block',borderBottom:'1px solid',borderColor:'divider',py:1},
    '& td':{display:'flex',justifyContent:'space-between',gap:1,py:0.5,px:1,border:0,textAlign:'right'},
    '& td::before':{content:'attr(data-label)',color:'text.secondary',flexShrink:0}
  }
};

function CountEntries({rows}:{rows:CountRow[]}) {
  if(!rows.length) return <Typography color="text.secondary">No counts for this selection.</Typography>;
  const labels=['Business date','Shift','Counted by','Source','Counted','Expected','Difference','Notes'];
  return <Table size="small" aria-label="Safe counts" sx={responsiveTable}>
    <TableHead><TableRow>{labels.map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
    <TableBody>{rows.map(row=>{
      const difference=(Math.round(row.counted_amount*100)-Math.round(row.expected_amount*100))/100;
      return <TableRow key={row.id}>
        <TableCell data-label="Business date">{row.business_day}</TableCell>
        <TableCell data-label="Shift"><Chip size="small" sx={{textTransform:'capitalize',bgcolor:row.phase==='opening'?'#e5edff':'#efe6ff'}} label={row.phase}/></TableCell>
        <TableCell data-label="Counted by"><Box>{row.staff_label}<Typography variant="caption" display="block">{showTime(row.counted_at)} ET</Typography></Box></TableCell>
        <TableCell data-label="Source">{cashSources[row.cash_source]}</TableCell>
        <TableCell data-label="Counted"><details><summary style={{cursor:'pointer',fontWeight:600}}>{formatMoney(row.counted_amount)}</summary>
          {Object.entries(row.quantities).map(([unit,n])=><div key={unit}>{
            unit.startsWith('roll_') ? unit.slice(5)+'c rolls' : row.cash_source==='coins'?unit+'c rolls':formatMoney(Number(unit)/100)
          } × {n}</div>)}
        </details></TableCell>
        <TableCell data-label="Expected">{formatMoney(row.expected_amount)}</TableCell>
        <TableCell data-label="Difference" sx={{color:difference<0?'error.main':difference>0?'warning.main':'success.main'}}>{difference>0?'+':''}{formatMoney(difference)}</TableCell>
        <TableCell data-label="Notes">{row.notes || '-'}</TableCell>
      </TableRow>;
    })}</TableBody>
  </Table>;
}

function CashEntries({ entries, empty, onOpenBuy, highlight }: {
  highlight?:boolean;
  entries: (CashLogEntry & {kind?:string})[]; empty: string;
  onOpenBuy: (selection:LinkedBuySelection) => void;
}) {
  if (!entries.length) return <Typography color="text.secondary">{empty}</Typography>;
  return <TableContainer component={Paper} variant="outlined">
    <Table size="small" aria-label="Cash movements" sx={[responsiveTable, {
      '@media(min-width:800px)':{'& td':{py:1}},
      '@media(max-width:799px)':{'& td[data-mobile-empty]':{display:'none'}},
    }]}>
      <TableHead><TableRow>
        {['Date / time (ET)', 'Source', 'Type', 'Movement', 'Linked Buy', 'Employee', 'Cash in', 'Cash out'].map(column =>
          <TableCell key={column} align={column.startsWith('Cash ') ? 'right' : 'left'}>{column}</TableCell>)}
      </TableRow></TableHead>
      <TableBody>{entries.map(entry => {
        const source = entry.cash_source ?? 'buy';
        const kind = entry.kind ?? 'Buy';
        const buyId = entry.buy_transaction_id;
        const movement = [
          kind === 'Buy' && entry.reason?.trim().toLowerCase() === 'buy' ? null : entry.reason,
          entry.direction === 'internal' ? `${formatMoney(entry.amount)} moved from tills to safe` : null,
          entry.coin_rolls ? `${entry.coin_rolls} rolls (${entry.coin_denomination}c coins)` : null,
          kind === 'Buy' && entry.notes?.trim().toLowerCase() === 'cash pulled from safe for buy bag' ? 'Cash added to buy' : entry.notes,
        ].filter(Boolean);
        return <TableRow sx={highlight?{bgcolor:'#def9e5'}:undefined} key={entry.id+':'+entry.direction}>
          <TableCell data-label="Date / time" sx={{ whiteSpace: 'nowrap' }}>{showTime(entry.entry_at)}</TableCell>
          <TableCell data-label="Source">{cashSources[source]}</TableCell>
          <TableCell data-label="Type"><Chip size="small" label={kind} /></TableCell>
          <TableCell data-label="Movement" data-mobile-empty={!movement.length || undefined}>
            {movement.join(' · ') || '-'}
          </TableCell>
          <TableCell data-label="Linked Buy" data-mobile-empty={!buyId || undefined}>
            {buyId ? <Button size="small" aria-label={'Open buy '+buyId} aria-haspopup="dialog"
              sx={{whiteSpace:'nowrap','@media(max-width:799px)':{minHeight:44}}} onClick={() =>
                onOpenBuy({buyId,movement:entry.direction === 'internal' ? undefined : {amount:entry.amount,direction:entry.direction}})
              }>Open Buy</Button> : '-'}
          </TableCell>
          <TableCell data-label="Employee">{entry.staff_label || 'Not recorded'}</TableCell>
          <TableCell data-label="Cash in" align="right" sx={{color:'success.main'}}>{entry.direction !== 'out' ? formatMoney(entry.amount) : '-'}</TableCell>
          <TableCell data-label="Cash out" align="right" sx={{color:'error.main'}}>{entry.direction === 'out' ? formatMoney(-entry.amount) : '-'}</TableCell>
        </TableRow>;
      })}</TableBody>
    </Table>
  </TableContainer>;
}

export function LinkedBuyCashLogPage() {
  const { buyId, entryId } = useParams({ strict: false });
  return <LootSafeCashLogPage buyId={buyId} entryId={entryId} />;
}

function LinkedCashEntries({ buyId, entryId, onOpenBuy }: {
  buyId: string; entryId?: string; onOpenBuy: (selection:LinkedBuySelection) => void;
}) {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<LootSafeCashEntryRecord[] | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setEntries(null);
    setError('');
    (entryId ? fetchLootSafeCashEntries(buyId, entryId) : fetchLootSafeCashEntries(buyId))
      .then(rows => { if (active) setEntries(rows); })
      .catch(cause => { if (active) setError(counterError(cause, 'Unable to load buy cash entries.')); });
    return () => { active = false; };
  }, [buyId, entryId, version]);
  return <Stack spacing={2}>
    <Typography variant="h1">Buy cash log</Typography>
    <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
      {entryId && <Button variant="outlined" onClick={() => void navigate({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId } })}>All Cash Entries for This Buy</Button>}
      <Button variant="outlined" onClick={() => void navigate({ to: '/loot-tracker/SafeCashLog' })}>Cash log</Button>
      <Button variant="contained" aria-haspopup="dialog" onClick={() => onOpenBuy({ buyId })}>Open Buy</Button>
    </Stack>
    {error ? <Alert severity="error" action={<Button onClick={() => setVersion(n => n + 1)}>Retry</Button>}>{error}</Alert>
      : entries ? <CashEntries highlight={!!entryId} entries={entries} onOpenBuy={onOpenBuy} empty={entryId ? 'This cash entry was not found for this buy.' : 'No cash entries linked to this buy yet.'} />
      : <CircularProgress size={24} aria-label="Loading buy cash entries" />}
  </Stack>;
}

const presets = ['All Time','Today','Yesterday','This Week','This Month','Last Month'];
function rangeFor(preset:string,today:string):[string,string] {
  const date=new Date(today+'T00:00:00Z');
  const day=(d:number)=>new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),d)).toISOString().slice(0,10);
  switch(preset){
    case 'Today': return [today,today];
    case 'Yesterday': return [day(date.getUTCDate()-1),day(date.getUTCDate()-1)];
    case 'This Week': return [day(date.getUTCDate()-date.getUTCDay()),today];
    case 'This Month': return [day(1),today];
    case 'Last Month': return [day(0).slice(0,7)+'-01',day(0)];
    default:return ['',''];
  }
}

function DailyCashLedger({onOpenBuy,showCounts}: {showCounts:boolean;onOpenBuy:(selection:LinkedBuySelection)=>void}) {
  const {profile}=useEmployeeAuth();
  const employee=profile?.display_name??'';
  const [posting,setPosting]=useState(false);
  const [notice,setNotice]=useState('');
  async function postSummary(){
    if(posting)return;
    setPosting(true);
    try{
      const response=await fetch('/.netlify/functions/post-safe-summary',{method:'POST',headers:getHeaders(),signal:AbortSignal.timeout(60000)});
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw new Error('Run the Netlify function server and configure the Discord webhook first.');
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Could not post the summary.');
      setNotice(data.completed+' completed, '+data.open+' open. Estimated Buy Cash: '+formatMoney(data.bills));
      setAction(null);
    }catch(e){setNotice(e instanceof Error?e.message:'Unable to post the summary.');}
    finally{setPosting(false);}
  }
  const [bankOpen,setBankOpen]=useState(false);
  const [newEntry,setNewEntry]=useState(false);
  const [counts,setCounts]=useState(showCounts);
  const navigate=useNavigate();
  const canEnter=['lead','card_supervisor','manager','super_admin'].includes(profile?.role||'');
  const [report,setReport]=useState<CashDay|null>(null);
  const [todayCounts,setTodayCounts]=useState<CashCount[]>([]);
  const [countError,setCountError]=useState('');
  const [history,setHistory]=useState<SafeHistory|null>(null);
  const [preset,setPreset]=useState(showCounts?'All Time':'Today');
  const [custom,setCustom]=useState<[string,string]>(['','']);
  const [kind,setKind]=useState('');
  const [filter,setFilter]=useState('');
  const [page,setPage]=useState(0);
  const [action,setAction]=useState<'entry'|'count'|null>(null);
  const [countSource,setCountSource]=useState<CashSource|null>(null);
  const [source,setSource]=useState<Exclude<CashSource,'coins'>>('register');
  const [movement,setMovement]=useState<{source:CashSource;mode:'deposit'|'withdraw'|'transfer'}|null>(null);
  const [error,setError]=useState('');
  const [version,setVersion]=useState(0);
  const refresh=()=>setVersion(v=>v+1);
  const [start,end]=preset==='Custom'?custom:report?rangeFor(preset,report.current_day):['',''];
  useEffect(()=>{
    let active=true;
    setError('');
    setReport(null);
    fetchCashDay(null).then(data=>{if(active)setReport(data);})
      .catch(cause=>{if(active)setError(counterError(cause,'Unable to load balances.'));});
    return ()=>{active=false;};
  },[version]);
  useEffect(()=>{
    if(!report)return;
    let active=true;
    setHistory(null);
    if(start && end && start>end){setError('Choose an end date on or after the start date.');return;}
    setError('');
    fetchSafeHistory(counts,start,end,filter,kind,page).then(data=>{if(active)setHistory(data);})
      .catch(cause=>{if(active)setError(counterError(cause,'Unable to load the log.'));});
    return ()=>{active=false;};
  },[report,counts,start,end,filter,kind,page]);
  useEffect(()=>{
    if(!report || (!counts && preset!=='All Time'))return;
    let active=true;
    setTodayCounts([]);
    setCountError('');
    fetchCashCounts(report.current_day).then(rows=>{if(active)setTodayCounts(rows);})
      .catch(cause=>{if(active)setCountError(counterError(cause,'Unable to load current counts.'));});
    return ()=>{active=false;};
  },[report,counts,preset]);
  const totals=(key:CashSource)=>report?.totals[key]??emptyTotals;
  const total=(field:'opening'|'closing')=>sourceKeys.reduce((sum,key)=>sum+Math.round(Number(totals(key)[field])*100),0)/100;
  const resetRange=(next:string)=>{setPreset(next);setPage(0);setCustom(['','']);};
  const saved=()=>{
    setNewEntry(false);setAction(null);setMovement(null);setCountSource(null);
    setFilter('');setKind('');resetRange('Today');refresh();
  };
  const latest=(phase:CountRow['phase'])=>{
    const key=(filter || 'buy') as CashSource;
    const row=todayCounts.find(item=>item.phase===phase && item.cash_source===key);
    return [row?formatMoney(row.counted_amount):'-',cashSources[key]+' · Today'+(row?' · '+row.staff_label:' · Not counted')];
  };
  const metrics=history?.counts ? [
    ['Deposits in safe',history.pending,'Awaiting bank deposit'],
    ['Deposit value in safe',formatMoney(history.pending_value),'Current total'],
    ['Opening count',...latest('opening')],['Closing count',...latest('closing')]
  ] : history ? [
    ...(preset==='All Time'?[['Opening count',...latest('opening')],['Closing count',...latest('closing')]]:[
      ['Cash in',formatMoney(history.cash_in),'Selected movements'],
      ['Buy cash out',formatMoney(history.buy_paid),'Buy payments only'],
    ]),
    ['Available Buy Cash',formatMoney(totals('buy').closing),'Latest count plus movements'],
    ['Number of buys',history.buys,'Distinct paid buys'],
    ['Average per buy',formatMoney(history.buys?history.buy_paid/history.buys:0),'Cash paid per buy'],
  ] : [];
  return <Stack spacing={2.5}>
    <Stack direction="row" alignItems="center" gap={1.5} useFlexGap flexWrap="wrap">
      <Tabs value={counts?1:0} aria-label="Safe log views" onChange={(_,value)=>{
        void navigate({to:value===1?'/loot-tracker/SafeCashLog/Counts':'/loot-tracker/SafeCashLog'});
        setCounts(value===1);setFilter('');setKind('');resetRange(value===1?'All Time':'Today');
      }} sx={{bgcolor:'background.paper',borderRadius:1,p:0.5,minHeight:0,
        '& .MuiTabs-indicator':{display:'none'},'& .MuiTab-root':{minHeight:44,px:1.5,py:1,borderRadius:1},
        '& .MuiTab-root.Mui-selected':{bgcolor:'primary.main',color:'white'}}}>
        <Tab icon={<ReceiptLongOutlined fontSize="small"/>} iconPosition="start" label="Cash Logs"/>
        <Tab icon={<CalculateOutlined fontSize="small"/>} iconPosition="start" label="Safe Counts"/>
      </Tabs>
      <Typography variant="h1" sx={{flex:'1 1 220px'}}>{counts?'Safe Count Summary':'Cash Log'}</Typography>
      <Tooltip title="Refresh"><IconButton aria-label="Refresh" onClick={refresh}><Refresh/></IconButton></Tooltip>
      {counts && canEnter && <Button variant="outlined" startIcon={<CalculateOutlined/>} disabled={!report} onClick={()=>setCountSource('buy')}>Count Safe</Button>}
      <Tooltip title={counts?'Other counts':'More cash actions'}><span><IconButton aria-label={counts?'Other counts':'More cash actions'} disabled={!report||!canEnter} onClick={()=>setAction(counts?'count':'entry')}><MoreVert/></IconButton></span></Tooltip>
      {!counts&&(profile?.role==='manager'||profile?.role==='super_admin') && <Button variant="outlined" disabled={!report}
        startIcon={<AccountBalanceOutlined/>} onClick={()=>setBankOpen(true)}>Create New Bank Deposit</Button>}
      {counts&&!canEnter&&<Chip label="Read only"/>}
      {!counts && (canEnter?<Button startIcon={<Add/>} variant="contained" disabled={!report} onClick={()=>setNewEntry(true)}>New Entry</Button>:<Chip label="Read only"/> )}
    </Stack>
    {report && <Paper sx={{p:2}}>
      <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
        {presets.map(label=><Button key={label} size="small" variant={preset===label?'contained':'outlined'} onClick={()=>resetRange(label)}>{label}</Button>)}
      </Stack>
      <Stack mt={2} direction="row" useFlexGap flexWrap="wrap" gap={1.5}>
        <TextField size="small" type="month" label="Specific month" value={preset==='Custom' && start.endsWith('-01') && end.slice(0,7)===start.slice(0,7)?start.slice(0,7):''}
          slotProps={{inputLabel:{shrink:true},htmlInput:{max:report.current_day.slice(0,7)}}}
          onChange={event=>{
            const month=event.target.value;
            if(!month){resetRange('All Time');return;}
            const [year,m]=month.split('-').map(Number);
            const last=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
            setCustom([month+'-01',last>report.current_day?report.current_day:last]);setPreset('Custom');setPage(0);
          }}/>
        {['From','Through'].map((label,i)=><TextField key={label} size="small" label={label} type="date" value={i?end:start}
          sx={{flex:'0 1 170px'}} slotProps={{inputLabel:{shrink:true},htmlInput:{max:report.current_day}}}
          onChange={event=>{setCustom(i?[start,event.target.value]:[event.target.value,end]);setPreset('Custom');setPage(0);}}/>)}
        <TextField select size="small" label="Source" value={filter} sx={{minWidth:165}}
          onChange={event=>{setFilter(event.target.value);setPage(0);}} slotProps={{select:{displayEmpty:true},inputLabel:{shrink:true}}}>
          <MenuItem value="">All sources</MenuItem>
          {sourceKeys.map(key=><MenuItem key={key} value={key}>{cashSources[key]}</MenuItem>)}
        </TextField>
        <Button onClick={()=>{setKind('');setFilter('');resetRange('All Time');}}>Clear</Button>
      </Stack>
    </Paper>}
    {!counts&&<Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center">
     <Typography variant="body2">Show:</Typography>
     {['Buy','Cash for Safe','Deposit','Bank Deposit','Coins','Other','Transfer'].map((label,_,all)=>{
       const selected=kind?kind.split(','):all;
       const on=selected.includes(label);
       return <Button key={label} aria-pressed={on} size="small" variant={on?'contained':'outlined'} onClick={()=>{
         const next=on?selected.filter(i=>i!==label):[...selected.filter(i=>i!=='none'),label];
         setKind(next.length===all.length?'':next.join(',')||'none');setPage(0);
       }}>{label}</Button>;
     })}
    </Stack>}
    {error && <Alert severity="error">{error}</Alert>}
    {counts && countError && <Alert severity="warning">{countError}</Alert>}
    {!error && (!report || !history) && <CircularProgress size={24}/>}
    {report && history && history.counts===counts && !error && <>
      {report.pending_value!==undefined && <Paper sx={{p:2,bgcolor:'primary.main',color:'white'}}>
        <Stack direction="row" gap={3} useFlexGap flexWrap="wrap">
         {([['Estimated safe total',Number(totals('buy').closing)+Number(report.pending_value)+Number(totals('coins').closing)],
           ['Buy cash · bills',totals('buy').closing],['Unbanked deposits',report.pending_value],['Coin rolls',totals('coins').closing]] as const)
          .map(([name,value])=><Box key={name} flex="1 1 150px"><Typography variant="body2">{name}</Typography><Typography variant="h2">{formatMoney(value)}</Typography></Box>)}
        </Stack>
        {totals('buy').expected===null&&<Alert severity="warning">No Buy Cash baseline. Count the safe before relying on this estimate.</Alert>}
      </Paper>}
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',md:'repeat(4,minmax(0,1fr))'},gap:1.5}}>
        {metrics.map(([label,value,hint],i)=><Paper key={label} sx={{p:2,borderLeft:4,borderColor:['#407cff','#28a66b','#7664d9','#ed971f'][i],overflowWrap:'anywhere'}}>
          <Typography fontSize={21} fontWeight={700}>{value}</Typography><Typography variant="body2">{label}</Typography>
          <Typography variant="caption" color="text.secondary">{hint}</Typography>
        </Paper>)}
      </Box>
      {!counts && <Paper sx={{p:2,display:'flex',alignItems:'center',gap:1,flexWrap:'wrap'}}>
        <Typography variant="subtitle2" sx={{mr:'auto'}}>Current coin rolls · {Object.values(report.rolls).reduce((n,q)=>n+Number(q),0)} rolls · {['25','10','5','1'].map((d,i)=>'QDNP'[i]+(report.rolls[d]??0)).join(' ')} · {formatMoney(totals('coins').closing)}</Typography>
        {Object.keys(coinRollValues).reverse().map(coin=><Chip key={coin} label={coin+'c: '+(report.rolls[coin]??0)+' rolls'}/>)}
      </Paper>}
      <Paper sx={{p:{xs:1,sm:2.5}}}>
        <Typography variant="h2">{counts?'Safe Counts':'Log Entries'}</Typography>
        <Typography variant="body2" color="text.secondary" mb={2}>{history.total} records · Eastern time{!history.counts && ' · Cash in: '+formatMoney(history.cash_in)}</Typography>
        {history.counts?<CountEntries rows={history.rows}/>:<CashEntries entries={history.rows} onOpenBuy={onOpenBuy} empty="No cash movements for this selection."/>}
        {history.total>50 && <Pagination sx={{mt:2}} size="small" siblingCount={0} count={Math.ceil(history.total/50)} page={page+1} onChange={(_,n)=>setPage(n-1)}/>}
      </Paper>
      {!counts && report.pending_value===undefined && <Box>
        <Typography variant="h2" mb={1}>Today's balances · {report.current_day}</Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Daily cash balances" sx={{ minWidth: 525 }}>
            <TableHead><TableRow>{['Source','Starting','In','Out','Current'].map((label, i) =>
              <TableCell key={label} align={i ? 'right' : 'left'}>{label}</TableCell>)}</TableRow></TableHead>
            <TableBody>
              {sourceKeys.map(key => <TableRow key={key}>
                <TableCell component="th" scope="row">{cashSources[key]}</TableCell>
                {(['opening','deposits','withdrawals','closing'] as const).map(field =>
                  <TableCell key={field} align="right">{formatMoney(totals(key)[field])}</TableCell>)}
              </TableRow>)}
              <TableRow sx={{ '& > *': { fontWeight: 700 } }}>
                <TableCell component="th" scope="row">All cash</TableCell>
                <TableCell align="right">{formatMoney(total('opening'))}</TableCell>
                <TableCell colSpan={2} />
                <TableCell align="right">{formatMoney(total('closing'))}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        <Typography variant="caption" color="text.secondary">Expected balances from recorded movements. Transfers do not change all-cash totals.</Typography>
        {sourceKeys.some(key => Number(totals(key).closing) < 0) && <Alert severity="warning" sx={{ mt: 1 }}>A source has a negative balance. Verify its opening cash and recorded movements.</Alert>}
      </Box>
      }
    </>}
    <Snackbar open={!!notice} message={notice} onClose={()=>setNotice('')} autoHideDuration={8000}/>
    <Dialog open={!!action && !movement && !countSource} onClose={()=>setAction(null)} fullWidth maxWidth="xs">
      <DialogTitle>{action==='count'?'Other counts':'More cash actions'}</DialogTitle>
      <DialogContent><Stack spacing={1.5} pt={1}>
        {action==='count'&&<>
          {(profile?.role==='manager'||profile?.role==='super_admin')&&<Button variant="contained" onClick={()=>{setAction(null);setBankOpen(true);}}>Bank Deposit</Button>}
          <Button variant="outlined" disabled={posting} onClick={()=>void postSummary()}>{posting?'Posting...':'Post Daily Summary'}</Button>
        </>}
        {action==='count'?sourceKeys.map(key=><Button variant="outlined" key={key} onClick={()=>setCountSource(key)}>Count {cashSources[key].toLowerCase()}</Button>):<>
        <TextField select label="Cash source" size="small" value={source} sx={{ minWidth: 160 }}
          onChange={event => setSource(event.target.value as typeof source)}>
          {sourceKeys.filter(key => key !== 'coins').map(key => <MenuItem key={key} value={key}>{cashSources[key]}</MenuItem>)}
        </TextField>
        <Button variant="contained"  onClick={() => setMovement({source,mode:'deposit'})}>Deposit cash</Button>
        <Button variant="outlined"  onClick={() => setMovement({source,mode:'withdraw'})}>Withdraw cash</Button>
        <Button variant="outlined"  onClick={() => setMovement({source,mode:'transfer'})}>Transfer cash</Button>
        <Button variant="outlined" onClick={()=>setMovement({source:'coins',mode:'deposit'})}>Add coin rolls</Button>
        <Button variant="outlined" disabled={!Object.values(report?.rolls??{}).some(n=>n>0)}
          onClick={()=>setMovement({source:'coins',mode:'withdraw'})}>Send rolls to register</Button>
        </>}
        <Button onClick={()=>setAction(null)}>Cancel</Button>
      </Stack></DialogContent>
    </Dialog>
    {bankOpen && <BankDepositDialog employee={employee} onClose={()=>setBankOpen(false)}
      onSaved={()=>{setBankOpen(false);saved();}}/>}
    {newEntry && <SafeEntryDialog inventory={report?.rolls ?? {}} employee={employee} onClose={()=>setNewEntry(false)} onSaved={saved}/>}
    {movement && <CashMovementDialog {...movement} inventory={report?.rolls ?? {}} onClose={()=>setMovement(null)} onSaved={saved}/>}
    {countSource && report && <CashCountDialog employee={employee} saved={todayCounts} source={countSource} day={report.current_day} totals={totals(countSource)}
      onClose={()=>setCountSource(null)} onSaved={saved}/>}
  </Stack>;
}

export default function LootSafeCashLogPage({ buyId, entryId,showCounts=false }: {showCounts?:boolean; buyId?: string; entryId?: string }) {
  const [linkedBuy,setLinkedBuy]=useState<LinkedBuySelection|null>(null);
  return <Container maxWidth="xl" sx={{ py: { xs: 2.5, md: 4 } }}>
    {buyId ? <LinkedCashEntries buyId={buyId} entryId={entryId} onOpenBuy={setLinkedBuy} /> : <DailyCashLedger key={String(showCounts)} showCounts={showCounts} onOpenBuy={setLinkedBuy} />}
    {linkedBuy && <LinkedBuySummaryDialog key={linkedBuy.buyId} selection={linkedBuy} onClose={()=>setLinkedBuy(null)} />}
  </Container>;
}
