import { Box, Button, IconButton, InputAdornment, Stack, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import TextField from './NumericTextField';
import { pricingLineCents, pricingWorksheetTotals, type BuyPricingLine, type BuyPricingWorksheet } from '../forms/buyPricingWorksheet';
const money = (cents: number | null) => cents === null ? 'Incomplete' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

export function BuyPricingCalculator({ value, onChange, disabled }: { value: BuyPricingWorksheet; onChange: (value: BuyPricingWorksheet) => void; disabled: boolean }) {
  const totals = pricingWorksheetTotals(value);
  const change = (kind: keyof BuyPricingWorksheet, id: string, field: keyof BuyPricingLine, entry: string) => onChange({ ...value, [kind]: value[kind].map(line => line.id === id ? { ...line, [field]: entry } : line) });
  return <Stack component="section" aria-label="Card pricing calculator" spacing={2} sx={{ py: 2, borderTop: '1px solid', borderColor: 'divider' }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
      <Typography variant="h2">Card pricing calculator</Typography>
      <Stack direction="row" gap={0.5} flexWrap="wrap">
        {[['TCGPlayer','https://www.tcgplayer.com/'],['eBay','https://www.ebay.com/'],['ALT','https://www.alt.xyz/']].map(([label,url]) => <Button key={label} component="a" href={url} target="_blank" rel="noopener noreferrer" size="small" endIcon={<OpenInNewIcon sx={{ fontSize: 14 }} />}>{label}</Button>)}
      </Stack>
    </Stack>
    {(['singles','bulk'] as const).map(kind => <Stack key={kind} spacing={1.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="h6">{kind === 'singles' ? 'Singles' : 'Bulk pricing groups'}</Typography><Typography fontWeight={700}>{money(totals[kind])}</Typography></Stack>
      {value[kind].map((line,index) => <Box key={line.id} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr 44px', sm: 'minmax(100px, 2fr) minmax(75px, 1fr) minmax(90px, 1fr) 90px 44px' }, gap: 1, alignItems: 'center', py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
        <TextField label={kind === 'singles' ? `Card ${index+1}` : `Bulk group ${index+1}`} value={line.name} disabled={disabled} onChange={event => change(kind,line.id,'name',event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }} />
        <TextField label="Quantity" type="number" value={line.quantity} disabled={disabled} onChange={event => change(kind,line.id,'quantity',event.target.value)} slotProps={{ htmlInput: { min: 1, max: 1000000, step: 1 } }} />
        <TextField label="Unit market price" type="number" value={line.unit_price} disabled={disabled} onChange={event => change(kind,line.id,'unit_price',event.target.value)} onBlur={() => { if (line.unit_price !== '' && Number.isFinite(Number(line.unit_price)) && Number(line.unit_price) >= 0) change(kind,line.id,'unit_price',String(Number(line.unit_price))); }} slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { min: 0, step: '0.0001', inputMode: 'decimal' } }} />
        <Typography sx={{ gridColumn: { xs: '1 / 3', sm: 'auto' }, gridRow: { xs: 3, sm: 'auto' }, textAlign: { sm: 'right' }, fontWeight: 600, fontSize: 13 }}>{money(pricingLineCents(line))}</Typography>
        <Tooltip title="Remove pricing row"><span><IconButton aria-label={`Remove ${kind} row ${index+1}`} disabled={disabled} onClick={() => onChange({ ...value, [kind]: value[kind].filter(item=>item.id!==line.id) })}><DeleteOutlineIcon /></IconButton></span></Tooltip>
      </Box>)}
      {!disabled && <Button startIcon={<AddIcon />} sx={{ alignSelf: 'flex-start' }} disabled={value[kind].length >= 1000} onClick={() => onChange({ ...value, [kind]: [...value[kind], { id: crypto.randomUUID(), name: '', quantity: '1', unit_price: '' }] })}>Add {kind === 'singles' ? 'card' : 'bulk group'}</Button>}
    </Stack>)}
  </Stack>;
}
