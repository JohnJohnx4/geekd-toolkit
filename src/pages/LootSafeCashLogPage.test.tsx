import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LootSafeCashLogPage from './LootSafeCashLogPage';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), navigate: vi.fn(), day: vi.fn(), record: vi.fn(), counts:vi.fn(), count:vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('./reservationSupabase', () => ({ fetchLootSafeCashEntries: mocks.fetch }));
vi.mock('../services/supabase/cashLedger', async importOriginal => ({
  ...await importOriginal<typeof import('../services/supabase/cashLedger')>(),
  fetchCashDay: mocks.day, recordCashMovement: mocks.record,
  fetchCashCounts:mocks.counts, recordCashCount:mocks.count,
}));
const entry = { id: 'cash', buy_transaction_id: 'buy-123', entry_at: '2026-12-09T12:00:00Z', amount: 100, direction: 'out', reason: 'Buy', notes: 'Prepared payment' };
const report = {
  day: '2026-12-09', current_day: '2026-12-09', opens_at: '2026-12-09T11:00:00Z', closes_at: '2026-12-10T11:00:00Z',
  totals: { buy: { opening: 250, closing: 150, deposits: 0, withdrawals: 100 }, coins: { opening: 20, closing: 20, deposits: 0, withdrawals: 0 } },
  rolls: { 25: 2 }, entries: [{ ...entry, cash_source: 'buy', staff_label: 'Cashier' }], has_more: false,
};

describe('linked safe cash entries', () => {
  it('loads an individual entry scoped to its buy', async () => {
    render(<LootSafeCashLogPage buyId="buy-123" entryId="cash" />);
    await screen.findByText('Prepared payment');
    expect(mocks.fetch).toHaveBeenCalledWith('buy-123', 'cash');
    await userEvent.setup().click(screen.getByRole('button', { name: 'All Cash Entries for This Buy' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId: 'buy-123' } });
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetch.mockResolvedValue([entry]);
    mocks.day.mockResolvedValue(report);
    mocks.record.mockResolvedValue(undefined);
    mocks.counts.mockResolvedValue([]);
    mocks.count.mockResolvedValue(undefined);
  });
  it('opens the exact linked buy and does not offer deletion of linked payments', async () => {
    render(<LootSafeCashLogPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Open buy buy-123' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/BuyLog/Entry/$buyId', params: { buyId: 'buy-123' }, search: { from: 'cash-log' } });
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.getByText('Cashier')).toBeInTheDocument();
  });
  it('loads only the selected buy and reloads when the selected buy changes', async () => {
    const { rerender } = render(<LootSafeCashLogPage buyId="buy-123" />);
    await screen.findByText('Prepared payment');
    expect(mocks.fetch).toHaveBeenCalledWith('buy-123');
    expect(screen.queryByRole('button', { name: 'New Entry' })).not.toBeInTheDocument();
    mocks.fetch.mockResolvedValue([]);
    rerender(<LootSafeCashLogPage buyId="buy-456" />);
    await screen.findByText('No cash entries linked to this buy yet.');
    expect(mocks.fetch).toHaveBeenLastCalledWith('buy-456');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open Buy' }));
    expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ params: { buyId: 'buy-456' } }));
  });
  it('shows the expected opening and current totals across cash and coins', async () => {
    render(<LootSafeCashLogPage />);
    const row = (await screen.findByText('All cash')).closest('tr')!;
    expect(within(row).getByText('$270.00')).toBeInTheDocument();
    expect(within(row).getByText('$170.00')).toBeInTheDocument();
  });
  it('records a show bank deposit as money leaving show cash', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(await screen.findByRole('combobox', { name: 'Cash source' }));
    await user.click(screen.getByRole('option', { name: 'Show cash' }));
    await user.click(screen.getByRole('button', { name: 'Withdraw cash' }));
    const dialog = screen.getByRole('dialog', { name: 'Withdraw cash' });
    await user.type(within(dialog).getByLabelText('Amount'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Record movement' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({
      from: 'show', to: 'external', amount: 100, reason: 'Deposit show cash at bank',
    })));
  });
  it('counts bills and loose coins without posting a cash movement', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(await screen.findByRole('button',{name:'Count buy cash'}));
    const dialog = within(screen.getByRole('dialog',{name:'Count buy cash'}));
    await user.type(dialog.getByLabelText('$20.00'),'7');
    await user.type(dialog.getByLabelText('$0.25'),'2');
    expect(dialog.getByText('$140.50')).toBeInTheDocument();
    expect(dialog.getByText('-$9.50')).toBeInTheDocument();
    await user.click(dialog.getByRole('button',{name:'Save count'}));
    await waitFor(()=>expect(mocks.count).toHaveBeenCalledWith(expect.any(String),'2026-12-09','buy','closing',{'2000':7,'25':2}));
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('uses the value per roll when counting the safe coin roll inventory', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(await screen.findByRole('button',{name:'Count safe coin rolls'}));
    const dialog = within(screen.getByRole('dialog',{name:'Count safe coin rolls'}));
    await user.type(dialog.getByLabelText('25c rolls'),'3');
    expect(dialog.getByText('$30.00')).toBeInTheDocument();
  });
  it('limits roll withdrawals to safe stock and sends them to the register', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(await screen.findByRole('button', { name: 'Send rolls to register' }));
    const dialog = screen.getByRole('dialog', { name: 'Send rolls to register' });
    const count = within(dialog).getByLabelText('Roll count');
    const save = within(dialog).getByRole('button', { name: 'Record movement' });
    await user.type(count, '3');
    expect(save).toBeDisabled();
    await user.clear(count);
    await user.type(count, '2');
    await user.click(save);
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({
      from: 'coins', to: 'register', rolls: 2, denomination: 25,
    })));
  });
});
