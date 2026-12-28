import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LootPaymentDialog from './LootPaymentDialog';
import type { LootBuyLogRecord } from '../pages/reservationSupabase';
const mocks = vi.hoisted(() => ({ summary: vi.fn(), prepare: vi.fn(), complete: vi.fn(), approval: vi.fn(), authorize: vi.fn(), adjust: vi.fn() }));
vi.mock('../pages/reservationSupabase', () => ({ fetchBuyPaymentSummary: mocks.summary, prepareBuyPayment: mocks.prepare, completeLootBuyPaymentPlan: mocks.complete, fetchBuyApprovalStatus: mocks.approval, authorizeLootBuy: mocks.authorize, saveAdjustedBuyPayment: mocks.adjust }));
const buy = { id: 'buy', customer_name: 'Seller', total_cash_offer: 100 } as LootBuyLogRecord;
describe('payment preparation and collection', () => {
  it('explains the additional cash entry before an increased pickup is confirmed', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 100, checks: [] });
    render(<LootPaymentDialog buy={buy} actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const user = userEvent.setup();
    const cash = await screen.findByLabelText('Cash amount');
    expect(screen.queryByText(/create a new cash log entry/)).not.toBeInTheDocument();
    await user.clear(cash); await user.paste('125');
    expect(screen.getByText('Confirming pickup will withdraw an additional $25.00 from the safe and create a new cash log entry linked to this buy. Existing cash log entries will be kept.')).toBeInTheDocument();
    expect(mocks.adjust).not.toHaveBeenCalled();
    const finish = screen.getByRole('button', { name: 'Confirm payment and complete' });
    expect(finish).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /The customer accepted/ }));
    await user.click(finish);
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledWith('buy',125,[],100,100,false,true,'Sup'));
  });
  it('updates the additional cash notice and hides it when the increase is removed', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 100, checks: [] });
    render(<LootPaymentDialog buy={buy} actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const user = userEvent.setup(); const cash = await screen.findByLabelText('Cash amount');
    await user.clear(cash); await user.paste('110.50');
    expect(screen.getByText(/withdraw an additional \$10.50/)).toBeInTheDocument();
    await user.clear(cash); await user.paste('100');
    expect(screen.queryByText(/create a new cash log entry/)).not.toBeInTheDocument();
  });
  it.each([
    ['prepare','down',100], ['prepare','up',101], ['complete','down',100], ['complete','up',101],
  ] as const)('rounds cash during %s %s without a second dialog', async (mode, direction, amount) => {
    const prepared = mode === 'complete' ? 100.75 : 0;
    mocks.summary.mockResolvedValue({ cash_amount: prepared, checks: [] });
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={{ ...buy, total_cash_offer: 100.75, total_appraised_value: 200 }} mode={mode} actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: `Round ${direction}` }));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByLabelText('Cash amount')).toHaveValue(amount);
    expect(screen.getByText(`Adjusted payout: $${amount.toFixed(2)}`)).toBeInTheDocument();
    expect(screen.getByText(`Offer: ${(amount / 2).toFixed(2)}%`)).toBeInTheDocument();
    if (prepared > amount) await user.click(screen.getByRole('checkbox', { name: 'I returned $0.75 from the buy bag to the safe.' }));
    if (mode === 'complete') await user.click(screen.getByRole('checkbox', { name: /The customer accepted/ }));
    await user.click(screen.getByRole('button', { name: mode === 'prepare' ? 'Pull cash and save payment' : 'Confirm payment and complete' }));
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledWith('buy', amount, [], 100.75, prepared, prepared > amount, mode === 'complete', 'Sup'));
    expect(mocks.prepare).not.toHaveBeenCalled(); expect(mocks.complete).not.toHaveBeenCalled();
  });
  it('updates the payout directly when cash is edited and saves only on confirmation', async () => {
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={{ ...buy, total_appraised_value: 200 }} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const cash = await screen.findByLabelText('Cash amount');
    await user.clear(cash); await user.type(cash, '98.50');
    expect(screen.getByText('Adjusted payout: $98.50')).toBeInTheDocument();
    expect(screen.getByText('Offer: 49.25%')).toBeInTheDocument();
    expect(mocks.adjust).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Pull cash and save payment' }));
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledWith('buy',98.5,[],100,0,false,false,'Sup'));
  });
  it('requires cash-return confirmation and resets confirmations when cash changes', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 100, checks: [] });
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={buy} actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const cash = await screen.findByLabelText('Cash amount');
    await user.clear(cash); await user.type(cash, '99');
    await user.click(screen.getByRole('checkbox', { name: /The customer accepted/ }));
    const submit = screen.getByRole('button', { name: 'Confirm payment and complete' });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'I returned $1.00 from the buy bag to the safe.' }));
    expect(submit).toBeEnabled();
    await user.clear(cash); await user.type(cash, '98');
    expect(submit).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /The customer accepted/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'I returned $2.00 from the buy bag to the safe.' })).not.toBeChecked();
  });
  it('keeps linked checks fixed when cash changes', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 40.75, checks: [{ id: 'check', check_number: 'existing', amount: 60, status: 'prepared' }] });
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={{ ...buy, total_cash_offer: 100.75 }} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Round up' }));
    expect(screen.getByText('Adjusted payout: $101.00')).toBeInTheDocument();
    expect(screen.getByText('Linked check #existing: $60.00 (prepared)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pull cash and save payment' }));
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledWith('buy',41,[],100.75,40.75,false,false,'Sup'));
  });
  it('shows a save failure inside the main dialog and retains the edited cash for retry', async () => {
    mocks.adjust.mockRejectedValue(new Error('Payment changed on another device.'));
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const cash = await screen.findByLabelText('Cash amount');
    await user.clear(cash); await user.type(cash, '101');
    await user.click(screen.getByRole('button', { name: 'Pull cash and save payment' }));
    expect(await screen.findByText('Payment changed on another device.')).toBeInTheDocument();
    expect(cash).toHaveValue(101);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });
  beforeEach(() => { vi.resetAllMocks(); mocks.summary.mockResolvedValue({ cash_amount: 0, checks: [] }); mocks.approval.mockResolvedValue({ threshold: 1000, required: false, approved: false, can_approve: true, can_adjust: true }); });
  it('hides approval for payouts that do not require it, including the exact threshold', async () => {
    render(<LootPaymentDialog buy={{ ...buy, total_cash_offer: 1000 }} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    await screen.findByLabelText('Check number');
    await waitFor(() => expect(mocks.approval).toHaveBeenCalledWith('buy'));
    expect(screen.queryByRole('button', { name: /^Approve / })).not.toBeInTheDocument();
    expect(screen.queryByText(/requires approval/)).not.toBeInTheDocument();
  });
  it('uses configured approval requirements, then hides approval after success', async () => {
    mocks.approval.mockResolvedValueOnce({ threshold: 50, required: true, approved: false, can_approve: true })
      .mockResolvedValue({ threshold: 50, required: true, approved: true, can_approve: true });
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const user = userEvent.setup();
    const approve = await screen.findByRole('button', { name: 'Approve $100.00 Payout' });
    expect(screen.getByRole('button', { name: 'Pull cash and save payment' })).toBeDisabled();
    await user.click(approve);
    await screen.findByText('Payout approved.');
    expect(mocks.authorize).toHaveBeenCalledWith('buy', '');
    expect(screen.queryByRole('button', { name: /^Approve / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pull cash and save payment' })).toBeEnabled();
  });
  it('hides approval for an already approved payout', async () => {
    mocks.approval.mockResolvedValue({ threshold: 1000, required: true, approved: true, can_approve: true });
    render(<LootPaymentDialog buy={{ ...buy, total_cash_offer: 1250 }} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    await screen.findByLabelText('Check number');
    expect(screen.queryByRole('button', { name: /^Approve / })).not.toBeInTheDocument();
  });
  it('checks approval again when the saved offer changes', async () => {
    mocks.approval.mockResolvedValueOnce({ threshold: 1000, required: true, approved: true, can_approve: true })
      .mockResolvedValue({ threshold: 1000, required: true, approved: false, can_approve: true });
    const props = { mode: 'prepare' as const, actorLabel: 'Sup', onClose: vi.fn(), onComplete: vi.fn() };
    const { rerender } = render(<LootPaymentDialog {...props} buy={{ ...buy, total_cash_offer: 1250 }} />);
    await screen.findByLabelText('Check number');
    rerender(<LootPaymentDialog {...props} buy={{ ...buy, total_cash_offer: 1300 }} />);
    expect(await screen.findByRole('button', { name: 'Approve $1,300.00 Payout' })).toBeInTheDocument();
    expect(mocks.approval).toHaveBeenCalledTimes(2);
  });
  it('explains required approval without showing a button to an unauthorized employee', async () => {
    mocks.approval.mockResolvedValue({ threshold: 1000, required: true, approved: false, can_approve: false });
    render(<LootPaymentDialog buy={{ ...buy, total_cash_offer: 1250 }} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    expect(await screen.findByText('A manager must approve this payout before payment.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save prepared payment' })).toBeDisabled();
  });
  it('blocks payment when approval status fails and allows retrying', async () => {
    mocks.approval.mockRejectedValueOnce(new Error('Offline'));
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByRole('button', { name: 'Pull cash and save payment' })).toBeDisabled();
    await userEvent.setup().click(retry);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pull cash and save payment' })).toBeEnabled());
  });
  it('defaults a $500 buy to check rather than cash', async () => {
    render(<LootPaymentDialog buy={{ ...buy, total_cash_offer: 500 }} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    expect(await screen.findByLabelText('Check number')).toBeInTheDocument();
    expect(screen.queryByLabelText('Cash amount')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Check' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Suggested payment: check ($500 or more).')).toBeInTheDocument();
    expect(screen.getByLabelText('Check amount')).toHaveValue(500);
  });
  it('prepares cash without completing customer pickup', async () => {
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Pull cash and save payment' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith('buy',100,[],'Sup'));
    expect(mocks.complete).not.toHaveBeenCalled();
  });
  it('shows only cash fields for cash and check fields for check', async () => {
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const user = userEvent.setup();
    expect(await screen.findByLabelText('Cash amount')).toHaveValue(100);
    expect(screen.getByRole('tab', { name: 'Cash' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Add check' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Check' }));
    expect(screen.queryByLabelText('Cash amount')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Check amount')).toHaveValue(100);
    await user.click(screen.getByLabelText('Check number')); await user.paste('1234');
    await user.click(screen.getByRole('button', { name: 'Save prepared payment' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith('buy', 0, [{ check_number: '1234', amount: 100 }], 'Sup'));
  });
  it('prepares an explicitly entered mixed payout', async () => {
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'Mixed' }));
    await user.clear(screen.getByLabelText('Check amount')); await user.type(screen.getByLabelText('Check amount'), '60');
    await user.click(screen.getByLabelText('Cash amount')); await user.paste('40');
    expect(screen.getByLabelText('Check amount')).toHaveValue(60);
    await user.click(screen.getByLabelText('Check number')); await user.paste('5678');
    await user.click(screen.getByRole('button', { name: 'Pull cash and save payment' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith('buy', 40, [{ check_number: '5678', amount: 60 }], 'Sup'));
  });
  it('clears unsubmitted check details when switching back to cash', async () => {
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'Check' }));
    await user.click(screen.getByLabelText('Check number')); await user.paste('unused');
    await user.click(screen.getByRole('tab', { name: 'Cash' }));
    expect(screen.queryByLabelText('Check number')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pull cash and save payment' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith('buy', 100, [], 'Sup'));
  });
  it('preserves recorded cash and checks and disables incompatible payment methods', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 40, checks: [{ id: 'check', check_number: 'existing', amount: 60, status: 'prepared' }] });
    render(<LootPaymentDialog buy={buy} mode="prepare" actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    expect(await screen.findByText('Linked check #existing: $60.00 (prepared)')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Mixed' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Cash' })).toBeDisabled();
    expect(screen.getByRole('tab', { name: 'Check' })).toBeDisabled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save prepared payment' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith('buy', 40, [], 'Sup'));
  });
  it('requires handover confirmation and reuses the already prepared cash', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 100, checks: [] });
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={buy} actorLabel="Retail" onClose={vi.fn()} onComplete={vi.fn()} />);
    const complete = await screen.findByRole('button', { name: 'Confirm payment and complete' });
    expect(complete).toBeDisabled();
    await user.click(await screen.findByRole('checkbox'));
    await user.click(complete);
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith('buy',100,[],'Retail'));
    expect(mocks.prepare).not.toHaveBeenCalled();
  });
  it('blocks another payment on a reopened buy with already-collected funds', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 100, checks: [], reconciliation_required: true });
    const user = userEvent.setup();
    render(<LootPaymentDialog buy={buy} actorLabel="Sup" onClose={vi.fn()} onComplete={vi.fn()} />);
    await user.click(await screen.findByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Confirm payment and complete' })).toBeDisabled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});
