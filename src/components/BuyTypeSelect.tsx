import { Checkbox, ListItemText, ListSubheader, MenuItem, TextField } from '@mui/material';
import type { LootBuyCategoryRecord } from '../pages/reservationSupabase';

import { buyTypeOptions } from '../utils/buyTypes';

export function BuyTypeSelect({ categories, value, onChange, disabled = false, legacyLabel = '', helperText }: {
  categories: LootBuyCategoryRecord[]; value: string[]; onChange: (values: string[]) => void;
  disabled?: boolean; legacyLabel?: string; helperText?: string;
}) {
  const options = buyTypeOptions(categories);
  return <TextField select label="Buy Type" value={value}
    onChange={(event) => onChange(typeof event.target.value === 'string' ? event.target.value.split(',') : event.target.value)}
    SelectProps={{ multiple: true, displayEmpty: Boolean(legacyLabel),
      renderValue: (selected) => (selected as string[]).length ? (selected as string[]).map((key) => options.find((option) => option.value === key)?.label || 'Previously selected game').join(', ') : legacyLabel,
      MenuProps: { PaperProps: { sx: { maxHeight: 'min(360px, 60dvh)' } }, MenuListProps: { sx: {
        display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        '& .MuiMenuItem-root': { minWidth: 0, minHeight: 52, px: 1, whiteSpace: 'normal' },
        '& .MuiCheckbox-root': { p: 0.75 }, '& .MuiListItemText-primary': { fontSize: '0.875rem' },
      } } },
    }}
    InputLabelProps={legacyLabel ? { shrink: true } : undefined}
    helperText={helperText || (categories.some((category) => category.is_active && category.is_buying) ? 'Select all games and product types included in this buy.' : 'No games are currently enabled for buying in Admin Controls.')}
    disabled={disabled || !options.length} required fullWidth>
    {categories.filter((category) => category.slug !== 'sealed-product' && (category.is_active && category.is_buying || value.some((key) => key.startsWith(`${category.id}:`)))).flatMap((category) => [
      <ListSubheader key={category.id} sx={{ gridColumn: '1 / -1', position: 'static', lineHeight: '36px' }}>{category.name}{!category.is_active || !category.is_buying ? ' (not currently buying)' : ''}</ListSubheader>,
      ...options.filter((option) => option.category_id === category.id).map((option) => <MenuItem key={option.value} value={option.value} aria-label={option.label} disabled={!option.available && !value.includes(option.value)}>
        <Checkbox checked={value.includes(option.value)} /><ListItemText primary={option.format === 'singles' ? 'Singles' : 'Sealed Product'} />
      </MenuItem>),
    ])}
  </TextField>;
}
