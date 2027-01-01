import { useEffect, useRef } from 'react';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import { Box, IconButton, TextField, Typography } from '@mui/material';
import { formatMoney } from '../utils/buyFormatting';

function StepButton({label,disabled,add,onStep}: {label:string;disabled:boolean;add?:boolean;onStep:()=>void}) {
  const delay=useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const repeat=useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const repeated=useRef(false);
  const action=useRef(onStep);
  action.current=onStep;
  const stop=()=>{clearTimeout(delay.current);clearInterval(repeat.current);};
  useEffect(()=>stop,[disabled]);
  return <IconButton aria-label={label} disabled={disabled} color={add?'primary':'default'}
    sx={{width:48,height:48,touchAction:'manipulation',border:'1px solid',borderColor:'divider',borderRadius:1}}
    onPointerDown={event=>{
      if (!event.isPrimary || event.button!==0) return;
      stop();
      repeated.current=false;
      delay.current=setTimeout(()=>{
        repeated.current=true;
        action.current();
        repeat.current=setInterval(()=>action.current(),90);
      },350);
    }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={event=>{event.preventDefault();stop();}}
    onClick={event=>{if (!repeated.current || event.detail===0) action.current();repeated.current=false;}}>
    {add?<AddIcon />:<RemoveIcon />}
  </IconButton>;
}

export function RegisterDenominationCounter({denomination,count,disabled,onSet,onStep,expanded=false}: {
  expanded?:boolean;denomination:number;count?:number;disabled:boolean;onSet:(value:number)=>void;onStep:(delta:number)=>void;
}) {
  const label=formatMoney(denomination/100);
  return <Box sx={{display:'grid',gridTemplateColumns:expanded?'48px minmax(48px,144px) 48px':'minmax(0,1fr) 48px minmax(48px,64px) 48px',justifyContent:'space-between',alignItems:'center',gap:{xs:0.75,sm:1},
    minWidth:0,py:0.75,borderBottom:expanded?0:'1px solid',borderColor:'divider'}}>
    {!expanded && <Box sx={{minWidth:0}}>
      <Typography variant="body2" fontWeight={700}>{label}</Typography>
      <Typography variant="caption" color="text.secondary">{formatMoney(denomination*(count ?? 0)/100)}</Typography>
    </Box>}
    <StepButton label={'Remove '+label} disabled={disabled || !count} onStep={()=>onStep(-1)} />
    <TextField size="small" value={expanded?count??'':count||''} placeholder="0" disabled={disabled}
      onFocus={event=>event.target.select()}
      onChange={event=>{if ((expanded?/^\d{0,6}$/:/^\d{0,4}$/).test(event.target.value)) onSet(Number(event.target.value));}}
      slotProps={{htmlInput:{'aria-label':label,inputMode:'numeric',maxLength:expanded?6:4,style:{textAlign:'center',fontSize:16,paddingInline:4}}}} />
    <StepButton add label={'Add '+label} disabled={disabled || count===(expanded?999999:9999)} onStep={()=>onStep(1)} />
  </Box>;
}
