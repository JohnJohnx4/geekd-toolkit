import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Alert, Box, Button, IconButton, InputAdornment, Paper, Stack, TextField, Tooltip, Typography } from "@mui/material";
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import GoogleIcon from '@mui/icons-material/Google';
import GeekLogo from "../assets/GEEKD-Logo.png";
import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { fetchReservationProfile, beginGoogleLogin } from "../pages/reservationSupabase";

export default function UnifiedLoginPanel() {
  const { login, loginWithGoogle, isConfigured } = useEmployeeAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword,setShowPassword] = useState(false);
  const callbackStarted = useRef(false);
  useEffect(() => {
    if (callbackStarted.current) return;
    const url = new URL(window.location.href);
    if (url.pathname !== '/loot-tracker/customer') return;
    const code = url.searchParams.get('code');
    const failed = url.searchParams.has('error') || new URLSearchParams(url.hash.slice(1)).has('error');
    if (!code && !failed) return;
    callbackStarted.current = true;
    window.history.replaceState(window.history.state, '', url.pathname);
    if (failed) { setError('Google sign-in was not completed. Please try again.'); return; }
    setBusy(true);
    void loginWithGoogle(code!).then(async session => {
      const profile = await fetchReservationProfile(session.user.id);
      navigate({ to: profile?.is_active && profile.role !== 'guest' ? '/loot-tracker' : '/loot-tracker/customer' });
    }).catch(() => setError('Unable to finish Google sign-in. Please try again.')).finally(() => setBusy(false));
  }, [loginWithGoogle,navigate]);
  const submit = async () => {
    if(busy) return;
    setBusy(true); setError("");
    try {
      if (!email.trim() || !email.includes("@")) throw new Error("Enter your email address.");
      const session = await login(email, password);
      const profile = await fetchReservationProfile(session.user.id);
      navigate({ to: profile?.is_active && profile.role !== "guest" ? "/loot-tracker" : "/loot-tracker/customer" });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      if (cause instanceof TypeError || /name resolution failed|gateway/i.test(message)) setError('Could not reach the sign-in service. Check your connection and try again.');
      else if (/rate.limit|too many/i.test(message)) setError('Too many attempts. Wait a minute before trying again.');
      else if (/invalid_credentials|invalid login/i.test(message)) setError('The email or password is incorrect.');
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
        <Typography variant="h1" component="h1">Sign in</Typography>
        <Typography color="text.secondary" mt={0.5}>Customer and employee access</Typography>
      </Box>
      {!isConfigured && <Alert severity="warning">Sign-in is not configured on this device.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      <TextField label="Email" type="email" required value={email} disabled={busy}
        onChange={event=>setEmail(event.target.value)} autoComplete="email" />
      <TextField label="Password" type={showPassword?'text':'password'} required value={password} disabled={busy}
        onChange={event=>setPassword(event.target.value)} autoComplete="current-password"
        slotProps={{input:{endAdornment:<InputAdornment position="end"><Tooltip title={showPassword?'Hide password':'Show password'}>
          <IconButton edge="end" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)}>
            {showPassword?<VisibilityOff />:<Visibility />}
          </IconButton></Tooltip></InputAdornment>}}} />
      <Button type="submit" variant="contained" disabled={busy || !isConfigured}>
        {busy?'Please wait...':'Sign in'}
      </Button>
      <Button type="button" variant="outlined" startIcon={<GoogleIcon />} disabled={busy || !isConfigured}
        onClick={async()=>{setError('');setBusy(true);try{await beginGoogleLogin();}catch{setError('Google sign-in requires a secure connection and a configured provider.');setBusy(false);}}}>
        Continue with Google
      </Button>
      <Button href="/sell" size="small" sx={{ alignSelf: 'center' }}>
        Customer tablet
      </Button>
    </Stack>
  </Paper>;
}
