import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  Alert, Box, Button, Chip, CircularProgress, Container, Dialog, DialogActions, DialogContent,
  DialogTitle, Divider, IconButton, Paper, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import Schedule from '@mui/icons-material/Schedule';
import StyleOutlined from '@mui/icons-material/StyleOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import ArrowForward from '@mui/icons-material/ArrowForward';
import PlayArrow from '@mui/icons-material/PlayArrow';
import Refresh from '@mui/icons-material/Refresh';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { counterError, fetchBuyDesk, startNextBuy, type BuyDesk, type DeskBuy, type DeskReview } from '../services/supabase/counter';
import { authorizeLootBuy } from '../services/supabase/payments';
import { formatMoney } from '../utils/buyFormatting';
import { LootBuyPhotos } from '../components/LootBuyPhotos';

function age(when: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(when)) / 60000));
  const hours = Math.floor(minutes/60);
  return hours >= 24 ? Math.floor(hours/24)+'d '+hours%24+'h' : hours ? hours+'h '+minutes%60+'m' : minutes+'m';
}

function BuyLine({ buy, resume }: { buy: DeskBuy; resume?: () => void }) {
  return <Stack direction="row" gap={2} alignItems="center" py={1.5}>
    <Box sx={{flex:1, minWidth:0, overflowWrap:'anywhere'}}>
      <Typography component="a" color="primary" href={'/loot-tracker/Customers?search='+encodeURIComponent(buy.name)} fontWeight={650}>{buy.name}</Typography>
      {Date.now()-Date.parse(buy.submitted_at)>14*86400000&&<Chip label="High priority" size="small" color="warning"/>}
      <Typography variant="body2" color="text.secondary">{buy.buy_type}</Typography>
    </Box>
    {resume ? <Button variant="outlined" onClick={resume}>Resume</Button> :
      <Tooltip title={new Date(buy.submitted_at).toLocaleString()}>
        <Typography component="time" dateTime={buy.submitted_at} sx={{fontVariantNumeric:'tabular-nums',fontWeight:600}}>{age(buy.submitted_at)}</Typography>
      </Tooltip>}
  </Stack>;
}

function PurchaseReport({ report, days, select }: {
  report: NonNullable<BuyDesk['report']>; days:number; select:(days:number)=>void;
}) {
  const max = Math.max(1, ...report.daily.map(d=>d.total));
  return <Paper component="section" sx={{p:2.5}}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
      <Typography variant="h3">Completed purchases</Typography>
      <ToggleButtonGroup exclusive size="small" value={days} aria-label="Purchase period" onChange={(_,value)=>{if(value)select(value);}}>
        {[1,7,30].map(n=><ToggleButton key={n} value={n} sx={{px:1.25,minHeight:38}}>{n===1?'Today':n+' days'}</ToggleButton>)}
      </ToggleButtonGroup>
    </Stack>
    <Typography variant="body2" color="text.secondary" sx={{mt:2}}>Paid to sellers</Typography>
    <Typography variant="h1" component="p" sx={{fontSize:30,mt:0.25,overflowWrap:'anywhere'}}>{formatMoney(report.paid)}</Typography>
    {days>1 && report.count>0 && <>
      <Box role="group" aria-label="Daily payouts" sx={{mt:2,display:'flex',alignItems:'end',gap:0.5,height:74,borderBottom:'1px solid',borderColor:'divider'}}>
        {report.daily.map(d=>{
          const label=d.day+': '+d.count+' buys, '+formatMoney(d.total);
          return <Tooltip key={d.day} title={label} enterTouchDelay={0}>
            <Box tabIndex={0} aria-label={label} role="img" sx={{flex:1,display:'flex',alignItems:'end',height:'100%'}}>
              <Box sx={{width:'100%',height:d.total?Math.max(4,100*d.total/max)+'%':3,
                bgcolor:!d.total?'divider':d.day===report.daily.at(-1)?.day?'success.main':'primary.main',borderRadius:'3px 3px 0 0'}} />
            </Box>
          </Tooltip>;
        })}
      </Box>
      <Stack direction="row" justifyContent="space-between" color="text.secondary">
        <Typography variant="caption">{report.daily[0]?.day.slice(5).replace('-','/')}</Typography>
        <Typography variant="caption">Today</Typography>
      </Stack>
    </>}
    <Stack spacing={1} component="dl" sx={{mb:0,pt:2,borderTop:'1px solid',borderColor:'divider'}}>
      {[
        ['Buys completed',String(report.count)],
        ['Market value',formatMoney(report.market)],
        ['Paid vs. market',report.market?(100*report.paid/report.market).toFixed(1)+'%':'Not available'],
        ['Average payout',report.count?formatMoney(report.paid/report.count):'Not available'],
      ].map(([label,value])=><Stack direction="row" justifyContent="space-between" gap={1} key={label}>
        <Typography component="dt" color="text.secondary">{label}</Typography>
        <Typography component="dd" fontWeight={600} sx={{m:0}}>{value}</Typography>
      </Stack>)}
    </Stack>
  </Paper>;
}

export default function LootDashboardPage() {
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
  const [days, setDays] = useState(7);
  const [revision,setRevision] = useState(0);
  const [result,setResult] = useState<{ desk:BuyDesk; days:number; staff?: string | null } | null>(null);
  const [error,setError] = useState('');
  const [loadError,setLoadError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [review,setReview] = useState<DeskReview | null>(null);
  const staff=profile?.staff_profile_id;
  const desk=result?.staff===staff ? result?.desk : null;
  useEffect(()=>{
    if(!staff) return;
    let active=true;
    let timer:number;
    const load=async()=>{
      try {
        const data=await fetchBuyDesk(days);
        if(active){setResult({desk:data,days,staff});setLoadError('');}
      } catch(cause){
        if(active) setLoadError(counterError(cause,'Could not refresh the buy dashboard.'));
      } finally {
        if(active) timer=window.setTimeout(load,20000);
      }
    };
    void load();
    return ()=>{active=false;window.clearTimeout(timer);};
  },[staff,days,revision]);

  function refresh(){setRevision(v=>v+1);}
  async function run(action:()=>Promise<void>){
    setError('');setMessage('');setBusy(true);
    try {await action();}
    catch(cause){setError(counterError(cause,'Could not update the buy. Please refresh and try again.'));}
    finally {setBusy(false);refresh();}
  }
  const openPricing=(buyId:string)=>navigate({to:'/loot-tracker/BuyLog/InProgress',search:{buyId}});
  const openBuy=(buyId:string)=>navigate({to:'/loot-tracker/BuyLog/Entry/$buyId',params:{buyId},search:{from:'dashboard'}});
  const openIntake=()=>navigate({to:'/loot-tracker/NewBuyEntry'});
  return <Container maxWidth="xl" sx={{py:{xs:2.5,md:4}}}>
    <Stack spacing={2.5}>
      <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
        <Typography variant="h1" sx={{flex:1,minWidth:160}}>Buy dashboard</Typography>
        <Tooltip title="Refresh dashboard"><IconButton aria-label="Refresh dashboard" onClick={refresh}><Refresh /></IconButton></Tooltip>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openIntake}>New Buy Log Entry</Button>
      </Stack>
      {loadError && <Alert severity="error" action={<Button onClick={refresh}>Retry</Button>}>{loadError}</Alert>}
      {error && !review && <Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}
      {message && <Alert severity="success" onClose={()=>setMessage('')}>{message}</Alert>}
      {!desk && !loadError && <CircularProgress aria-label="Loading dashboard" />}
      {desk && <>
        {!!desk.held&&<Alert severity="warning" action={<Button href="/loot-tracker/BuyLog">Review</Button>}>{desk.held} historical payments need reconciliation. Excluded from ready and payment counts.</Alert>}
        {desk.periods&&<Box sx={{display:'grid',gap:1.5,gridTemplateColumns:{xs:'1fr 1fr',md:'repeat(4,minmax(0,1fr))'}}}>
          {[["Today's buys ("+desk.periods.transactions+')',formatMoney(desk.periods.today)],['This week',formatMoney(desk.periods.week)],['This month',formatMoney(desk.periods.month)],['Avg payout',desk.periods.average===null?'N/A':desk.periods.average+'%']].map(([label,value])=>
            <Paper key={label} sx={{p:2,overflowWrap:'anywhere'}}><Typography variant="body2">{label}</Typography><Typography variant="h2">{value}</Typography></Paper>)}
        </Box>}
        {desk.submitted>0 && <Alert severity="info" action={<Button onClick={openIntake}>Review intake</Button>}>
          {desk.submitted} tablet {desk.submitted===1?'submission':'submissions'} waiting for staff
        </Alert>}
        <Paper sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2, minmax(0,1fr))',md:'repeat(4, minmax(0,1fr))'},overflow:'hidden'}}>
          {([
            ['Not started',desk.waiting,'/loot-tracker/BuyLog/NotStarted',Schedule,'#52627a','#eef1f6'],
            ['In progress',desk.pricing,'/loot-tracker/BuyLog/InProgress',StyleOutlined,'#2455ab','#ecf3ff'],
            ['Needs payment',desk.funding,'/loot-tracker/BuyLog/NeedsPayment',PaymentsOutlined,'#99530a','#fff4dd'],
            ['Ready for pickup',desk.ready,'/loot-tracker/BuyLog/ReadyForPickup',ShoppingBagOutlined,'#146338','#e6f8ef'],
          ] as const).map(([label,count,path,Icon,ink,surface])=><Button key={path} onClick={()=>navigate({to:path})}
            sx={{gap:1.5,justifyContent:'flex-start',minWidth:0,textAlign:'left',px:{xs:1.5,sm:2},py:2,borderRadius:0,
              borderRight:'1px solid',borderColor:'divider','&:last-child':{borderRight:0},
              '&:hover':{bgcolor:'background.default'},'&:focus-visible':{outlineOffset:-3},
              '@media (max-width:899px)':{'&:nth-of-type(-n+2)':{borderBottom:'1px solid',borderColor:'divider'},'&:nth-of-type(2)':{borderRight:0}}}}>
            <Box sx={{width:38,height:38,borderRadius:1,placeItems:'center',flexShrink:0,bgcolor:surface,color:ink,display:{xs:'none',sm:'grid'}}}>
              <Icon sx={{fontSize:21}} />
            </Box>
            <Box sx={{flex:1}}><Typography component="span" display="block" color="text.secondary" variant="body2" fontWeight={500}>{label}</Typography>
              <Typography component="span" variant="h1">{count}</Typography></Box>
            <ArrowForward sx={{color:'text.disabled',fontSize:16,display:{xs:'none',xl:'block'}}}/>
          </Button>)}
        </Paper>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'minmax(0,1.6fr) minmax(300px,1fr)'},gap:2.5,alignItems:'start'}}>
          <Stack spacing={2.5}>
            {desk.can_approve && <Paper component="section" sx={{p:2.5}}>
              <Stack direction="row" gap={1} alignItems="center">
                <Typography variant="h3">Manager approvals</Typography>
                <Chip label={desk.reviews.length} color={desk.reviews.length?'warning':'default'} />
              </Stack>
              {!desk.reviews.length && <Typography color="text.secondary" mt={1}>No payouts waiting for approval.</Typography>}
              <Stack divider={<Divider />}>{desk.reviews.map(row=><Stack key={row.id} direction="row" alignItems="center" gap={1.5} py={1.5} flexWrap="wrap">
                <Box sx={{flex:1,minWidth:130,overflowWrap:'anywhere'}}>
                  <Typography fontWeight={650}>{row.name}</Typography>
                  <Typography color="text.secondary" variant="body2">{row.card_review_note || 'Payout of '+formatMoney(desk.threshold)+' or more'}</Typography>
                </Box>
                <Typography fontWeight={700}>{formatMoney(row.total_cash_offer)}</Typography>
                <Button variant="outlined" onClick={()=>{setError('');setReview(row);}}>Review payout</Button>
              </Stack>)}</Stack>
            </Paper>}
            {!!desk.oldest?.length&&<Paper sx={{p:2.5}}><Typography variant="h3">Oldest in progress</Typography>
              <Stack divider={<Divider/>}>{desk.oldest.map(b=><BuyLine key={b.id} buy={b}/>)}</Stack></Paper>}
            {desk.mine.length>0 && <Paper sx={{p:2.5}}>
              <Typography variant="h3">My pricing</Typography>
              <Stack divider={<Divider />}>{desk.mine.map(row=><BuyLine key={row.id} buy={row} resume={()=>void openPricing(row.id)} />)}</Stack>
            </Paper>}
            <Paper component="section" sx={{overflow:'hidden'}}>
              <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1.5} sx={{bgcolor:'primary.main',color:'white',p:2.5}}>
                <Box sx={{flex:1,minWidth:126}}>
                  <Typography variant="h3">Buy Queue</Typography>
                  {desk.waiting>0 && <Typography variant="body2" sx={{color:'#cdd3e5'}}>Oldest first</Typography>}
                </Box>
                {desk.can_price && <Button variant="contained" color="secondary" startIcon={<PlayArrow />} disabled={!desk.waiting||busy||!!loadError}
                  sx={{'&.Mui-disabled':{bgcolor:'#29304a',color:'#b6bed6'}}}
                  onClick={()=>void run(async()=>{await openPricing(await startNextBuy());})}>Start Next Buy</Button>}
              </Stack>
              <Stack sx={{px:2.5}} divider={<Divider />}>
                {desk.queue.map(row=><BuyLine key={row.id} buy={row} />)}
                {!desk.queue.length && <Stack alignItems="center" spacing={1} py={4}>
                  <StyleOutlined sx={{color:'text.disabled',fontSize:28}} />
                  <Typography color="text.secondary">No buys are waiting for pricing.</Typography>
                </Stack>}
                {desk.waiting>desk.queue.length && <Button onClick={()=>navigate({to:'/loot-tracker/BuyLog/NotStarted'})}>All {desk.waiting} waiting buys</Button>}
              </Stack>
            </Paper>
          </Stack>
          <Stack spacing={2.5}>
            {desk.report && <PurchaseReport report={desk.report} days={result!.days} select={setDays} />}
            {desk.can_approve && <Paper sx={{p:2.5}}>
              <Typography variant="h3">Payment checks</Typography>
              <Typography color="text.secondary" variant="body2" mt={1}>{desk.exceptions.length ? 'Review these completed purchases.' : 'No missing prices, payments above market or mismatched logs in this period.'}</Typography>
              <Stack divider={<Divider />}>{desk.exceptions.map(row=><Button key={row.id} sx={{justifyContent:'space-between',textAlign:'left',px:0,gap:1}} onClick={()=>void openBuy(row.id)}>
                <Box sx={{overflowWrap:'anywhere'}}>{row.name}<Typography variant="body2" color="warning.main">{row.reason}</Typography></Box>
                {formatMoney(row.total_cash_offer)}
              </Button>)}</Stack>
            </Paper>}
          </Stack>
        </Box>
      </>}
    </Stack>
    <Dialog open={!!review} onClose={()=>{if(!busy)setReview(null);}} fullWidth maxWidth="sm">
      <DialogTitle>Review payout</DialogTitle>
      {review && <>
        <DialogContent><Stack spacing={2} pt={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Box><Typography variant="h2">{review.name}</Typography><Typography color="text.secondary">{review.buy_type}</Typography></Box>
          {review.card_review_note && <Alert severity="warning">{review.card_review_note}</Alert>}
          <Stack direction="row" justifyContent="space-between"><Typography>Market value</Typography><Typography>{formatMoney(review.total_appraised_value)}</Typography></Stack>
          <Stack direction="row" justifyContent="space-between"><Typography fontWeight={700}>Final payout</Typography><Typography fontWeight={700}>{formatMoney(review.total_cash_offer)}</Typography></Stack>
          <LootBuyPhotos transactionId={review.id} />
          <Typography color="text.secondary">Approval allows staff to prepare this payment. No money is withdrawn now.</Typography>
        </Stack></DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={()=>{setError('');setReview(null);}}>Cancel</Button>
          <Button disabled={busy} onClick={()=>openBuy(review.id)}>Open buy</Button>
          <Button variant="contained" disabled={busy} onClick={()=>void run(async()=>{
            await authorizeLootBuy(review.id,review.updated_at);
            setMessage('Approved '+formatMoney(review.total_cash_offer)+' for '+review.name+'.');setReview(null);
          })}>Approve {formatMoney(review.total_cash_offer)}</Button>
        </DialogActions>
      </>}
    </Dialog>
  </Container>;
}
