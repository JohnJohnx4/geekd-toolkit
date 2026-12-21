import { describe, expect, it } from 'vitest';
import { pricingLineCents, pricingWorksheetTotals } from './buyPricingWorksheet';
const line = (quantity: string, unit_price: string) => ({ id: 'row', name: 'Card', quantity, unit_price });
describe('buy pricing calculator', () => {
  it('rounds each row to cents before summing and handles an empty worksheet',()=>{
    expect(pricingWorksheetTotals({singles:[line('1','0.005'),line('1','0.005')],bulk:[]})).toEqual({singles:2,bulk:0});
    expect(pricingWorksheetTotals({singles:[],bulk:[]})).toEqual({singles:0,bulk:0});
    expect(pricingLineCents(line('1','1.0049'))).toBe(100);
  });
  it('enforces row, label, quantity, and monetary bounds',()=>{
    expect(pricingWorksheetTotals({singles:Array.from({length:1001},()=>line('1','1')),bulk:[]}).singles).toBeNull();
    expect(pricingWorksheetTotals({singles:[{...line('1','1'),name:'x'.repeat(201)}],bulk:[]}).singles).toBeNull();
    expect(pricingLineCents(line('1000000','0'))).toBe(0);
    expect(pricingLineCents(line('1','9999999999.99'))).toBe(999999999999);
    expect(pricingLineCents(line('2','9999999999.99'))).toBeNull();
  });
  it('calculates exact decimal prices and fractional bulk rates', () => {
    expect(pricingLineCents(line('1','1.005'))).toBe(101);
    expect(pricingLineCents(line('1000','0.003'))).toBe(300);
    expect(pricingWorksheetTotals({ singles: [line('3','0.10')], bulk: [line('1000','0.003'),line('500','0.005')] })).toEqual({ singles: 30, bulk: 550 });
  });
  it.each([line('0','1'),line('1.5','1'),line('2',''),line('1','-1'),line('1000001','1'),line('1','1.00001')])('rejects invalid or incomplete rows: %j', value => expect(pricingLineCents(value)).toBeNull());
});
