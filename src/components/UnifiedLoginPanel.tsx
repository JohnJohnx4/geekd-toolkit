import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Alert, Box, Button, IconButton, InputAdornment, Paper, Stack, TextField, Tooltip, Typography } from "@mui/material";
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import MailOutline from '@mui/icons-material/MailOutline';
import LockOutlined from '@mui/icons-material/LockOutlined';
import GeekLogo from "../assets/GEEKD-Logo.png";
import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { fetchReservationProfile, sendUnifiedLoginCode } from "../pages/reservationSupabase";

export default function UnifiedLoginPanel() {
  const { login, loginWithCode, isConfigured } = useEmployeeAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [passwordMode, setPasswordMode] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword,setShowPassword] = useState(false);
  const [resendAt,setResendAt] = useState(0);
  useEffect(()=>{
    if(!resendAt) return;
    const timeout=window.setTimeout(()=>setResendAt(0),Math.max(0,resendAt-Date.now()));
    return ()=>window.clearTimeout(timeout);
  },[resendAt]);
  const send = async () => {
    await sendUnifiedLoginCode(email.trim());
    setResendAt(Date.now()+60000); setSent(true); setCode('');
  };
  const submit = async (resend=false) => {
    if(busy) return;
    setBusy(true); setError("");
    try {
      if (!email.trim() || !email.includes("@")) throw new Error("Enter your email address.");
      if (!passwordMode && (!sent || resend)) { await send(); return; }
      const session = passwordMode ? await login(email, password) : await loginWithCode(email, code);
      const profile = await fetchReservationProfile(session.user.id);
      navigate({ to: profile?.is_active && profile.role !== "guest" ? "/loot-tracker" : "/loot-tracker/customer" });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      if (cause instanceof TypeError || /name resolution failed|gateway/i.test(message)) setError('Could not reach the sign-in service. Check your connection and try again.');
      else if (/rate.limit|too many/i.test(message)) setError('Too many attempts. Wait a minute before trying again.');
      else if (/invalid_credentials|invalid login/i.test(message)) setError('The email or password is incorrect.');
      else if (/otp_expired|invalid token/i.test(message)) setError('This code is invalid or expired. Request a new code.');
      else setError('Unable to sign in. Please try again.');
    }
    finally { setBusy(false); }
  };
  return <Paper sx={{ overflow:'hidden', width: "100%", maxWidth: 424, mx: "auto", boxShadow:'0 10px 32px rgba(0,7,42,0.07)' }}>
    <Box sx={{ display:'grid', placeItems:'center', bgcolor:'primary.main', py:3.5 }}>
      <Box component="img" src={GeekLogo} alt="Geek'd" sx={{ width: 112 }} />
    </Box>
    <Stack component="form" spacing={2.5} sx={{p:{xs:2.5,sm:4}}} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <Box>
        <Typography variant="h1" component="h1">{sent ? 'Check your email' : 'Sign in'}</Typography>
        <Typography color="text.secondary" mt={0.5}>{sent?'Enter the sign-in code we sent to your email.':'Customer and employee access'}</Typography>
      </Box>
      {!isConfigured && <Alert severity="warning">Sign-in is not configured on this device.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      <TextField label="Email" type="email" required value={email} disabled={busy || sent}
        onChange={event=>setEmail(event.target.value)} autoComplete="email" />
      {passwordMode && <TextField label="Password" type={showPassword?'text':'password'} required value={password} disabled={busy}
        onChange={event=>setPassword(event.target.value)} autoComplete="current-password"
        slotProps={{input:{endAdornment:<InputAdornment position="end"><Tooltip title={showPassword?'Hide password':'Show password'}>
          <IconButton edge="end" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)}>
            {showPassword?<VisibilityOff />:<Visibility />}
          </IconButton></Tooltip></InputAdornment>}}} />}
      {sent && <TextField autoFocus label="Sign-in code" required value={code} disabled={busy}
        onChange={event=>setCode(event.target.value.replace(/\D/g,''))} autoComplete="one-time-code" slotProps={{htmlInput:{inputMode:'numeric',maxLength:10}}} />}
      <Button type="submit" variant="contained" disabled={busy || !isConfigured}>
        {busy?'Please wait...':passwordMode || sent?'Sign in':'Email me a sign-in code'}
      </Button>
      {sent && <Stack direction="row" justifyContent="space-between">
        <Button disabled={busy} onClick={()=>{setSent(false);setCode('');setError('');}}>Change email</Button>
        <Button disabled={busy || !!resendAt} onClick={()=>void submit(true)}>Resend code</Button>
      </Stack>}
      <Button variant="outlined" startIcon={passwordMode?<MailOutline />:<LockOutlined />} disabled={busy}
        onClick={()=>{setPasswordMode(!passwordMode);setSent(false);setCode('');setError('');setPassword('');setShowPassword(false);}}>
        {passwordMode?'Use an email code':'Use a password'}
      </Button>
    </Stack>
  </Paper>;
}
