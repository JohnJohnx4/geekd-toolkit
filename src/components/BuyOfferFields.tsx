import { useId, useState } from "react";
import { Box, Button, IconButton, InputAdornment, InputBase, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { bulkTotal, lotCents, type BulkLot } from '../utils/bulkPricing';
import type { LootBuyCategoryRecord } from '../services/supabase/types';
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
  bulkLots?: BulkLot[] | null;
};

const amount = (value: string) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100);
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percentage = (market: string, offer: string) => amount(market) ? amount(offer) / amount(market) * 100 : 0;
const DEFAULT_OFFER_PERCENTAGE = 60;
const OFFER_PERCENTAGE_PRESETS = [60, 65, 70, 75, 80, 85];

function OfferSection({ title, market, offer, onChange, disabled, showHeading = true }: {
  title: string; market: string; offer: string;
  onChange: (market: string, offer: string) => void; disabled: boolean;
  showHeading?: boolean;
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
        slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "0.01", inputMode: "decimal" } }} fullWidth />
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

type Rate = Pick<LootBuyCategoryRecord, 'id' | 'name' | 'bulk_rate_per_1000'>;

function BulkOfferSection({ market, offer, lots, rates, onChange, disabled }: {
  market: string; offer: string; lots?: BulkLot[] | null; rates: Rate[];
  onChange: (market: string, offer: string, lots: BulkLot[] | null) => void; disabled: boolean;
}) {
  const [mode, setMode] = useState(() => lots?.length || (!amount(market) && !amount(offer)) ? 'per_card' : 'percentage');
  const [rows, setRows] = useState<BulkLot[]>(() => lots?.length ? lots : [{ price: '', count: '' }]);
  const changeRows = (next: BulkLot[]) => {
    setRows(next);
    onChange(market, bulkTotal(next), next);
  };
  const update = (index: number, patch: Partial<BulkLot>) =>
    changeRows(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <Stack component="section" aria-label="Bulk pricing" spacing={1.5} sx={{ minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap gap={1}>
      <Typography component="h3" variant="h6" sx={{ fontSize: 18 }}>Bulk</Typography>
      <ToggleButtonGroup exclusive size="small" value={mode} disabled={disabled} aria-label="Bulk pricing method"
        onChange={(_, next: typeof mode | null) => {
          if (!next || next === mode) return;
          setMode(next);
          if (next === "per_card") changeRows(rows);
          else onChange(market, offer, null);
        }}>
        <ToggleButton value="percentage" sx={{ gap: 0.5, fontSize: 14, px: 1 }}><PercentIcon fontSize="small" />Percentage</ToggleButton>
        <ToggleButton value="per_card" sx={{ gap: 0.5, fontSize: 14, px: 1 }}><StyleOutlinedIcon fontSize="small" />Per card</ToggleButton>
      </ToggleButtonGroup>
    </Stack>
    {mode === "percentage" ? <OfferSection title="Bulk" showHeading={false} market={market} offer={offer} onChange={(m, o) => onChange(m, o, null)} disabled={disabled} /> :
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }}>
        <TextField label="Bulk market value" type="number" value={market} disabled={disabled} fullWidth
          onChange={(event) => onChange(event.target.value, offer, rows)}
          onBlur={() => { if (market !== "") onChange((cents(amount(market)) / 100).toFixed(2), offer, rows); }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "0.01", inputMode: "decimal" } }} />
        {rows.map((row, index) => <Stack key={index} role="group" aria-label={`Bulk lot ${index+1}`} spacing={1.25}
          sx={{ borderTop:'1px solid', borderColor:'divider', pt:1 }}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <Typography variant="subtitle2" sx={{ flex:1 }}>Lot {index+1}{row.game && ' / '+row.game}</Typography>
            <Typography fontWeight={600}>{money.format(lotCents(row)/100)}</Typography>
            <Tooltip title="Remove lot"><span><IconButton size="small" disabled={disabled}
              aria-label={`Remove lot ${index+1}`} onClick={() => changeRows(rows.length === 1
                ? [{price:'',count:''}] : rows.filter((_, i) => i !== index))}><DeleteOutlineIcon fontSize="small" /></IconButton></span></Tooltip>
          </Stack>
          <Stack direction="row" flexWrap="wrap" useFlexGap gap={0.75}>
            {rates.filter(game => game.bulk_rate_per_1000).map(game =>
              <Button size="small" key={game.id} variant={row.game===game.name ? 'contained':'outlined'} disabled={disabled}
                onClick={() => update(index, {price:String(Number((Number(game.bulk_rate_per_1000)/1000).toFixed(5))),game:game.name})}>
                {game.name} · ${game.bulk_rate_per_1000} / 1,000
              </Button>)}
          </Stack>
          <Box sx={{display:'grid', gap:1, gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 150px),1fr))'}}>
            <TextField label="Bulk card count" type="number" value={row.count} disabled={disabled} fullWidth
              onChange={event => update(index, {count:event.target.value})}
              slotProps={{ htmlInput: { min: 1, step: 1, inputMode: "numeric" } }} />
            <TextField label="Bulk price per card" type="number" value={row.price} disabled={disabled} fullWidth
              onChange={event => update(index, {price:event.target.value, game:undefined})}
              slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: "any", inputMode: "decimal" } }} />
          </Box>
        </Stack>)}
        <Button startIcon={<AddIcon />} variant="outlined" disabled={disabled || rows.length>=100}
          onClick={() => changeRows([...rows, {count:'',price:''}])}>Add bulk lot</Button>
        <TextField label="Bulk cash offer" type="number" value={offer} disabled={disabled} fullWidth
          slotProps={{ input: { readOnly: true, startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { inputMode: "decimal" } }} />
      </Box>}
  </Stack>;
}

export function BuyOfferFields({ values, onChange, disabled = false, rates = [] }: {
  rates?: Rate[]; values: BuyOfferValues; onChange: (values: BuyOfferValues) => void; disabled?: boolean;
}) {
  const totalMarket = (cents(amount(values.singlesMarket)) + cents(amount(values.bulkMarket))) / 100;
  const totalOffer = (cents(amount(values.singlesOffer)) + cents(amount(values.bulkOffer))) / 100;
  const totalPercentage = totalMarket ? totalOffer / totalMarket * 100 : 0;
  return <Stack spacing={2} sx={{ containerType: "inline-size" }}>
    <Box aria-label="Pricing categories" sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', '@container (min-width: 650px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }, gap: 3, alignItems: 'start' }}>
    <OfferSection title="Singles" market={values.singlesMarket} offer={values.singlesOffer} disabled={disabled}
      onChange={(singlesMarket, singlesOffer) => onChange({ ...values, singlesMarket, singlesOffer })} />
    <Box sx={{ minWidth: 0, borderTop: '1px solid', borderColor: 'divider', pt: 2, '@container (min-width: 650px)': { borderTop: 0, pt: 0, borderLeft: '1px solid', borderColor: 'divider', pl: 3 } }}>
      <BulkOfferSection lots={values.bulkLots} rates={rates} market={values.bulkMarket} offer={values.bulkOffer} disabled={disabled}
        onChange={(bulkMarket, bulkOffer, bulkLots) => onChange({ ...values, bulkMarket, bulkOffer, bulkLots })} />
    </Box>
    </Box>
    <Box component="dl" aria-label="Combined offer totals" aria-live="polite" aria-atomic="true" sx={{ m: 0, bgcolor:'primary.main', color:'white', p:2, borderRadius:1, display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", "@container (min-width: 480px)": { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }, gap: 1.5, '@container (max-width: 479px)':{'& > :last-child':{gridColumn:'1 / -1',pt:1,borderTop:'1px solid #394362'}} }}>
      {[["Total market value", money.format(totalMarket)], ["Overall offer percentage", `${totalPercentage.toFixed(2)}%`], ["Total cash offer", money.format(totalOffer)]].map(([label, value]) => <Box key={label} sx={{ minWidth: 0 }}>
        <Typography component="dt" variant="body2" sx={{color:'#c4cde3'}}>{label}</Typography>
        <Typography component="dd" sx={{ m: 0, fontSize: 22, fontWeight: 650, color: label === "Total cash offer" ? "secondary.main" : "inherit", overflowWrap: "anywhere" }}>{value}</Typography>
      </Box>)}
    </Box>
  </Stack>;
}
