import type { LootBuyCategoryRecord } from '../pages/reservationSupabase';

export type BuyGameSelection = { category_id: string; format: 'singles' | 'sealed' };
export type SavedBuyGameSelection = {
  category_id: string;
  format: BuyGameSelection['format'] | 'unspecified';
};
export const buyFormatLabel = { singles: 'Singles', sealed: 'Sealed Product', unspecified: 'Format not recorded' };

export const buyTypeOptions = (categories: LootBuyCategoryRecord[]) => categories
  .filter((category) => category.slug !== 'sealed-product')
  .flatMap((category) => (['singles', 'sealed'] as const).map((format) => ({
    value: `${category.id}:${format}`, category_id: category.id, format,
    label: `${category.name} - ${buyFormatLabel[format]}`,
    available: category.is_active && category.is_buying,
  })));

export function buyEditTypeOptions(categories: LootBuyCategoryRecord[], selected: string[]) {
  return [
    ...buyTypeOptions(categories),
    ...categories.filter(category => selected.includes(`${category.id}:unspecified`)).map(category => ({
      value: `${category.id}:unspecified`, category_id: category.id, format: 'unspecified' as const,
      label: category.name, available: false,
    })),
  ];
}

export function replaceUnspecifiedFormats(values: string[]) {
  const gamesWithFormats = new Set(values.filter(key => !key.endsWith(':unspecified')).map(key => key.split(':')[0]));
  return values.filter(key => !key.endsWith(':unspecified') || !gamesWithFormats.has(key.split(':')[0]));
}
