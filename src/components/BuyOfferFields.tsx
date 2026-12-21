import { useId, useState } from "react";
import { Box, Button, IconButton, InputAdornment, InputBase, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import PercentIcon from "@mui/icons-material/Percent";
import StyleOutlinedIcon from "@mui/icons-material/StyleOutlined";
import TextField from "./NumericTextField";

export type BuyOfferValues = {
  singlesMarket: string;
  singlesOffer: string;
  bulkMarket: string;
  bulkOffer: string;
};

const amount = (value: string) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100);
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percentage = (market: string, offer: string) => amount(market) ? amount(offer) / amount(market) * 100 : 0;
const DEFAULT_OFFER_PERCENTAGE = 60;
const OFFER_PERCENTAGE_PRESETS = [60, 65, 70, 75, 80, 85];

function OfferSection({ title, market, offer, onChange, disabled, showHeading = true, marketReadOnly = false }: {
  title: string; market: string; offer: string;
  onChange: (market: string, offer: string) => void; disabled: boolean;
  showHeading?: boolean;
  marketReadOnly?: boolean;
}) {
  const [percentDraft, setPercentDraft] = useState<string | null>(() => !amount(market) && !amount(offer) ? String(DEFAULT_OFFER_PERCENTAGE) : null);
  const rate = percentDraft === null ? percentage(market, offer) : amount(percentDraft);
  const percentageValue = percentDraft ?? String(Number(rate.toFixed(2)));
  const percentageId = useId();
  const changePercentage = (value: string) => {
    setPercentDraft(value);
    onChange(market, (cents(amount(market) * amount(value) / 100) / 100).toFixed(2));
  };
  const adjustPercentage = (delta: number) => changePercentage(String(Math.max(0, Number((rate + delta).toFixed(2)))));
  return <Stack component="section" aria-label={`${title} pricing fields`} spacing={1.5} sx={{ minWidth: 0 }}>
    {showHeading && <Typography component="h3" variant="h6" sx={{ fontSize: 18, minHeight: 44, display: 'flex', alignItems: 'center' }}>{title}</Typography>}
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }}>
      <TextField label={`${title} market value`} type="number" value={market} disabled={disabled}
        onChange={(event) => { const value = event.target.value; setPercentDraft(String(rate)); onChange(value, (cents(amount(value) * rate / 100) / 100).toFixed(2)); }}
        onBlur={() => { if (market !== "") onChange((cents(amount(market)) / 100).toFixed(2), offer); }}
        slotProps={{ input: { readOnly: marketReadOnly, startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "0.01", inputMode: "decimal" } }} fullWidth />
      <Box>
        <Typography component="label" htmlFor={percentageId} variant="body2" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>{title} offer percentage</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 44px', gap: 1, alignItems: 'center' }}>
          <Tooltip title="Decrease by 1 percentage point"><span><IconButton aria-label={`Decrease ${title} offer percentage`} disabled={disabled || rate <= 0} onClick={() => adjustPercentage(-1)} sx={{ color: 'primary.main' }}><RemoveIcon /></IconButton></span></Tooltip>
          <Stack direction="row" justifyContent="center" alignItems="baseline" sx={{ minWidth: 0 }}>
            <InputBase id={percentageId} type="number" value={percentageValue} disabled={disabled}
              onChange={(event) => changePercentage(event.target.value)}
              inputProps={{ min: 0, step: '0.1', inputMode: 'decimal' }}
              sx={{ minWidth: 0, width: `${Math.max(2, percentageValue.length) + 0.5}ch`, maxWidth: 'calc(100% - 24px)', bgcolor: 'transparent', border: 0, boxShadow: 'none', fontSize: 32, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'primary.main',
                '& input': { textAlign: 'right', p: '4px', MozAppearance: 'textfield' },
                '& input::-webkit-inner-spin-button, & input::-webkit-outer-spin-button': { WebkitAppearance: 'none', m: 0 },
              }} />
            <Typography component="span" aria-hidden="true" sx={{ fontSize: 24, fontWeight: 700, color: disabled ? 'text.disabled' : 'primary.main', pr: 0.5 }}>%</Typography>
          </Stack>
          <Tooltip title="Increase by 1 percentage point"><span><IconButton aria-label={`Increase ${title} offer percentage`} disabled={disabled} onClick={() => adjustPercentage(1)} sx={{ color: 'primary.main' }}><AddIcon /></IconButton></span></Tooltip>
        </Box>
        <Box role="group" aria-label={`${title} percentage presets`} sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 0.5, mt: 0.5 }}>
          {OFFER_PERCENTAGE_PRESETS.map((preset) => <Button key={preset} size="small" variant={rate === preset ? 'contained' : 'outlined'} aria-pressed={rate === preset} disabled={disabled}
            onClick={() => changePercentage(String(preset))}
            sx={{ minWidth: 0, minHeight: { xs: 44, sm: 32 }, p: '3px 4px', fontSize: 11, fontFamily: 'inherit', borderWidth: 1, '&:hover': { borderWidth: 1 } }}>{preset}%</Button>)}
        </Box>
      </Box>
      <TextField label={`${title} cash offer`} type="number" value={offer} disabled={disabled}
        onChange={(event) => { setPercentDraft(null); onChange(market, event.target.value); }}
        onBlur={() => { if (offer !== "") onChange(market, (cents(amount(offer)) / 100).toFixed(2)); }}
        slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "0.01", inputMode: "decimal" } }} fullWidth />
    </Box>
  </Stack>;
}

function BulkOfferSection({ market, offer, onChange, disabled, marketReadOnly = false }: {
  market: string; offer: string; onChange: (market: string, offer: string) => void; disabled: boolean;
  marketReadOnly?: boolean;
}) {
  const [mode, setMode] = useState<"percentage" | "per_card">("percentage");
  const [cardCount, setCardCount] = useState("");
  const [pricePerCard, setPricePerCard] = useState("");
  const perCardOffer = (price: string, count: string) => (cents(amount(price) * Math.trunc(amount(count))) / 100).toFixed(2);
  return <Stack component="section" aria-label="Bulk pricing" spacing={1.5} sx={{ minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap gap={1}>
      <Typography component="h3" variant="h6" sx={{ fontSize: 18 }}>Bulk</Typography>
      <ToggleButtonGroup exclusive size="small" value={mode} disabled={disabled} aria-label="Bulk pricing method"
        onChange={(_, next: typeof mode | null) => {
          if (!next || next === mode) return;
          setMode(next);
          if (next === "per_card") onChange(market, perCardOffer(pricePerCard, cardCount));
        }}>
        <ToggleButton value="percentage" sx={{ gap: 0.5, fontSize: 14, px: 1 }}><PercentIcon fontSize="small" />Percentage</ToggleButton>
        <ToggleButton value="per_card" sx={{ gap: 0.5, fontSize: 14, px: 1 }}><StyleOutlinedIcon fontSize="small" />Per card</ToggleButton>
      </ToggleButtonGroup>
    </Stack>
    {mode === "percentage" ? <OfferSection title="Bulk" showHeading={false} market={market} offer={offer} onChange={onChange} disabled={disabled} marketReadOnly={marketReadOnly} /> :
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }}>
        <TextField label="Bulk market value" type="number" value={market} disabled={disabled} fullWidth
          onChange={(event) => onChange(event.target.value, offer)}
          onBlur={() => { if (market !== "") onChange((cents(amount(market)) / 100).toFixed(2), offer); }}
          slotProps={{ input: { readOnly: marketReadOnly, startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "0.01", inputMode: "decimal" } }} />
        <TextField label="Bulk price per card" type="number" value={pricePerCard} disabled={disabled} fullWidth
          onChange={(event) => { setPricePerCard(event.target.value); onChange(market, perCardOffer(event.target.value, cardCount)); }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "any", inputMode: "decimal" } }} />
        <TextField label="Bulk card count" type="number" value={cardCount} disabled={disabled} fullWidth
          onChange={(event) => {
            const count = event.target.value;
            setCardCount(count); onChange(market, perCardOffer(pricePerCard, count));
          }}
          onBlur={() => { if (cardCount !== "") setCardCount(String(Math.trunc(amount(cardCount)))); }}
          slotProps={{ htmlInput: { min: 0, step: 1, inputMode: "numeric" } }} />
        <TextField label="Bulk cash offer" type="number" value={offer} disabled={disabled} fullWidth
          slotProps={{ input: { readOnly: true, startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { inputMode: "decimal" } }} />
      </Box>}
  </Stack>;
}

export function BuyOfferFields({ values, onChange, disabled = false, marketReadOnly = false }: {
  values: BuyOfferValues; onChange: (values: BuyOfferValues) => void; disabled?: boolean; marketReadOnly?: boolean;
}) {
  const totalMarket = (cents(amount(values.singlesMarket)) + cents(amount(values.bulkMarket))) / 100;
  const totalOffer = (cents(amount(values.singlesOffer)) + cents(amount(values.bulkOffer))) / 100;
  const totalPercentage = totalMarket ? totalOffer / totalMarket * 100 : 0;
  return <Stack spacing={2} sx={{ containerType: "inline-size" }}>
    <Box aria-label="Pricing categories" sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', '@container (min-width: 650px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }, gap: 3, alignItems: 'start' }}>
    <OfferSection title="Singles" market={values.singlesMarket} offer={values.singlesOffer} disabled={disabled} marketReadOnly={marketReadOnly}
      onChange={(singlesMarket, singlesOffer) => onChange({ ...values, singlesMarket, singlesOffer })} />
    <Box sx={{ minWidth: 0, borderTop: '1px solid', borderColor: 'divider', pt: 2, '@container (min-width: 650px)': { borderTop: 0, pt: 0, borderLeft: '1px solid', borderColor: 'divider', pl: 3 } }}>
      <BulkOfferSection market={values.bulkMarket} offer={values.bulkOffer} disabled={disabled} marketReadOnly={marketReadOnly}
        onChange={(bulkMarket, bulkOffer) => onChange({ ...values, bulkMarket, bulkOffer })} />
    </Box>
    </Box>
    <Box component="dl" aria-label="Combined offer totals" aria-live="polite" aria-atomic="true" sx={{ m: 0, borderTop: "2px solid", borderColor: "secondary.main", pt: 1.5, display: "grid", gridTemplateColumns: "1fr", "@container (min-width: 480px)": { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }, gap: 1.5 }}>
      {[["Total market value", money.format(totalMarket)], ["Overall offer percentage", `${totalPercentage.toFixed(2)}%`], ["Total cash offer", money.format(totalOffer)]].map(([label, value]) => <Box key={label} sx={{ minWidth: 0 }}>
        <Typography component="dt" variant="body2" color="text.secondary">{label}</Typography>
        <Typography component="dd" sx={{ m: 0, fontSize: 22, fontWeight: 700, color: label === "Total cash offer" ? "primary.main" : "text.primary", overflowWrap: "anywhere" }}>{value}</Typography>
      </Box>)}
    </Box>
  </Stack>;
}
