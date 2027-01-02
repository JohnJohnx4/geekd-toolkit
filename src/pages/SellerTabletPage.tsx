import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Container, Dialog, DialogActions, DialogTitle, Stack, TextField, ToggleButton, Typography } from '@mui/material';
import ArrowForward from '@mui/icons-material/ArrowForward';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import Check from '@mui/icons-material/Check';
import Logo from '../assets/GEEKD-Logo.png';
import { cleanPhone, formatPhoneInput } from '../utils/buyFormatting';
import { getPublicStorageUrl } from '../services/supabase/photos';
import { counterError, intakeRequestId, lookupTabletSeller, pairTablet, submitTablet, tabletGames, type TabletGame, type TabletSeller } from '../services/supabase/counter';

const deviceKey = 'geekd.counter.tablet';
const steps = ['Your details', 'Your cards', 'Review'];

export default function SellerTabletPage() {
  const [token, setToken] = useState(() => sessionStorage.getItem(deviceKey) || '');
  const [code, setCode] = useState('');
  const [games, setGames] = useState<TabletGame[] | null>(null);
  const [step, setStep] = useState(0);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const name = [firstName, lastName].map(part => part.trim().replace(/\s+/g, ' ')).filter(Boolean).join(' ');
  const [phone, setPhone] = useState('');
  const [seller, setSeller] = useState<TabletSeller | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [requestId, setRequestId] = useState(intakeRequestId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [revision, setRevision] = useState(0);

  function reset(next = 0) {
    setSeller(null);
    setStep(next); setPhone(''); setFirstName(''); setLastName(''); setSelection([]); setCancel(false);
    setError(''); setRequestId(intakeRequestId()); setRevision(v => v + 1);
  }
  useEffect(() => {
    if (!token) return;
    let active = true;
    tabletGames(token).then(rows => {
      if (active) setGames(rows);
    }).catch(cause => {
      if (!active) return;
      const message = counterError(cause, 'Could not load games. Please ask a staff member for help.');
      if (message === 'Pair this tablet again.') {
        sessionStorage.removeItem(deviceKey); setToken(''); setGames(null);
      }
      setError(message);
    });
    return () => { active = false; };
  }, [token, revision]);

  useEffect(() => {
    if (busy || !token || (!name && !phone && !step)) return;
    let timer: number;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => reset(), step === 3 ? 15000 : 120000);
    };
    restart();
    window.addEventListener('pointerdown', restart);
    window.addEventListener('keydown', restart);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', restart);
      window.removeEventListener('keydown', restart);
    };
  }, [name, phone, step, token, busy]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  const choices = games?.flatMap(game => (['singles','sealed'] as const)
    .filter(format => selection.includes(game.id + ':' + format))
    .map(format => ({ category_id: game.id, format, label: game.name + (format === 'singles' ? ' singles' : ' sealed product') }))) ?? [];
  const hasFullName = !!firstName.trim() && !!lastName.trim() && name.length <= 100;
  const valid = cleanPhone(phone).length === 10 && (!seller || seller.status==='existing' || (seller.status==='new' && hasFullName)) && (step === 0 || choices.length > 0);
  async function submit() {
    if (busy) return;
    setError('');
    if (token && !valid) return;
    if (step < 2 && token && seller) { setStep(step + 1); return; }
    setBusy(true);
    try {
      if (!token) {
        const paired = await pairTablet(code.replace(/\s/g, ''));
        sessionStorage.setItem(deviceKey, paired); setToken(paired); setCode('');
      } else if (!seller) {
        setSeller(await lookupTabletSeller(token, requestId, cleanPhone(phone)));
      } else {
        await submitTablet(token, requestId, name, cleanPhone(phone), choices.map(({category_id,format}) => ({category_id,format})));
        reset(3);
      }
    } catch (cause) {
      const message = counterError(cause, 'Could not connect. Please try again or ask a staff member for help.');
      if (message === 'Pair this tablet again.') {
        sessionStorage.removeItem(deviceKey); reset(); setGames(null); setToken('');
      }
      setError(message);
    } finally { setBusy(false); }
  }
  const active = Boolean(token && step < 3);
  return <Box component="main" sx={{ minHeight: '100dvh', bgcolor: 'background.paper', '& .MuiButton-root': { minHeight: 50, fontSize: 16 }, '& input': { fontSize: 17 } }}>
    <Box sx={{ bgcolor:'primary.main',color:'#fff' }}>
      <Container maxWidth="md"><Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ minHeight: 76 }}>
        <Box component="img" src={Logo} alt="Geek'd" sx={{ width: 100, maxHeight: 56, objectFit: 'contain' }} />
        {active && <Button color="inherit" onClick={() => setCancel(true)} disabled={busy}>Start over</Button>}
      </Stack></Container>
    </Box>
    <Container maxWidth="sm" sx={{ py: { xs: 3, sm: 6 } }}>
      <Stack component="form" autoComplete="off" onSubmit={e => { e.preventDefault(); void submit(); }} spacing={3}>
        {active && <Box component="ol" aria-label="Sell your cards" sx={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:1, listStyle:'none', p:0, m:0 }}>
          {steps.map((label, i) => <Typography component="li" key={label} aria-current={step===i?'step':undefined} sx={{
            display:'flex', alignItems:'center', gap:0.75, fontSize:{xs:12,sm:14},
            fontWeight:i===step?650:500, color:i===step?'primary.main':'text.secondary'
          }}>
            <Box component="span" sx={{display:'grid',placeItems:'center',width:26,height:26,flexShrink:0,borderRadius:'50%',
              bgcolor:i<step?'secondary.main':i===step?'primary.main':'primary.light',color:i===step?'white':'primary.main',fontSize:13,fontWeight:650}}>
              {i<step?<Check sx={{fontSize:17}} />:i+1}
            </Box>{label}
          </Typography>)}
        </Box>}
        {error && <Alert severity="error">{error}</Alert>}
        {!token ? <>
          <Typography variant="h1">Connect customer tablet</Typography>
          <Typography color="text.secondary">Get a code from New Buy Entry on the staff device.</Typography>
          <TextField label="Pairing code" value={code} disabled={busy} onChange={e => setCode(e.target.value.toUpperCase())} />
          <Button type="submit" variant="contained" disabled={busy || code.replace(/\s/g,'').length!==10}>Connect tablet</Button>
        </> : step === 3 ? <Stack spacing={2.5} alignItems="center" sx={{ textAlign:'center', py:4 }}>
          <CheckCircleOutline color="success" sx={{fontSize:64}} />
          <Typography variant="h1" role="status">Your details are in</Typography>
          <Typography fontSize={17}>Please hand the tablet back to a Geek'd employee and wait while they check your cards.</Typography>
          <Button variant="outlined" onClick={() => reset()}>Next customer</Button>
        </Stack> : !games ? error ? <Button onClick={() => { setError(''); setRevision(v=>v+1); }}>Retry</Button> : <CircularProgress aria-label="Loading games" /> :
        !games.length ? <Alert severity="info">We are not accepting cards right now. Please speak with a staff member.</Alert> : <>
          {step===0 && !seller && <>
            <Box><Typography variant="h1">Sell your cards</Typography>
              <Typography color="text.secondary" sx={{ mt:1, fontSize:16 }}>We'll use your phone number to find past visits and contact you about this offer.</Typography></Box>
            <TextField label="Phone number" type="tel" required disabled={busy} autoComplete="off" placeholder="(407) 555-1234" value={phone} onChange={e=>setPhone(formatPhoneInput(e.target.value))} />
          </>}
          {step===0 && seller && <>
            <Box>
              <Typography variant="h1">{seller.status==='existing'?'Is this your profile?':seller.status==='new'?'New seller':'Please ask a staff member for help'}</Typography>
              {seller.status==='existing' && <Typography variant="h2" mt={2}>{seller.display_name}</Typography>}
              <Typography color="text.secondary" mt={1}>{phone}</Typography>
            </Box>
            {seller.status==='open' && <Alert severity="info">A tablet request for this number is waiting for staff review. You can submit another once staff accept or dismiss it.</Alert>}
            {seller.status==='ambiguous' && <Alert severity="warning">More than one seller uses this number. Staff can help verify your details.</Alert>}
            {seller.status==='new' && <Stack direction={{xs:'column',sm:'row'}} spacing={1.5}>
              <TextField autoFocus fullWidth label="First name" required autoComplete="off" value={firstName} disabled={busy}
                onChange={e=>setFirstName(e.target.value)} slotProps={{htmlInput:{maxLength:99,autoCapitalize:'words'}}} />
              <TextField fullWidth label="Last name" required autoComplete="off" value={lastName} disabled={busy}
                onChange={e=>setLastName(e.target.value)} slotProps={{htmlInput:{maxLength:99,autoCapitalize:'words'}}}
                error={name.length>100} helperText={name.length>100 ? 'Use 100 characters or fewer for your full name.' : undefined} />
            </Stack>}
            <Button variant="outlined" onClick={()=>reset()}>Use a different number</Button>
          </>}
          {step===1 && <>
            <Box><Typography variant="h1">What are you selling?</Typography><Typography color="text.secondary" sx={{mt:1}}>Choose all that apply.</Typography></Box>
            <Box>{games.map(game=><Box key={game.id} sx={{ display:'grid', gridTemplateColumns:{xs:'1fr 1fr',sm:'minmax(0,1fr) 116px 116px'}, alignItems:'center', gap:1, py:1.5, borderBottom:'1px solid', borderColor:'divider' }}>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ gridColumn:{xs:'span 2',sm:'auto'} }}>
                {game.logo_path && <Box component="img" alt="" src={getPublicStorageUrl('tcg-logos',game.logo_path)} sx={{objectFit:'contain',width:52,height:40}} />}
                <Typography fontWeight={600} fontSize={16} sx={{overflowWrap:'anywhere'}}>{game.name}</Typography>
              </Stack>
              {['singles','sealed'].map(format=>{
                const key = game.id+':'+format;
                const selected = selection.includes(key);
                const label = format==='singles'?'Singles':'Sealed';
                return <ToggleButton key={key} value={key} selected={selected} aria-label={game.name+' '+label} sx={{ gap:0.5, minHeight:50, '&.Mui-selected, &.Mui-selected:hover':{color:'secondary.dark',bgcolor:'secondary.light',borderColor:'secondary.dark'} }}
                  onChange={()=>setSelection(previous=>selected?previous.filter(v=>v!==key):[...previous,key])}>
                  {selected && <Check fontSize="small" />}{label}
                </ToggleButton>;
              })}
            </Box>)}</Box>
          </>}
          {step===2 && <>
            <Typography variant="h1">Is everything correct?</Typography>
            <Stack spacing={0.5}><Typography variant="body2" color="text.secondary">Contact</Typography><Typography fontSize={18} sx={{overflowWrap:'anywhere'}}>{seller?.status==='existing'?seller.display_name:name}</Typography><Typography>{phone}</Typography></Stack>
            <Stack spacing={0.5}><Typography variant="body2" color="text.secondary">Cards and products</Typography>{choices.map(c=><Typography key={c.label} fontWeight={600}>{c.label}</Typography>)}</Stack>
            <Typography color="text.secondary">A staff member will verify your cards before pricing. You can decide whether to sell after you see the offer.</Typography>
          </>}
          <Stack direction="row" spacing={1.5} sx={{ position:'sticky', bottom:0, py:2, bgcolor:'background.paper' }}>
            {step>0 && <Button variant="outlined" disabled={busy} onClick={()=>setStep(step-1)}>Back</Button>}
            {seller?.status!=='ambiguous' && seller?.status!=='open' && <Button type="submit" variant="contained" fullWidth disabled={!valid||busy} endIcon={<ArrowForward />}>
              {busy?(seller?'Sending...':'Checking...'):step===2?'Send to staff':step===1?'Review details':seller?.status==='existing'?'Yes, continue':'Continue'}
            </Button>}
          </Stack>
        </>}
      </Stack>
    </Container>
    <Dialog open={cancel} onClose={()=>setCancel(false)}><DialogTitle>Clear your details and start over?</DialogTitle>
      <DialogActions><Button onClick={()=>setCancel(false)}>Keep editing</Button><Button variant="contained" onClick={()=>reset()}>Clear details</Button></DialogActions>
    </Dialog>
  </Box>;
}
