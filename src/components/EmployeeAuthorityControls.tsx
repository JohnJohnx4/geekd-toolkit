import { useEffect, useState } from "react";
import { Alert, Button, InputAdornment, Paper, Stack, Switch, FormControlLabel, Typography } from "@mui/material";
import TextField from "./NumericTextField";
import { fetchEmployeeApprovalRules, fetchEmployeeRolePermissions, hasEmployeePermission, updateEmployeeApprovalThreshold, updateEmployeeRolePermissions, type EmployeeApprovalRule, type EmployeeRolePermission } from "../pages/reservationSupabase";

export default function EmployeeAuthorityControls() {
  const [roles, setRoles] = useState<EmployeeRolePermission[]>([]);
  const [rules, setRules] = useState<EmployeeApprovalRule[]>([]);
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    Promise.all([fetchEmployeeRolePermissions(), fetchEmployeeApprovalRules(), hasEmployeePermission("manage_authority")])
      .then(([roles, rules, permission]) => { setRoles(roles); setRules(rules); setAllowed(permission); })
      .catch((error) => setError(error.message)).finally(() => setBusy(false));
  }, []);
  const save = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setMessage("Configuration saved."); }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to save."); }
    finally { setBusy(false); }
  };
  return <Stack spacing={2}>
    {error ? <Alert severity="error">{error}</Alert> : null}
    {message ? <Alert severity="success">{message}</Alert> : null}
    {!allowed ? <Alert severity="info">Only Super Admins can change trade thresholds and role permissions.</Alert> : null}
    <Typography variant="h2">Approval thresholds</Typography>
    {rules.map((rule, index) => <Paper key={rule.action} sx={{ p: 2 }}><Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <TextField label={rule.action === "buy_card" ? "Individual card market price" : rule.action === "buy_payout" ? "Buy final payout threshold" : "Trade approval threshold"} type="number" value={rule.threshold} disabled={(rule.action === "employee_trade" && !allowed) || busy} slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "0.01" } }} onChange={(event) => setRules((rows) => rows.map((row, i) => i === index ? { ...row, threshold: Number(event.target.value) } : row))} />
      <Button disabled={(rule.action === "employee_trade" && !allowed) || busy || !Number.isFinite(rule.threshold) || rule.threshold < 0} onClick={() => save(() => updateEmployeeApprovalThreshold(rule.action, rule.threshold))}>Save threshold</Button>
    </Stack></Paper>)}
    <Typography variant="body2">Manager approval is required when either buy threshold is met or exceeded.</Typography>
    <Typography variant="h2">Role permissions</Typography>
    {roles.map((role, index) => <Paper key={role.role} sx={{ p: 2 }}><Stack spacing={1}>
      <Typography fontWeight={700}>{role.label}</Typography>
      {(["admin_access", "high_value_approval", "manage_authority"] as const).map((permission) => <FormControlLabel key={permission} label={{ admin_access: "Admin access", high_value_approval: "Authorize high-value transactions", manage_authority: "Manage protected roles and policies" }[permission]} control={<Switch checked={role[permission]} disabled={!allowed || busy || role.role === "super_admin"} onChange={(event) => setRoles((rows) => rows.map((row, i) => i === index ? { ...row, [permission]: event.target.checked } : row))} />} />)}
      <Button disabled={!allowed || busy || role.role === "super_admin"} onClick={() => save(() => updateEmployeeRolePermissions(role))}>Save permissions</Button>
    </Stack></Paper>)}
  </Stack>;
}
