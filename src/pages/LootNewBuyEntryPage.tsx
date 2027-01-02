import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Checkbox,
  FormControlLabel,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import TextField from "../components/NumericTextField";
import { CounterInbox } from '../components/CounterInbox';
import { counterError, intakeRequestId, type CounterSubmission } from '../services/supabase/counter';
import { cleanPhone as normalizePhone, formatPhoneInput } from '../utils/buyFormatting';
import { isValidBuyItemCount } from '../utils/buyItemCount';
import CheckCircleIcon from "@mui/icons-material/CheckCircle";

import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { BuyPhotoInput } from "../components/LootBuyPhotos";
import { BuyTypeSelect } from "../components/BuyTypeSelect";
import { buyTypeOptions as getBuyTypeOptions } from "../utils/buyTypes";
import type { PendingBuyPhoto } from "../utils/buyPhotos";
import {
  assignLootBuyForPricing,
  createLootBuyEntry,
  saveLootBuyPhotos,
  fetchActiveLootBuyCategories,
  fetchLootCustomerByPhone,
  fetchLootBuyLogRecord,
  type LootBuyCategoryRecord,
  type LootCustomerRecord,
  type LootBuyLogRecord,
} from "./reservationSupabase";

type CustomerType = "existing" | "new";

type BuyEntryForm = {
  customerType: CustomerType;
  customerName: string;
  customerPhone: string;
  customerIdNumber: string;
  buyType: string[];
  container: string;
  notes: string;
};

const initialForm: BuyEntryForm = {
  customerType: "existing",
  customerName: "",
  customerPhone: "",
  customerIdNumber: "",
  buyType: [],
  container: "",
  notes: "",
};

export default function LootNewBuyEntryPage({ embedded = false, active = true }: { embedded?: boolean; active?: boolean }) {
  const [submission, setSubmission] = useState<CounterSubmission | null>(null);
  const [requestId, setRequestId] = useState(intakeRequestId);
  const [itemCount, setItemCount] = useState('');
  const [priceNow, setPriceNow] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [intakeVerified, setIntakeVerified] = useState(false);
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
  const canPrice = Boolean(profile?.is_active && ['card_supervisor','manager','super_admin'].includes(profile.role));
  const [categories, setCategories] = useState<LootBuyCategoryRecord[]>([]);
  const [form, setForm] = useState(initialForm);
  const [lookupPhone, setLookupPhone] = useState("");
  const [matchedCustomer, setMatchedCustomer] = useState<LootCustomerRecord | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [startingOnTheSpot, setStartingOnTheSpot] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedBuy, setSubmittedBuy] = useState<LootBuyLogRecord | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [unmatchedPhone, setUnmatchedPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PendingBuyPhoto[]>([]);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [createdBuyId, setCreatedBuyId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadCategories = async () => {
      setLoading(true);
      setError(null);

      try {
        const rows = await fetchActiveLootBuyCategories();
        if (!mounted) return;

        setCategories(rows);
      } catch (loadError) {
        if (!mounted) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load supported TCGs."
        );
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadCategories();

    return () => {
      mounted = false;
    };
  }, []);

  const buyTypeOptions = useMemo(() => {
    return getBuyTypeOptions(categories);
  }, [categories]);

  const phoneDigits = normalizePhone(form.customerPhone);
  const canSave =
    isValidBuyItemCount(itemCount) && form.container.trim().length <= 200 &&
    form.customerName.trim().length > 0 &&
    phoneDigits.length === 10 &&
    form.buyType.length > 0 && form.buyType.every((value) => buyTypeOptions.some((option) => option.value === value));

  const updateForm = <Key extends keyof BuyEntryForm>(
    key: Key,
    value: BuyEntryForm[Key]
  ) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const setCustomerType = (customerType: CustomerType) => {
    setError(null); setMatchedCustomer(null); setSubmission(null);
    setForm({ ...initialForm, customerType }); setPhotos([]); setItemCount('');
    setIntakeVerified(false); setRequestId(intakeRequestId()); setLookupPhone('');
  };

  const handleLookupCustomer = async (incoming?: CounterSubmission) => {
    const lookupDigits = normalizePhone(incoming?.phone || lookupPhone);

    if (lookupDigits.length !== 10) {
      setError("Enter a 10 digit phone number to find the customer.");
      return;
    }

    setLookupLoading(true);
    setError(null);
    setMatchedCustomer(null);

    try {
      const customer = await fetchLootCustomerByPhone(lookupDigits);

      if (incoming) {
        setSubmission(incoming);
        setMatchedCustomer(customer);
        setForm({
          ...initialForm,
          customerType: customer ? 'existing' : 'new',
          customerName: customer?.name || incoming.customer_name,
          customerPhone: formatPhoneInput(incoming.phone),
          buyType: incoming.buy_items.map(item => item.category_id + ':' + item.format),
        });
        setReviewOpen(true);
        setIntakeVerified(false);
        return;
      }

      if (!customer) {
        setUnmatchedPhone(lookupDigits);
        return;
      }

      setMatchedCustomer(customer);
      setForm((previous) => ({
        ...previous,
        customerType: "existing",
        customerName: customer.name,
        customerPhone: formatPhoneInput(customer.phone || lookupDigits),
        customerIdNumber: customer.government_id_number || "",
      }));
    } catch (lookupError) {
      setError(
        lookupError instanceof Error
          ? lookupError.message
          : "Unable to look up that phone number."
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSubmit = async (immediate: boolean) => {
    if (!canSave || saving || preparingPhotos || !intakeVerified) return;

    setSaving(true);
    setError(null);

    const startNow = createdBuyId ? priceNow : immediate;
    setPriceNow(startNow);
    try {
      const created = createdBuyId ? { id: createdBuyId } : await createLootBuyEntry({
        customer_name: form.customerName,
        customer_phone: phoneDigits,
        customer_id_number: form.customerIdNumber || null,
        request_id: requestId,
        submission_id: submission?.id,
        start_now: startNow,
        buy_type: buyTypeOptions.filter((option) => form.buyType.includes(option.value)).map((option) => option.label).join(", "),
        buy_items: buyTypeOptions.filter((option) => form.buyType.includes(option.value)).map(({ category_id, format }) => ({ category_id, format })),
        number_of_items: itemCount ? Number(itemCount) : null,
        container: form.container.trim() || null,
        notes: form.notes.trim(),
      });
      setCreatedBuyId(created.id);
      await saveLootBuyPhotos(created.id, photos);
      if (startNow) {
        await navigate({ to: '/loot-tracker/BuyLog/InProgress', search: { buyId: created.id } });
        return;
      }
      const createdSummary = await fetchLootBuyLogRecord(created.id);
      setCreatedBuyId(null); setSubmission(null); setItemCount(''); setRequestId(intakeRequestId());
      setPhotos([]);
      setForm({
        ...initialForm,
        buyType: [],
      });
      setSubmittedBuy(createdSummary);
      setMatchedCustomer(null);
      setLookupPhone("");
      setSubmitted(true);
      setReviewOpen(false);
      setIntakeVerified(false);
    } catch (saveError) {
      setError(
        counterError(saveError, "Could not save intake. Check the connection and retry.")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStartOnTheSpotBuy = async () => {
    if (!submittedBuy) {
      setError("The submitted buy could not be loaded. Return to the dashboard instead.");
      return;
    }

    setStartingOnTheSpot(true);
    setError(null);

    try {
      await assignLootBuyForPricing(submittedBuy, {
        staff_profile_id: profile?.staff_profile_id || null,
        actor_label: profile?.display_name || profile?.contact || null,
      });
      navigate({ to: '/loot-tracker/BuyLog/InProgress', search: { buyId: submittedBuy.id } });
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : "Unable to start this buy."
      );
    } finally {
      setStartingOnTheSpot(false);
    }
  };

  return (
    <Box sx={{ minHeight: embedded ? undefined : "100vh", bgcolor: "background.default" }}>
      <Container maxWidth="md" disableGutters={embedded} sx={{ py: embedded ? 0 : { xs: 2.5, md: 5 } }}>
        <Stack spacing={3}>
          {!embedded && <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h1">Buy Intake</Typography>
            {!submitted && <Button onClick={() => setCancelOpen(true)} disabled={saving}>Cancel buy entry</Button>}
          </Stack>}
          {!loading && !submitted && !reviewOpen && !submission && <Paper sx={{ px:{xs:2,sm:3},py:2 }}>
            <CounterInbox active={active} canPair={canPrice} disabled={lookupLoading || saving || !!createdBuyId || !!matchedCustomer || !!form.customerName || !!form.customerPhone || !!form.buyType.length}
              onReview={incoming=>void handleLookupCustomer(incoming)} />
          </Paper>}

          {error ? <Alert severity="error">{error}</Alert> : null}
          {createdBuyId && !saving ? <Alert severity="warning">The buy is saved, but its photos or summary could not finish saving. Press Retry to finish without creating another buy.</Alert> : null}
          {submitted ? (
            <Paper sx={{ p: { xs: 3, md: 5 }, textAlign: "center" }}>
              <Stack spacing={2} alignItems="center">
                <CheckCircleIcon color="success" sx={{ fontSize: 58 }} />
                <Typography variant="h2">Buy entry saved</Typography>
                <Typography color="text.secondary" sx={{ maxWidth: 560 }}>
                  The buy is in the pricing queue.
                </Typography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  {canPrice && <Button
                    variant="contained"
                    onClick={handleStartOnTheSpotBuy}
                    disabled={startingOnTheSpot || !submittedBuy}
                  >
                    {startingOnTheSpot ? "Starting..." : "Start pricing this buy"}
                  </Button>}
                  <Button
                    variant="outlined"
                    onClick={() => navigate({ to: "/loot-tracker" })}
                  >
                    Return to dashboard
                  </Button>

                  <Button
                    variant="text"
                    onClick={() => {
                      setSubmitted(false);
                      setSubmittedBuy(null);
                      setError(null);
                    }}
                  >
                    Start another buy entry
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          ) : null}

          {loading && !submitted ? (
            <Paper sx={{ p: 3 }}>
              <Stack direction="row" spacing={2} alignItems="center">
                <CircularProgress size={24} />
                <Typography>Loading buy options...</Typography>
              </Stack>
            </Paper>
          ) : !submitted ? (
            <Paper sx={{ p: { xs: 2, md: 3 } }}>
              <Stack spacing={2.5}>
                <Stack spacing={1}>
                  <Typography fontWeight={800}>
                    Enter manually
                  </Typography>
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                      gap: 1,
                    }}
                  >
                    <Button
                      variant={form.customerType === "existing" ? "contained" : "outlined"}
                      onClick={() => setCustomerType("existing")}
                      disabled={saving || lookupLoading || Boolean(createdBuyId)}
                      size="large"
                    >
                      Existing seller
                    </Button>
                    <Button
                      variant={form.customerType === "new" ? "contained" : "outlined"}
                      onClick={() => setCustomerType("new")}
                      disabled={saving || lookupLoading || Boolean(createdBuyId)}
                      size="large"
                    >
                      New seller
                    </Button>
                  </Box>
                </Stack>

                {form.customerType === "existing" ? (
                  <Box>
                    <Stack spacing={2}>
                      <Stack component="form" onSubmit={event=>{ event.preventDefault(); if(!lookupLoading && !saving && !createdBuyId) void handleLookupCustomer(); }} direction={{ xs: "column", sm: "row" }} spacing={1}>
                        <TextField
                          label="Phone number"
                          type="tel"
                          value={lookupPhone}
                          disabled={lookupLoading || saving || Boolean(createdBuyId)}
                          onChange={(event) => {
                            if (matchedCustomer) setCustomerType('existing');
                            setLookupPhone(formatPhoneInput(event.target.value));
                          }}
                          placeholder="(407) 555-1234"
                          fullWidth
                        />
                        <Button
                          variant="contained"
                          type="submit"
                          disabled={lookupLoading || saving || Boolean(createdBuyId)}
                        >
                          {lookupLoading ? "Searching..." : "Search"}
                        </Button>
                      </Stack>
                      {matchedCustomer ? (
                        <Alert severity="success">
                          Found {matchedCustomer.name}. Confirm the buy details below.
                        </Alert>
                      ) : null}
                    </Stack>
                  </Box>
                ) : null}

                {form.customerType === "new" || matchedCustomer ? (
                  <>
                  <Box component="fieldset" disabled={saving || Boolean(createdBuyId)} sx={{ border: 0, p: 0, m: 0, minWidth: 0, display: 'grid', gap: 2.5 }}>
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
                      gap: 2,
                    }}
                  >
                  <TextField
                    label="Customer name"
                    value={form.customerName}
                    onChange={(event) =>
                      updateForm("customerName", event.target.value)
                    }
                    disabled={form.customerType === "existing"}
                    required
                    fullWidth
                  />
                  <TextField
                    label="Customer phone number"
                    type="tel"
                    value={form.customerPhone}
                    onChange={(event) =>
                      updateForm("customerPhone", formatPhoneInput(event.target.value))
                    }
                    placeholder="(407) 555-1234"
                    required
                    error={form.customerPhone.length > 0 && phoneDigits.length !== 10}
                    helperText={
                      form.customerPhone.length > 0 && phoneDigits.length !== 10
                        ? "Enter a 10 digit phone number."
                        : ""
                    }
                    disabled={form.customerType === "existing"}
                    fullWidth
                  />
                  <TextField
                    label="Driver's license or ID number"
                    value={form.customerIdNumber}
                    onChange={(event) =>
                      updateForm("customerIdNumber", event.target.value)
                    }

                    fullWidth
                  />
                  <BuyTypeSelect categories={categories} value={form.buyType} onChange={(value) => updateForm("buyType", value)} />
                  <TextField label="Container" value={form.container} onChange={(event) => updateForm('container', event.target.value)}
                    helperText="The customer's binder, deck box, storage box, etc."
                    slotProps={{ htmlInput: { maxLength: 200 } }} fullWidth />
                  </Box>

                  <TextField
                  label="Buy notes"
                    value={form.notes}
                    onChange={(event) => updateForm("notes", event.target.value)}
                    multiline
                    minRows={2}
                    fullWidth
                  />
                  </Box>

                  <Stack direction="row" justifyContent="flex-end">
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                      <Button
                        variant="outlined"
                        size="large"
                        onClick={() => setCancelOpen(true)}
                        disabled={saving}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="contained"
                        size="large"
                        onClick={() => { setIntakeVerified(false); setReviewOpen(true); }}
                        disabled={!canSave || saving || preparingPhotos}
                      >
                        {createdBuyId ? "Resume supervisor review" : "Submit customer details"}
                      </Button>
                    </Stack>
                  </Stack>
                  </>
                ) : null}
              </Stack>
            </Paper>
          ) : null}
        </Stack>
      </Container>

      <Dialog open={active && reviewOpen} fullWidth maxWidth="sm" scroll="paper" onClose={() => {
        if (saving || preparingPhotos || createdBuyId) return;
        if (submission) setCustomerType('existing');
        setReviewOpen(false);
      }}>
        <DialogTitle>Review intake</DialogTitle>
        <DialogContent>
          <Stack spacing={2.25} sx={{ pt: 2.5 }}>
            {error && <Alert severity="error">{error}</Alert>}
            {createdBuyId && <Alert severity="warning">Buy recorded. Retry to finish saving photos without creating a second buy.</Alert>}
            <Stack direction="row" alignItems="center" gap={1.5}>
              <Box sx={{flex:1, overflowWrap:'anywhere'}}>
                <Typography variant="h2">{form.customerName}</Typography>
                <Typography color="text.secondary">{form.customerPhone}</Typography>
              </Box>
              <Chip color={matchedCustomer?'success':'primary'} label={matchedCustomer?'Returning seller':'New seller'} />
            </Stack>
            {submission && matchedCustomer && submission.customer_name.trim().toLowerCase()!==matchedCustomer.name.trim().toLowerCase() &&
              <Alert severity="warning">Submitted as {submission.customer_name}. Verify the person matches {matchedCustomer.name} before linking this buy. The existing name will not change.</Alert>}
            {submission ? <>
              <BuyTypeSelect categories={categories} value={form.buyType} disabled={saving || !!createdBuyId} onChange={v=>updateForm('buyType',v)} />
              <TextField label="Driver's license or ID number" disabled={saving || !!createdBuyId} value={form.customerIdNumber}
                helperText={matchedCustomer?.government_id_number ? 'ID on file. Leave blank to keep it.' : undefined}
                onChange={e=>updateForm('customerIdNumber',e.target.value)} />
              <TextField label="Container" value={form.container} disabled={saving || !!createdBuyId} onChange={e=>updateForm('container',e.target.value)} slotProps={{htmlInput:{maxLength:200}}} />
              <TextField label="Buy notes" multiline maxRows={4} disabled={saving || !!createdBuyId} value={form.notes} onChange={e=>updateForm('notes',e.target.value)} />
            </> : <Box><Typography fontWeight={600}>{buyTypeOptions.filter(option=>form.buyType.includes(option.value)).map(option=>option.label).join(', ')}</Typography>
              {form.container && <Typography>Container: {form.container}</Typography>}</Box>}
            <TextField label="Number of items" type="number" value={itemCount} disabled={saving || !!createdBuyId}
              onChange={e=>setItemCount(e.target.value)} error={!isValidBuyItemCount(itemCount)}
              helperText={isValidBuyItemCount(itemCount)?'Optional for uncounted lots.':'Enter a positive whole number.'}
              slotProps={{htmlInput:{min:1,step:1,inputMode:'numeric'}}} />
            <BuyPhotoInput photos={photos} onChange={setPhotos} disabled={saving || !!createdBuyId} onBusyChange={setPreparingPhotos} />
            <FormControlLabel control={<Checkbox checked={intakeVerified} disabled={saving || !!createdBuyId} onChange={event=>setIntakeVerified(event.target.checked)} />} label="I verified the customer details and received the cards." />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ '& > :not(style) ~ :not(style)':{ml:0}, '& button':{flexGrow:{xs:1,sm:0}} }}>
          <Button disabled={saving || preparingPhotos} onClick={()=>{
            if (createdBuyId) { setCancelOpen(true); return; }
            if (submission) setCustomerType('existing');
            setReviewOpen(false);
          }}>{createdBuyId?'Leave':submission?'Back to inbox':'Back to details'}</Button>
          <Box sx={{flex:1,display:{xs:'none',sm:'block'}}} />
          {canPrice && !createdBuyId && <Button variant="outlined" disabled={!intakeVerified || !canSave || saving || preparingPhotos}
            onClick={()=>void handleSubmit(true)}>Price now</Button>}
          <Button variant="contained" disabled={!intakeVerified || !canSave || saving || preparingPhotos}
            onClick={()=>void handleSubmit(false)}>{saving?'Saving...':createdBuyId?'Retry photo save':'Confirm intake and queue'}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={active && unmatchedPhone !== null} onClose={() => setUnmatchedPhone(null)} maxWidth="xs" fullWidth aria-labelledby="seller-not-found-title">
        <DialogTitle id="seller-not-found-title">Seller not found</DialogTitle>
        <DialogContent>
          <DialogContentText>
            No seller was found with {formatPhoneInput(unmatchedPhone || "")}. Create a new seller or try a different phone number?
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
          <Button onClick={() => setUnmatchedPhone(null)}>Try another number</Button>
          <Button variant="contained" onClick={() => {
            const phone = unmatchedPhone;
            if (!phone) return;
            setCustomerType("new");
            setForm((previous) => ({ ...previous, customerPhone: formatPhoneInput(phone) }));
            setUnmatchedPhone(null);
          }}>Create new seller</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={active && cancelOpen}
        onClose={() => setCancelOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Cancel buy entry?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {createdBuyId ? "The buy has already been saved. Leaving now will discard any photos that have not finished uploading." : "This will discard the current buy entry and return to the dashboard."}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelOpen(false)}>Keep editing</Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => navigate({ to: "/loot-tracker" })}
          >
            Cancel and go back
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
