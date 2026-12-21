export type BuyPricingLine = { id: string; name: string; quantity: string; unit_price: string };
export type BuyPricingWorksheet = { singles: BuyPricingLine[]; bulk: BuyPricingLine[] };
export type SavedBuyPricingWorksheet = BuyPricingWorksheet & { revision: number };
export function pricingLineCents(line: BuyPricingLine): number | null {
  if (!/^\d{1,7}$/.test(line.quantity) || !/^\d{1,10}(\.\d{1,4})?$/.test(line.unit_price)) return null;
  const quantity = Number(line.quantity);
  if (quantity < 1 || quantity > 1000000) return null;
  const [whole, fraction = ''] = line.unit_price.split('.');
  const units = BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
  const cents = Number((units * BigInt(quantity) + 50n) / 100n);
  return Number.isSafeInteger(cents) && cents <= 999999999999 ? cents : null;
}
export function pricingWorksheetTotals(worksheet: BuyPricingWorksheet) {
  const sum = (lines: BuyPricingLine[]) => {
    if (lines.length > 1000) return null;
    let total = 0;
    for (const line of lines) { const cents = pricingLineCents(line); if (cents === null || line.name.length > 200) return null; total += cents; }
    return total <= 999999999999 ? total : null;
  };
  return { singles: sum(worksheet.singles), bulk: sum(worksheet.bulk) };
}
