import type { LootBuyCategoryRecord } from '../pages/reservationSupabase';

export type BuyGameSelection = { category_id: string; format: 'singles' | 'sealed' };
export const buyTypeOptions = (categories: LootBuyCategoryRecord[]) => categories
  .filter((category) => category.slug !== 'sealed-product')
  .flatMap((category) => (['singles', 'sealed'] as const).map((format) => ({
    value: `${category.id}:${format}`, category_id: category.id, format,
    label: `${category.name} - ${format === 'singles' ? 'Singles' : 'Sealed Product'}`,
    available: category.is_active && category.is_buying,
  })));
