import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuyWorkflowActions } from './BuyWorkflowActions';
import type { LootBuyLogRecord } from '../pages/reservationSupabase';
const mocks = vi.hoisted(() => ({ navigate: vi.fn(), role: 'card_supervisor', transition: vi.fn(), returned: vi.fn(), summary: vi.fn(), acceptedBy: vi.fn(), contact: vi.fn() }));
vi.mock('../services/supabase/buyWorkflow', () => ({ recordBuyContact: mocks.contact }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('../hooks/useEmployeeAuth', () => ({ useEmployeeAuth: () => ({ profile: { is_active: true, role: mocks.role, display_name: 'Supervisor' } }) }));
vi.mock('../pages/reservationSupabase', () => ({ fetchBuyPaymentSummary: mocks.summary, fetchLootBuyAcceptedBy: mocks.acceptedBy, transitionLootBuy: mocks.transition, returnBuyPayment: mocks.returned, updateLootPickupWorkflow: mocks.contact }));
vi.mock('./LootPaymentDialog', () => ({ default: () => <div>Payment dialog</div> }));
vi.mock('./BuyParticipants', () => ({ BuyParticipants: () => null }));
vi.mock('./BuyCashLogLinks', () => ({ BuyCashLogLinks: ({ buyId }: { buyId: string }) => <div>Cash entries for {buyId}</div> }));
vi.mock('./BuyActivityHistory', () => ({ BuyActivityHistory: ({ buyId }: { buyId: string }) => <div>History for {buyId}</div> }));
const buy = { id: 'buy', customer_name: 'Seller', cash_ready: false, contact_status: 'not_contacted', customer_decision: null, pricing_completed_at: '2026-12-08', is_in_progress: false } as LootBuyLogRecord;
describe('contextual buy actions', () => {
  it('offers a confirmed return instead of another cash pull when cash is linked', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 100, checks: [] });
    render(<BuyWorkflowActions buy={buy} onChanged={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Return Cash' }));
    expect(screen.queryByRole('button', { name: 'Pull Cash from Safe / Prepare Check' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(mocks.returned).not.toHaveBeenCalled();
  });
  it('opens linked cash entries from a completed buy', async () => {
    mocks.summary.mockResolvedValue({ cash_amount: 150, checks: [] });
    render(<BuyWorkflowActions buy={{ ...buy, contact_status: 'picked_up' }} onChanged={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'View Cash Log' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId: 'buy' } });
  });
  it('keeps cash history accessible after funds have been returned', async () => {
    render(<BuyWorkflowActions buy={buy} onChanged={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Linked Cash Log' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId: 'buy' } });
  });
  beforeEach(() => { vi.clearAllMocks(); mocks.role = 'card_supervisor'; mocks.summary.mockResolvedValue({ cash_amount: 0, checks: [], cards_returned_at: null }); });
  it('uses the original intake staff rather than the currently logged-in supervisor', async () => {
    mocks.acceptedBy.mockResolvedValue('Intake Employee');
    render(<BuyWorkflowActions buy={{ ...buy, accepted_by_staff_ids: ['intake-staff'] }} onChanged={vi.fn()} />);
    expect(await screen.findByText('Accepted by: Intake Employee')).toBeInTheDocument();
    expect(mocks.acceptedBy).toHaveBeenCalledWith(['intake-staff']);
    expect(screen.queryByText('Accepted by: Supervisor')).not.toBeInTheDocument();
  });
  it('lets a supervisor prepare safe cash directly from a priced buy', async () => {
    const user = userEvent.setup(); render(<BuyWorkflowActions buy={buy} onChanged={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Pull Cash from Safe / Prepare Check' }));
    expect(screen.getByText('Payment dialog')).toBeInTheDocument();
  });
  it('requires a reason and records the expected state when reopening', async () => {
    const user = userEvent.setup(); const changed = vi.fn();
    render(<BuyWorkflowActions buy={{ ...buy, contact_status: 'picked_up' }} onChanged={changed} />);
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Reopen Buy' }));
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await user.click(screen.getByLabelText(/Reason/));
    await user.paste('Returned one card');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(mocks.transition).toHaveBeenCalledWith('buy','reopen','Returned one card','completed'));
    expect(changed).toHaveBeenCalledOnce();
  });
  it('does not expose safe preparation or reopening to retail staff', async () => {
    mocks.role = 'staff'; render(<BuyWorkflowActions buy={{ ...buy, cash_ready: true }} onChanged={vi.fn()} />);
    const user = userEvent.setup();
    expect(screen.queryByRole('button', { name: /Pull Cash/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reopen/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Complete Pickup' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    expect(screen.queryByRole('menuitem', { name: 'Reopen Buy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Cancel Buy' })).not.toBeInTheDocument();
  });
  it('keeps history collapsed until selected from the menu', async () => {
    const user = userEvent.setup(); render(<BuyWorkflowActions buy={buy} onChanged={vi.fn()} />);
    expect(screen.queryByText('History for buy')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark Called' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Buy' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Buy History - Logs' }));
    expect(await screen.findByText('History for buy')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close buy history' }));
    await waitFor(() => expect(screen.queryByText('History for buy')).not.toBeInTheDocument());
  });
  it('preserves contact actions and cancellation confirmation in the menu', async () => {
    const user = userEvent.setup(); const changed = vi.fn(); render(<BuyWorkflowActions buy={{ ...buy, cash_ready: true }} onChanged={changed} />);
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Mark Called' }));
    expect(mocks.contact).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('Customer answered'));
    await user.click(screen.getByRole('button', { name: 'Confirm contact' }));
    await waitFor(() => expect(mocks.contact).toHaveBeenCalledWith('buy', 'answered'));
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Cancel Buy' }));
    expect(await screen.findByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(mocks.transition).not.toHaveBeenCalled();
  });
  it('allows reading logs with unsaved changes but disables actions that would change the buy', async () => {
    const user = userEvent.setup(); render(<BuyWorkflowActions buy={buy} disabled onChanged={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'More buy options' }));
    expect(screen.getByRole('menuitem', { name: 'Mark Called' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Cancel Buy' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Linked Cash Log' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Buy History - Logs' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});
