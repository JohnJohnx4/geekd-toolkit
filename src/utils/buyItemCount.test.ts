import { describe, expect, it } from 'vitest';
import { isValidBuyItemCount } from './buyItemCount';

describe('intake item counts', () => {
  it.each(['', ' ', '1', '12', '1000', '2147483647'])('accepts optional or positive whole counts: %j', (value) => {
    expect(isValidBuyItemCount(value)).toBe(true);
  });
  it.each(['0','-1','1.5','abc','Infinity','2147483648'])('rejects invalid counts: %j', (value) => {
    expect(isValidBuyItemCount(value)).toBe(false);
  });
});
