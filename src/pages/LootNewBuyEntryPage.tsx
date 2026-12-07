import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Alert,
  Box,
  Button,
  Chip,
  Checkbox,
  ListSubheader,
  ListItemText,
  MenuItem,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import TextField from "../components/NumericTextField";
import AddCircleIcon from "@mui/icons-material/AddCircle";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";

import { useEmployeeAuth } from "../hooks/useEmployeeAuth";
import { BuyPhotoInput } from "../components/LootBuyPhotos";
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
  cardCount: string;
  notes: string;
};

const initialForm: BuyEntryForm = {
  customerType: "existing",
  customerName: "",
  customerPhone: "",
  customerIdNumber: "",
  buyType: [],
  cardCount: "",
  notes: "",
};

const today = () => new Date().toISOString().slice(0, 10);

const normalizePhone = (value: string) => value.replace(/\D/g, "").slice(0, 10);

const formatPhoneInput = (value: string) => {
  const digits = normalizePhone(value);

  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
};

export default function LootNewBuyEntryPage() {
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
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
    return categories.flatMap((category) => (["singles", "sealed"] as const).map((format) => ({
      value: `${category.id}:${format}`, category_id: category.id, format,
      label: `${category.name} - ${format === "singles" ? "Singles" : "Sealed Product"}`,
    })));
  }, [categories]);

  const phoneDigits = normalizePhone(form.customerPhone);
  const canSave =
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
    setError(null);
    setMatchedCustomer(null);
    setForm((previous) => ({
      ...previous,
      customerType,
      customerName: customerType === "new" ? "" : previous.customerName,
      customerPhone: customerType === "new" ? "" : previous.customerPhone,
      customerIdNumber:
        customerType === "new" ? "" : previous.customerIdNumber,
    }));
  };

  const handleLookupCustomer = async () => {
    const lookupDigits = normalizePhone(lookupPhone);

    if (lookupDigits.length !== 10) {
      setError("Enter a 10 digit phone number to find the customer.");
      return;
    }

    setLookupLoading(true);
    setError(null);
    setMatchedCustomer(null);

    try {
      const customer = await fetchLootCustomerByPhone(lookupDigits);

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

  const handleSubmit = async () => {
    if (!canSave || saving || preparingPhotos) return;

    setSaving(true);
    setError(null);

    const notes = [
      form.notes.trim(),
      form.cardCount.trim() ? `Estimated card count: ${form.cardCount.trim()}` : "",
      `Customer type: ${form.customerType}`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const created = createdBuyId ? { id: createdBuyId } : await createLootBuyEntry({
        customer_name: form.customerName,
        customer_phone: phoneDigits,
        customer_id_number: form.customerIdNumber || null,
        date: today(),
        buy_type: buyTypeOptions.filter((option) => form.buyType.includes(option.value)).map((option) => option.label).join(", "),
        buy_items: buyTypeOptions.filter((option) => form.buyType.includes(option.value)).map(({ category_id, format }) => ({ category_id, format })),
        staff_profile_id: profile?.staff_profile_id || null,
        notes,
      });
      setCreatedBuyId(created.id);
      await saveLootBuyPhotos(created.id, photos);
      const createdSummary = await fetchLootBuyLogRecord(created.id);
      setCreatedBuyId(null);
      setPhotos([]);
      setForm({
        ...initialForm,
        buyType: [],
      });
      setSubmittedBuy(createdSummary);
      setMatchedCustomer(null);
      setLookupPhone("");
      setSubmitted(true);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Unable to create buy entry."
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
      navigate({ to: `/loot-tracker/WorkInProgress/${submittedBuy.id}` });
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
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Container maxWidth="md" sx={{ py: { xs: 2.5, md: 5 } }}>
        <Stack spacing={3}>
          <Paper sx={{ p: { xs: 2.5, md: 4 } }}>
            <Stack spacing={1.5} alignItems="flex-start">
              <AddCircleIcon color="primary" sx={{ fontSize: 42 }} />
              <Chip label="Geek'd Buy Intake" color="primary" variant="outlined" />
              <Box>
                <Typography variant="h1">New Buy Entry</Typography>
                <Typography color="text.secondary" sx={{ maxWidth: 620, mt: 1 }}>
                  Record the customer and items being sold, then add the buy to the pricing queue.
                </Typography>
              </Box>
              {!submitted ? <Button variant="outlined" onClick={() => setCancelOpen(true)} disabled={saving}>Cancel buy entry</Button> : null}
            </Stack>
          </Paper>

          {error ? <Alert severity="error">{error}</Alert> : null}
          {createdBuyId && !saving ? <Alert severity="warning">The buy is saved, but its photos or summary could not finish saving. Press Retry to finish without creating another buy.</Alert> : null}
          {submitted ? (
            <Paper sx={{ p: { xs: 3, md: 5 }, textAlign: "center" }}>
              <Stack spacing={2} alignItems="center">
                <CheckCircleIcon color="success" sx={{ fontSize: 58 }} />
                <Typography variant="h2">Buy entry saved</Typography>
                <Typography color="text.secondary" sx={{ maxWidth: 560 }}>
                  The buy is in the pricing queue. Start pricing now or return to the dashboard.
                </Typography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  <Button
                    variant="contained"
                    onClick={handleStartOnTheSpotBuy}
                    disabled={startingOnTheSpot || !submittedBuy}
                  >
                    {startingOnTheSpot ? "Starting..." : "Start pricing this buy"}
                  </Button>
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
                    Customer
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
                  <Paper variant="outlined" sx={{ p: 2 }}>
                    <Stack spacing={2}>
                      <Box>
                        <Typography variant="h2">Find customer</Typography>
                        <Typography color="text.secondary">
                          Search using the customer's phone number.
                        </Typography>
                      </Box>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                        <TextField
                          label="Phone number"
                          type="tel"
                          value={lookupPhone}
                          disabled={lookupLoading || saving || Boolean(createdBuyId)}
                          onChange={(event) =>
                            setLookupPhone(formatPhoneInput(event.target.value))
                          }
                          placeholder="(407) 555-1234"
                          fullWidth
                        />
                        <Button
                          variant="contained"
                          onClick={handleLookupCustomer}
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
                  </Paper>
                ) : null}

                {form.customerType === "existing" && !matchedCustomer ? (
                  <Paper variant="outlined" sx={{ p: 2, textAlign: "center" }}>
                    <Typography color="text.secondary">
                      Search for the customer's phone number before entering the buy
                      details, or choose New seller.
                    </Typography>
                  </Paper>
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
                        : "Stored as digits only."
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
                    helperText="A Geek'd employee may verify this before finalizing the buy."
                    fullWidth
                  />
                  <TextField
                    select
                    label="Items being sold"
                    value={form.buyType}
                    onChange={(event) => updateForm("buyType", typeof event.target.value === "string" ? event.target.value.split(",") : event.target.value)}
                    SelectProps={{
                      multiple: true,
                      renderValue: (selected) => buyTypeOptions
                        .filter((option) => (selected as string[]).includes(option.value))
                        .map((option) => option.label).join(", "),
                      MenuProps: {
                        PaperProps: { sx: { maxHeight: "min(360px, 60dvh)" } },
                        MenuListProps: {
                          sx: {
                            display: "grid",
                            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                            "& .MuiMenuItem-root": {
                              minWidth: 0,
                              minHeight: 52,
                              px: 1,
                              whiteSpace: "normal",
                            },
                            "& .MuiCheckbox-root": { p: 0.75 },
                            "& .MuiListItemText-primary": { fontSize: "0.875rem" },
                          },
                        },
                      },
                    }}
                    helperText={categories.length ? "Select all games and product types included in this buy." : "No games are currently enabled for buying in Admin Controls."}
                    disabled={!categories.length}
                    required
                    fullWidth
                  >
                    {categories.flatMap((category) => [
                      <ListSubheader key={category.id} sx={{ gridColumn: "1 / -1", position: "static", lineHeight: "36px" }}>{category.name}</ListSubheader>,
                      ...buyTypeOptions.filter((option) => option.category_id === category.id).map((option) => (
                        <MenuItem key={option.value} value={option.value} aria-label={option.label}>
                          <Checkbox checked={form.buyType.includes(option.value)} />
                          <ListItemText primary={option.format === "singles" ? "Singles" : "Sealed Product"} />
                        </MenuItem>
                      )),
                    ])}
                  </TextField>
                  <TextField
                    label="About how many cards or items?"
                    type="number"
                    value={form.cardCount}
                    onChange={(event) => updateForm("cardCount", event.target.value)}
                    fullWidth
                  />
                  </Box>

                  <TextField
                  label="Buy notes"
                    value={form.notes}
                    onChange={(event) => updateForm("notes", event.target.value)}
                    multiline
                    minRows={4}
                    fullWidth
                  />
                  <BuyPhotoInput photos={photos} onChange={setPhotos} disabled={saving || Boolean(createdBuyId)} onBusyChange={setPreparingPhotos} />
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
                        onClick={handleSubmit}
                        disabled={!canSave || saving || preparingPhotos}
                      >
                        {saving ? "Saving..." : createdBuyId ? "Retry" : "Save buy entry"}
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

      <Dialog open={unmatchedPhone !== null} onClose={() => setUnmatchedPhone(null)} maxWidth="xs" fullWidth aria-labelledby="seller-not-found-title">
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
        open={cancelOpen}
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
