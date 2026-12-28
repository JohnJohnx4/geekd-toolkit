import { useEffect, useState } from 'react';
import { Alert, Stack, TextField, Typography } from '@mui/material';
import { fetchEmployeeApprovalRules } from '../pages/reservationSupabase';
import { formatMoney } from '../utils/buyFormatting';

type Limits = { card: number; payout: number };

export function useBuyLimits(id?: string) {
  const [limits, setLimits] = useState<Limits | null | undefined>();
  useEffect(() => {
    let active = true;
    setLimits(undefined);
    if (!id) return;
    fetchEmployeeApprovalRules().then(rows => {
      const card = rows.find(rule => rule.action === 'buy_card');
      const payout = rows.find(rule => rule.action === 'buy_payout');
      if (active) setLimits(card && payout ? {card:Number(card.threshold), payout:Number(payout.threshold)} : null);
    }).catch(() => { if (active) setLimits(null); });
    return () => { active = false; };
  }, [id]);
  return limits;
}

export function cardPriceError(limits: Limits, market: number, price: string, finishing: boolean) {
  if (!price) return finishing && market > 0 && market >= limits.card ? 'Enter the highest individual card price.' : '';
  if (!/^([0-9]+(\.[0-9]{1,2})?|\.[0-9]{1,2})$/.test(price) || Number(price)<=0 || Number(price)>market)
    return 'Enter a positive price up to the singles market value, with at most two decimal places.';
  return '';
}

export function BuyReviewRules({limits, market, price, onChange, disabled}: {
  limits?: Limits | null; market:number; price:string; onChange:(price:string)=>void; disabled:boolean;
}) {
  if (!limits) return limits === null ? <Alert severity="error">Unable to load approval rules. Reopen this buy to retry.</Alert> : null;
  const error = cardPriceError(limits,market,price,false);
  return <Stack spacing={1.5}>
    <Typography variant="body2" color="text.secondary">
      Manager approval is required for any card worth {formatMoney(limits.card)} or more, or a total payout of {formatMoney(limits.payout)} or more.
    </Typography>
    {(price || (market > 0 && market >= limits.card)) && <TextField type="number" label="Highest individual card price" value={price}
      onChange={event=>onChange(event.target.value)} disabled={disabled} error={!!error}
      slotProps={{htmlInput:{min:0.01,step:0.01,inputMode:'decimal'}}}
      helperText={error || 'Market value of the most expensive single card, before the offer percentage.'} />}
  </Stack>;
}
