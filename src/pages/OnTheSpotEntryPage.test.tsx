import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OnTheSpotEntryPage from './OnTheSpotEntryPage';
const mocks = vi.hoisted(() => ({ create: vi.fn(), navigate: vi.fn(), role: 'card_supervisor' }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('../hooks/useEmployeeAuth', () => ({ useEmployeeAuth: () => ({ profile: { is_active: true, role: mocks.role } }) }));
vi.mock('./reservationSupabase', () => ({ fetchEmployeeApprovalRules: vi.fn().mockResolvedValue([{action:'buy_card',threshold:500},{action:'buy_payout',threshold:1000}]), fetchActiveLootBuyCategories: vi.fn().mockResolvedValue([{ id:'pokemon',name:'Pokemon',is_active:true,is_buying:true }]), fetchLootCustomerByPhone: vi.fn() }));
vi.mock('../services/supabase/buyWorkflow', () => ({ createCompletedBuy: mocks.create }));
describe('on-the-spot completed entries', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.role = 'card_supervisor'; mocks.create.mockResolvedValue('saved-buy'); });
  it('requires a matched payment and confirmation before saving through the atomic endpoint', async () => {
    const user = userEvent.setup(); render(<OnTheSpotEntryPage />);
    await user.type(screen.getByLabelText('Customer phone number'), '2025550123');
    await user.type(screen.getByLabelText(/Customer name/), 'Test Seller');
    await user.click(screen.getByRole('combobox', { name: /Buy Type/ }));
    await user.click(await screen.findByRole('option', { name: 'Pokemon - Singles' })); await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText('Singles market value'), '100');
    await user.type(screen.getByLabelText('Cash paid ($)'), '60');
    expect(screen.getByRole('button', { name: 'Review completed entry' })).toBeDisabled();
    await user.click(screen.getByLabelText("The customer was contacted, received this payment, and Geek'd retained the purchased cards."));
    await user.click(screen.getByRole('button', { name: 'Review completed entry' }));
    expect(mocks.create).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Confirm completed entry' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ customer_name:'Test Seller',cash_offer:60,confirmed:true }),60,[]));
    expect(mocks.navigate).toHaveBeenCalledWith({ to:'/loot-tracker/CompletedBuys' });
  }, 15_000);
  it('does not expose completed-entry submission to ordinary employees', () => {
    mocks.role = 'staff'; render(<OnTheSpotEntryPage />);
    expect(screen.getByText('Card Supervisor access is required to record completed buys.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name:'Review completed entry' })).not.toBeInTheDocument();
  });
});
