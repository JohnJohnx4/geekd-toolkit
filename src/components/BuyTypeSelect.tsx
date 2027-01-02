import { Checkbox, ListItemText, ListSubheader, MenuItem, TextField } from '@mui/material';
import type { LootBuyCategoryRecord } from '../pages/reservationSupabase';

import { buyEditTypeOptions, buyFormatLabel, replaceUnspecifiedFormats } from '../utils/buyTypes';

export function BuyTypeSelect({ categories, value, onChange, disabled = false, legacyLabel = '', helperText, unrecordedGameIds = [] }: {
  categories: LootBuyCategoryRecord[]; value: string[]; onChange: (values: string[]) => void;
  disabled?: boolean; legacyLabel?: string; helperText?: string; unrecordedGameIds?: string[];
}) {
  const options = buyEditTypeOptions(categories, value);
  const optionLabel = (option: typeof options[number]) => option.format === 'unspecified'
    ? `${option.label} - ${buyFormatLabel.unspecified.toLowerCase()}` : option.label;
  const hasUnspecifiedFormat = value.some(key => key.endsWith(':unspecified'));
  return <TextField select label="Buy Type" value={value}
    onChange={(event) => onChange(replaceUnspecifiedFormats(typeof event.target.value === 'string' ? event.target.value.split(',') : event.target.value))}
    SelectProps={{ multiple: true, displayEmpty: Boolean(legacyLabel),
      renderValue: (selected) => (selected as string[]).length ? (selected as string[]).map((key) => {
        const option = options.find(item => item.value === key);
        return option ? optionLabel(option) : 'Previously selected game';
      }).join(', ') : legacyLabel,
      MenuProps: { PaperProps: { sx: { maxHeight: 'min(360px, 60dvh)' } }, MenuListProps: { sx: {
        display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        '& .MuiMenuItem-root': { minWidth: 0, minHeight: 52, px: 1, whiteSpace: 'normal' },
        '& .MuiCheckbox-root': { p: 0.75 }, '& .MuiListItemText-primary': { fontSize: '0.875rem' },
      } } },
    }}
    InputLabelProps={legacyLabel ? { shrink: true } : undefined}
    helperText={helperText || (legacyLabel ? 'The original label was saved without structured selections. Choose the correct games and formats to update it.'
      : hasUnspecifiedFormat ? 'Choose Singles or Sealed Product if you know the original format.'
      : categories.some((category) => category.is_active && category.is_buying) ? 'Select all games and product types included in this buy.' : 'No games are currently enabled for buying in Admin Controls.')}
    disabled={disabled || !options.length} required fullWidth>
    {categories.filter((category) => category.slug !== 'sealed-product' && (category.is_active && category.is_buying ||
      unrecordedGameIds.includes(category.id) || value.some((key) => key.startsWith(`${category.id}:`)))).flatMap((category) => [
      <ListSubheader key={category.id} sx={{ gridColumn: '1 / -1', position: 'static', lineHeight: '36px' }}>{category.name}{!category.is_active || !category.is_buying ? ' (not currently buying)' : ''}</ListSubheader>,
      ...options.filter((option) => option.category_id === category.id).map((option) => <MenuItem key={option.value} value={option.value} aria-label={optionLabel(option)}
        disabled={!option.available && !value.includes(option.value) && !unrecordedGameIds.includes(category.id)}
        sx={{ gridColumn: option.format === 'unspecified' ? '1 / -1' : undefined }}>
        <Checkbox checked={value.includes(option.value)} /><ListItemText primary={buyFormatLabel[option.format]} />
      </MenuItem>),
    ])}
  </TextField>;
}
