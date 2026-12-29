export const TILL_FLOAT_CENTS = 30000;
export const TILL_COUNT = 3;
export const REGISTER_BILLS = [10000,5000,2000,1000,500,200,100];
export const REGISTER_COINS = [50,25,10,5,1];
export type DenominationCounts = Record<number,number>;

export const sumDenominations = (counts: DenominationCounts, only?: number[]) =>
  (only ?? Object.keys(counts).map(Number)).reduce((sum, denom) => sum+denom*(counts[denom] ?? 0),0);

export function planTillFloat(counts: DenominationCounts) {
  const possible = new Map<number,DenominationCounts>([[0,{}]]);
  for (const bill of [...REGISTER_BILLS].reverse()) {
    const earlierPlans = [...possible];
    for (const [total,plan] of earlierPlans) {
      const limit = Math.min(counts[bill] ?? 0,Math.floor((TILL_FLOAT_CENTS-total)/bill));
      for (let qty=1;qty<=limit;qty++) {
        const next = total+qty*bill;
        if (!possible.has(next)) possible.set(next,{...plan,[bill]:qty});
      }
    }
    const exact = possible.get(TILL_FLOAT_CENTS);
    if (exact) return exact;
  }
  return null;
}
