import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import GeekLogo from "../assets/GEEKD-Logo-Primary.png";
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
  const submit = async () => {
    setBusy(true); setError("");
    try {
      if (!email.trim() || !email.includes("@")) throw new Error("Enter your email address.");
      if (!passwordMode && !sent) { await sendUnifiedLoginCode(email); setSent(true); return; }
      const session = passwordMode ? await login(email, password) : await loginWithCode(email, code);
      const profile = await fetchReservationProfile(session.user.id);
      navigate({ to: profile?.is_active && profile.role !== "guest" ? "/loot-tracker" : "/loot-tracker/customer" });
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to sign in."); }
    finally { setBusy(false); }
  };
  return <Paper sx={{ p: 3, width: "100%", maxWidth: 480, mx: "auto" }}>
    <Stack component="form" spacing={2} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <Box component="img" src={GeekLogo} alt="Geek'd" sx={{ width: 140, height: 65, objectFit: "contain", alignSelf: "flex-start" }} />
      <Typography variant="h2">Sign in to Geek'd</Typography>
      <Typography color="text.secondary">Customers and employees use the same sign-in.</Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {sent && !passwordMode ? <Alert severity="info">Check your email for a sign-in code.</Alert> : null}
      <TextField label="Email" type="email" required value={email} disabled={busy || (sent && !passwordMode)} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
      {passwordMode ? <TextField label="Password" type="password" required value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /> : sent ? <TextField label="Sign-in code" required value={code} disabled={busy} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" slotProps={{ htmlInput: { inputMode: "numeric" } }} /> : null}
      <Button type="submit" variant="contained" disabled={busy || !isConfigured}>{busy ? "Please wait..." : passwordMode || sent ? "Sign in" : "Email me a sign-in code"}</Button>
      <Button disabled={busy} onClick={() => { setPasswordMode(!passwordMode); setSent(false); setCode(""); setError(""); }}>{passwordMode ? "Use an email code" : "Use a password"}</Button>
      {sent && !passwordMode ? <Button disabled={busy} onClick={() => { setSent(false); setCode(""); }}>Use a different email</Button> : null}
    </Stack>
  </Paper>;
}
