import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LootPaymentDialog from './LootPaymentDialog';
import type { LootBuyLogRecord } from '../pages/reservationSupabase';
const mocks = vi.hoisted(() => ({ summary: vi.fn(), prepare: vi.fn(), complete: vi.fn(), approval: vi.fn(), authorize: vi.fn() }));
vi.mock('../pages/reservationSupabase', () => ({ fetchBuyPaymentSummary: mocks.summary, prepareBuyPayment: mocks.prepare, completeLootBuyPaymentPlan: mocks.complete, fetchBuyApprovalStatus: mocks.approval, authorizeLootBuy: mocks.authorize }));
const buy = { id: 'buy', customer_name: 'Seller', total_cash_offer: 100 } as LootBuyLogRecord;
describe('payment preparation and collection', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.summary.mockResolvedValue({ cash_amount: 0, checks: [] }); mocks.approval.mockResolvedValue({ threshold: 1000, required: false, approved: false, can_approve: true }); });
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
    expect(mocks.authorize).toHaveBeenCalledWith('buy');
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
    expect(await screen.findByText('An authorized approver must approve this payout before payment.')).toBeInTheDocument();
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
    expect(screen.getByLabelText('Cash amount')).toHaveValue(null);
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
