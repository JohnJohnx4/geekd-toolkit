import { BuyReviewRules, cardPriceError, useBuyLimits } from '../components/BuyReviewRules';
import { savedLots, validLots } from '../utils/bulkPricing';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Alert, Box, Button, Checkbox, Container, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TextField from '../components/NumericTextField';
import { BuyOfferFields, type BuyOfferValues } from '../components/BuyOfferFields';
import { BuyTypeSelect } from '../components/BuyTypeSelect';
import { useEmployeeAuth } from '../hooks/useEmployeeAuth';
import { fetchActiveLootBuyCategories, fetchLootCustomerByPhone, type LootBuyCategoryRecord } from './reservationSupabase';
import { buyTypeOptions } from '../utils/buyTypes';
import { createCompletedBuy } from '../services/supabase/buyWorkflow';
import { intakeRequestId } from '../utils/intakeRequestId';

export default function OnTheSpotEntryPage({embedded=false}: {embedded?:boolean}) {
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
  const allowed = Boolean(profile?.is_active && ['card_supervisor','manager','super_admin'].includes(profile.role));
  const [categories,setCategories] = useState<LootBuyCategoryRecord[]>([]);
  const [ready,setReady] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [lookupBusy,setLookupBusy] = useState(false);
  const [name,setName] = useState('');
  const [phone,setPhone] = useState('');
  const [idNumber,setIdNumber] = useState('');
  const [date,setDate] = useState(new Date().toISOString().slice(0,10));
  const [container,setContainer] = useState('');
  const [notes,setNotes] = useState('');
  const [types,setTypes] = useState<string[]>([]);
  const [values,setValues] = useState<BuyOfferValues>({singlesMarket:'',singlesOffer:'',bulkMarket:'',bulkOffer:''});
  const [cash,setCash] = useState('');
  const [checks,setChecks] = useState<Array<{id:string;check_number:string;amount:string}>>([]);
  const limits = useBuyLimits(allowed ? 'paid' : undefined);
  const [highest,setHighest] = useState('');
  const [confirmed,setConfirmed] = useState(false);
  const [review,setReview] = useState(false);
  const requestId = useRef(intakeRequestId());
  useEffect(() => { let active=true; fetchActiveLootBuyCategories().then(data=>{if(active){setCategories(data);setReady(true);}}).catch(()=>{if(active)setError('Unable to load buying categories. Refresh before submitting.');}); return()=>{active=false;}; },[]);
  const numeric = (value:string) => Number(value)||0;
  const payout = Math.round((numeric(values.singlesOffer)+numeric(values.bulkOffer))*100);
  const payment = Math.round(numeric(cash)*100)+checks.reduce((sum,check)=>sum+Math.round(numeric(check.amount)*100),0);
  const options=buyTypeOptions(categories);
  const valid=ready && limits && !cardPriceError(limits,numeric(values.singlesMarket),highest,true) && validLots(values.bulkLots ?? []) && [values.singlesMarket, values.singlesOffer, values.bulkMarket, values.bulkOffer].every(value=>value === '' || Number.isFinite(Number(value)) && Number(value)>=0) && name.trim() && phone.replace(/\D/g,'').length===10 && types.length>0 && types.every(value=>options.some(option=>option.value===value)) && date && date<=new Date().toISOString().slice(0,10) && container.trim().length<=200
    && numeric(values.singlesMarket)+numeric(values.bulkMarket)>0 && payout>0 && payment===payout && numeric(cash)>=0
    && checks.every(check=>check.check_number.trim() && numeric(check.amount)>0) && new Set(checks.map(check=>check.check_number.trim())).size===checks.length;
  if (!allowed) return <Container sx={{py:4}}><Alert severity="warning">Card Supervisor access is required to record completed buys.</Alert></Container>;
  return <Container maxWidth="md" disableGutters={embedded} sx={{py:embedded ? 0 : 4}}><Stack spacing={3}>
    <Box><Typography variant={embedded ? "h2" : "h1"}>Record a paid buy</Typography><Typography color="text.secondary">Only for purchases already paid outside the app.</Typography></Box>
    {error && <Alert severity="error">{error}</Alert>}
    <Paper sx={{p:{xs:2,sm:3}}}><Stack spacing={2}>
      <Typography variant="h2">Customer and buy</Typography>
      <Stack direction={{xs:'column',sm:'row'}} spacing={1}>
        <TextField label="Customer phone number" value={phone} onChange={event=>setPhone(event.target.value.replace(/\D/g,'').slice(0,10))} disabled={busy||lookupBusy} slotProps={{htmlInput:{inputMode:'tel'}}} fullWidth />
        <Button disabled={busy||lookupBusy||phone.length!==10} onClick={async()=>{setLookupBusy(true);setError('');try{const customer=await fetchLootCustomerByPhone(phone);if(customer){setName(customer.name);setIdNumber(customer.government_id_number||'');}else setError('No customer found. Enter their details below.');}catch(cause){setError(cause instanceof Error?cause.message:'Unable to look up customer.');}finally{setLookupBusy(false);}}}>{lookupBusy?'Searching...':'Find customer'}</Button>
      </Stack>
      <TextField label="Customer name" value={name} onChange={event=>setName(event.target.value)} disabled={busy} required />
      <TextField label="Driver's license or ID number" value={idNumber} onChange={event=>setIdNumber(event.target.value)} disabled={busy} />
      <TextField label="Transaction date" type="date" value={date} onChange={event=>setDate(event.target.value)} disabled={busy} slotProps={{inputLabel:{shrink:true},htmlInput:{max:new Date().toISOString().slice(0,10)}}} />
      <BuyTypeSelect categories={categories} value={types} onChange={setTypes} disabled={busy} />
      <TextField label="Container" value={container} onChange={event=>setContainer(event.target.value)} disabled={busy} slotProps={{htmlInput:{maxLength:200}}} />
      <BuyReviewRules limits={limits} market={numeric(values.singlesMarket)} price={highest} onChange={setHighest} disabled={busy} />
      <BuyOfferFields rates={categories} values={values} onChange={setValues} disabled={busy} />
      <TextField label="Notes" multiline minRows={2} value={notes} onChange={event=>setNotes(event.target.value)} disabled={busy} />
    </Stack></Paper>
    <Paper sx={{p:{xs:2,sm:3}}}><Stack spacing={2}>
      <Typography variant="h2">Payment already given to customer</Typography>
      <TextField label="Cash paid ($)" type="number" value={cash} onChange={event=>setCash(event.target.value)} disabled={busy} slotProps={{htmlInput:{min:0,step:'0.01'}}} />
      {checks.map((check,index)=><Stack key={check.id} direction={{xs:'column',sm:'row'}} spacing={1}>
        <TextField label={`Check ${index+1} number`} value={check.check_number} disabled={busy} onChange={event=>setChecks(previous=>previous.map(item=>item.id===check.id?{...item,check_number:event.target.value}:item))} fullWidth />
        <TextField label={`Check ${index+1} amount`} type="number" value={check.amount} disabled={busy} onChange={event=>setChecks(previous=>previous.map(item=>item.id===check.id?{...item,amount:event.target.value}:item))} slotProps={{htmlInput:{min:0.01,step:'0.01'}}} fullWidth />
        <Tooltip title="Remove check"><span><IconButton disabled={busy} aria-label={`Remove check ${index+1}`} onClick={()=>setChecks(previous=>previous.filter(item=>item.id!==check.id))}><DeleteOutlineIcon /></IconButton></span></Tooltip>
      </Stack>)}
      <Button startIcon={<AddIcon />} sx={{alignSelf:'flex-start'}} disabled={busy} onClick={()=>setChecks(previous=>[...previous,{id:intakeRequestId(),check_number:'',amount:''}])}>Add check</Button>
      <Typography color={payment===payout?'text.primary':'error.main'}>Payment total: ${(payment/100).toFixed(2)} / ${(payout/100).toFixed(2)}</Typography>
      <FormControlLabel control={<Checkbox checked={confirmed} disabled={busy} onChange={event=>setConfirmed(event.target.checked)} />} label="The customer was contacted, received this payment, and Geek'd retained the purchased cards." />
      <Button variant="contained" disabled={!valid||!confirmed||busy||lookupBusy} onClick={()=>setReview(true)}>Review completed entry</Button>
    </Stack></Paper>
    <Dialog open={review} fullWidth maxWidth="sm" onClose={()=>{if(!busy)setReview(false);}}><DialogTitle>Record this completed buy?</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:2}}>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography>{name}: ${(payout/100).toFixed(2)} paid; ${numeric(cash).toFixed(2)} cash and ${(checks.reduce((sum,check)=>sum+numeric(check.amount),0)).toFixed(2)} in checks.</Typography>
      <Alert severity="warning">This records payment in the cash/check logs and closes the buy. Do not enter a buy that is already recorded.</Alert>
    </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={()=>setReview(false)}>Back</Button><Button variant="contained" disabled={busy||!valid||!confirmed} onClick={async()=>{
      setBusy(true);setError('');try{
        const selected=options.filter(option=>types.includes(option.value));
        await createCompletedBuy(requestId.current,{customer_name:name,customer_phone:phone,customer_id_number:idNumber,transaction_date:date,container,notes,buy_type:selected.map(option=>option.label).join(', '),buy_items:selected.map(({category_id,format})=>({category_id,format})),appraised_value:numeric(values.singlesMarket),cash_offer:numeric(values.singlesOffer),bulk_appraised_value:numeric(values.bulkMarket),bulk_cash_offer:numeric(values.bulkOffer),bulk_lots:savedLots(values.bulkLots),highest_card_price:highest?Number(highest):null,confirmed},numeric(cash),checks.map(check=>({check_number:check.check_number.trim(),amount:numeric(check.amount)})));
        await navigate({to:'/loot-tracker/CompletedBuys'});
      }catch(cause){setError(cause instanceof Error?cause.message:'Unable to record completed buy.');}finally{setBusy(false);}
    }}>{busy?'Saving...':'Confirm completed entry'}</Button></DialogActions></Dialog>
  </Stack></Container>;
}
