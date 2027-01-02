import {useState} from 'react';
import {Alert,Box,Button,Checkbox,Dialog,DialogTitle,DialogContent,DialogActions,FormControlLabel,MenuItem,Stack,TextField,Typography} from '@mui/material';
import {requestJson} from '../services/supabase/client';
import {counterError} from '../services/supabase/counter';
import {businessDate} from '../utils/trackerReports';
import {formatMoney} from '../utils/buyFormatting';

const labels={date:'Date',customer:'Customer',phone:'Phone',type:'Buy Type',market:'Total Value',paid:'Cash Paid',employee:'Accepted By',supervisor:'Supervisor'};
type Column=keyof typeof labels;
const fields=Object.keys(labels) as Column[];
const dollars=(text:string)=>/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)?Number(text.replace(/[$,]/g,'')):NaN;
export default function BuyCsvImport({onSaved}:{onSaved:()=>void}){
 const [open,setOpen]=useState(false);
 const [rows,setRows]=useState<string[][]>([]);
 const [map,setMap]=useState<Partial<Record<Column,number>>>({});
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [confirmed,setConfirmed]=useState(false);
 const [message,setMessage]=useState('');
 const today=businessDate();
 const preview=rows.slice(1).map(row=>{
   const get=(key:Column)=>row[map[key]??-1]?.trim()||'';
   const date=get('date'),customer=get('customer'),phone=get('phone').replace(/[-.()\s]/g,'').replace(/^\+?1(?=\d{10}$)/,'');
   const market=dollars(get('market')),paid=dollars(get('paid')),type=get('type');
   const valid=!!customer&&/^\d{10}$/.test(phone)&&date<today&&/^\d{4}-\d\d-\d\d$/.test(date)&&!!type&&market>0&&paid>0;
   return {date,customer,phone,market,paid,type,employee:get('employee'),supervisor:get('supervisor'),valid};
 });
 async function load(file:File){
  setBusy(true);setError('');setRows([]);setConfirmed(false);
  try{
    if(file.size>2_000_000)throw new Error();
    const {parse}=await import('csv-parse/browser/esm/sync');
    const parsed:string[][]=parse(await file.text(),{skip_empty_lines:true,bom:true,trim:true});
    if(parsed.length<2||parsed.length>501)throw new Error();
    setMap(Object.fromEntries(fields.map(k=>[k,parsed[0].findIndex(value=>value.toLowerCase()===labels[k].toLowerCase())])));
    setRows(parsed);
  }catch{setError('Select a CSV with a header and 1–500 records, up to 2 MB.');}
  finally{setBusy(false);}
 }
 async function save(){
  setBusy(true);setError('');
  try{
   const count=await requestJson<number>('rpc/import_buy_receipts',{method:'POST',body:JSON.stringify({p_rows:preview})});
   setMessage(count+' historical receipts imported.');setOpen(false);onSaved();
  }catch(e){setError(counterError(e,'Import failed. Check all values, dates and game formats.'));}
  finally{setBusy(false);}
 }
 return <>
  <Button size="small" onClick={()=>{setRows([]);setConfirmed(false);setError('');setMessage('');setOpen(true);}}>Import CSV</Button>
  {message&&<Alert severity="success" onClose={()=>setMessage('')}>{message}</Alert>}
  <Dialog open={open} maxWidth="md" fullWidth onClose={()=>!busy&&setOpen(false)}>
   <DialogTitle>Import historical purchases</DialogTitle>
   <DialogContent dividers><Stack gap={2}>
    <Alert severity="info">Past, paid purchases only. Use YYYY-MM-DD and a game with Singles or Sealed Product. No safe payments will be created.</Alert>
    <Button variant="outlined" component="label" disabled={busy}>Choose CSV<input hidden type="file" accept=".csv" onChange={e=>{const file=e.target.files?.[0];if(file)void load(file);e.target.value='';}}/></Button>
    {error&&<Alert severity="error">{error}</Alert>}
    {rows.length>0&&<>
     <Box sx={{display:'grid',gap:1.5,gridTemplateColumns:{sm:'1fr 1fr'}}}>
      {fields.map((key,i)=><TextField key={key} label={labels[key]} required={i<6} select size="small" disabled={busy} value={map[key]??-1} onChange={e=>{setConfirmed(false);setMap({...map,[key]:Number(e.target.value)});}}>
       <MenuItem value={-1}>Not mapped</MenuItem>
       {rows[0].map((name,j)=><MenuItem key={j} value={j}>{name}</MenuItem>)}
      </TextField>)}
     </Box>
     <Typography variant="h2">Preview · {preview.length} receipts</Typography>
     <Box sx={{maxHeight:250,overflow:'auto'}}>{preview.map((r,i)=><Typography key={i} py={1} color={r.valid?'text.primary':'error.main'}>{i+1}. {r.date} · {r.customer} · {r.phone} · {r.type} · {r.valid?formatMoney(r.paid)+' / '+formatMoney(r.market)+' ('+(100*r.paid/r.market).toFixed(1)+'%)':'Invalid receipt'}</Typography>)}</Box>
     <FormControlLabel control={<Checkbox checked={confirmed} disabled={busy} onChange={(_,value)=>setConfirmed(value)}/>} label="I verified these were paid and are not already recorded."/>
    </>}
   </Stack></DialogContent>
   <DialogActions><Button disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button>
    <Button variant="contained" disabled={busy||!confirmed||!preview.length||preview.some(r=>!r.valid)} onClick={()=>void save()}>Import purchases</Button></DialogActions>
  </Dialog>
 </>;
}
