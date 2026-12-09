export const isValidBuyItemCount = (value: string) => value.trim() === '' || (
  Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 2147483647
);
