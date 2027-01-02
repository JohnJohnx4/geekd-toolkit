import { useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography } from '@mui/material';
import Close from '@mui/icons-material/Close';
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import { coinRollValues } from './CashMovementDialog';
import { formatMoney } from '../utils/buyFormatting';
import { recordCashMovement, recordSafeRolls } from '../services/supabase/cashLedger';
import { counterError } from '../services/supabase/counter';
import { intakeRequestId } from '../utils/intakeRequestId';

const coins = [25,10,5,1] as const;
const names = {25:'Quarters',10:'Dimes',5:'Nickels',1:'Pennies'};
const pools = {
  register: ['Register Deposits','Cash from registers'],
  buy: ['Buy Cash','Cash used to buy cards'],
};
type Pool = keyof typeof pools;
const types = {
  buy: ['Buy','Cash for Safe','Other'],
  register: ['Deposit','Coins','Other'],
};
const validAmount = (value:string) => /^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) && Number(value)>0;

export default function SafeEntryDialog({inventory,employee,onClose,onSaved}:{
  inventory:Record<string,number>;employee:string;onClose:()=>void;onSaved:()=>void;
}) {
  const [pool,setPool]=useState<Pool>('buy');
  const [kind,setKind]=useState('Buy');
  const [cashIn,setIn]=useState('');
  const [cashOut,setOut]=useState('');
  const [notes,setNotes]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const request=useRef<string|null>(null);
  const locked=busy || !!request.current;
  const incoming=!!cashIn;
  const [rollsIn,setRollsIn]=useState(false);
  const [rolls,setRolls]=useState<Record<number,number>>({});
  const coinMode=kind==='Coins';
  const quantity=coins.reduce((sum,key)=>sum+(rolls[key]||0),0);
  const total=coins.reduce((sum,key)=>sum+(rolls[key]||0)*coinRollValues[key],0);
  const short=(key:number)=>!rollsIn && (rolls[key]||0)>Math.max(0,inventory[key]??0);
  const valid=!!employee && (coinMode ? quantity>0 && !coins.some(short)
    : incoming ? !cashOut && validAmount(cashIn) : validAmount(cashOut));
  const now=new Date();
  const zone={timeZone:'America/New_York'};
  function changeAmount(input:boolean,value:string){
    if(!/^\d{0,10}(?:\.\d{0,2})?$/.test(value))return;
    if(input)setIn(value);else setOut(value);
    if(value && kind!=='Other')setKind(pool==='buy'?(input?'Cash for Safe':'Buy'):(input?'Deposit':'Other'));
  }
  async function save(){
    if(!valid || busy)return;
    request.current ??= intakeRequestId();
    setBusy(true);
    setError('');
    try{
      if(coinMode){
        const selected=Object.fromEntries(Object.entries(rolls).filter(([,n])=>n>0));
        await recordSafeRolls(request.current,rollsIn,selected,notes.trim());
      }else await recordCashMovement({id:request.current,from:incoming?'external':pool,to:incoming?pool:'external',
        amount:Number(cashIn||cashOut),reason:kind,notes:notes.trim()});
      onSaved();
    }catch(cause){setError(counterError(cause,'Unable to save entry. Retry before starting another entry.'));}
    finally{setBusy(false);}
  }
  return <Dialog open fullWidth maxWidth="xs" onClose={busy?undefined:onClose} aria-labelledby="entry-title"
    slotProps={{paper:{sx:{m:1.5,width:'calc(100% - 24px)'}}}}>
    <DialogTitle id="entry-title">New Cash Log Entry
      <IconButton aria-label="Close" disabled={busy} onClick={onClose} sx={{float:'right'}}><Close/></IconButton>
    </DialogTitle>
    <DialogContent>
      <Stack spacing={2.25} pt={1} sx={{'& .MuiButton-root':{minHeight:44}}}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="Employee name" value={employee} size="small" slotProps={{input:{readOnly:true}}}/>
        <Stack direction="row" gap={1}>
          <TextField label="Date" size="small" value={now.toLocaleDateString('en-US',zone)} slotProps={{input:{readOnly:true}}}/>
          <TextField label="Time (ET)" size="small" value={now.toLocaleTimeString('en-US',{...zone,hour:'numeric',minute:'2-digit'})} slotProps={{input:{readOnly:true}}}/>
        </Stack>
        {coinMode?<Box>
          <Stack direction="row" alignItems="center" gap={0.5} mb={1}>
            <Typography variant="subtitle2" mr="auto">Coin rolls</Typography>
            {[true,false].map(input=><Button key={String(input)} size="small" disabled={locked}
              aria-pressed={input===rollsIn} variant={input===rollsIn?'contained':'outlined'}
              onClick={()=>setRollsIn(input)}>{input?'Rolls In':'Rolls Out'}</Button>)}
          </Stack>
          <Box sx={{border:1,borderColor:'divider',borderRadius:1,p:1.25,fontVariantNumeric:'tabular-nums'}}>
            {coins.map(key=>{
              const n=rolls[key]||0;
              const set=(value:number)=>setRolls(prev=>({...prev,[key]:value}));
              return <Box key={key} sx={{display:'grid',gridTemplateColumns:{xs:'1fr auto',sm:'1fr auto 85px'},
                alignItems:'center',gap:0.5,py:0.5}}>
                <Box>
                  <Typography variant="subtitle2">{names[key]}</Typography>
                  <Typography variant="caption" color="text.secondary">{formatMoney(coinRollValues[key])} per roll</Typography>
                </Box>
                <Stack direction="row" alignItems="center">
                  <IconButton aria-label={'Remove '+names[key]} disabled={locked||!n} onClick={()=>set(n-1)}><Remove/></IconButton>
                  <TextField size="small" disabled={locked} error={short(key)} value={n||''} placeholder="0"
                    sx={{width:62}} slotProps={{htmlInput:{inputMode:'numeric','aria-label':names[key]+' rolls',style:{textAlign:'center',paddingInline:4}}}}
                    onChange={event=>{const raw=event.target.value;if(/^\d{0,5}$/.test(raw)&&Number(raw)<=10000)set(Number(raw));}}/>
                  <IconButton aria-label={'Add '+names[key]} disabled={locked||n>=10000}
                    onClick={()=>set(n+1)}><Add/></IconButton>
                </Stack>
                <Typography variant="body2" textAlign="right" sx={{gridColumn:{xs:'1 / -1',sm:'auto'}}}>{formatMoney(n*coinRollValues[key])}</Typography>
                {short(key)&&<Typography variant="caption" color="error" sx={{gridColumn:'1 / -1'}}>{names[key]}: {inventory[key]??0} rolls available</Typography>}
              </Box>;
            })}
            <Stack direction="row" justifyContent="space-between" aria-live="polite" sx={{borderTop:1,borderColor:'divider',pt:1}}>
              <strong>{quantity} {quantity===1?'roll':'rolls'}</strong><strong>{formatMoney(total)}</strong>
            </Stack>
          </Box>
          <Typography variant="caption" color="text.secondary">{rollsIn?'Register deposits to safe coin rolls':'Safe coin rolls to register deposits'} · {formatMoney(total)}</Typography>
        </Box>:<Stack direction="row" gap={1}>
          {[true,false].map(input=><TextField key={String(input)} label={input?'Cash in':'Cash out'} size="small"
            placeholder="$0.00" value={input?cashIn:cashOut} disabled={locked || !!(input?cashOut:cashIn)}
            onChange={event=>changeAmount(input,event.target.value)} slotProps={{htmlInput:{inputMode:'decimal'},inputLabel:{shrink:true}}}/>)}
        </Stack>}
        <Box>
          <Typography variant="subtitle2" mb={0.5}>Safe pool</Typography>
          <Stack direction="row" gap={1}>
            {(Object.keys(pools) as Pool[]).map(key=><Button key={key} disabled={locked} fullWidth
              variant={pool===key?'contained':'outlined'} aria-pressed={pool===key} sx={{textAlign:'left',justifyContent:'start',px:1.25}}
              onClick={()=>{if(pool===key)return;setPool(key);setKind(key==='buy'?(incoming?'Cash for Safe':'Buy'):(cashOut?'Other':'Deposit'));}}>
              <Box>{pools[key][0]}<Typography display="block" variant="caption">{pools[key][1]}</Typography></Box>
            </Button>)}
          </Stack>
        </Box>
        <Box>
          <Typography variant="subtitle2" mb={0.5}>Type</Typography>
          <Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1}}>
            {types[pool].map(label=><Button key={label} disabled={locked || (label!=='Coins' && label!=='Other' && !!(cashIn||cashOut) && incoming!==(label==='Deposit'||label==='Cash for Safe'))} aria-pressed={label===kind}
              variant={kind===label?'contained':'outlined'} onClick={()=>setKind(label)}>{label}</Button>)}
          </Box>
        </Box>
        <TextField size="small" label="Reason (optional)" value={notes} disabled={locked}
          onChange={event=>setNotes(event.target.value)} slotProps={{htmlInput:{maxLength:500}}}/>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={onClose}>Cancel</Button>
      <Button variant="contained" disabled={!valid||busy} onClick={()=>void save()}>{busy?'Saving...':error?'Retry':'Save Entry'}</Button>
    </DialogActions>
  </Dialog>;
}
