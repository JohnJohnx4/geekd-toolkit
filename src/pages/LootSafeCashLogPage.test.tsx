import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LootSafeCashLogPage from './LootSafeCashLogPage';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), navigate: vi.fn(), remove: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('./reservationSupabase', () => ({ fetchLootSafeCashEntries: mocks.fetch, deleteLootSafeCashEntry: mocks.remove, createLootSafeCashEntry: vi.fn() }));
const entry = { id: 'cash', buy_transaction_id: 'buy-123', entry_at: '2026-12-09T12:00:00Z', amount: 100, direction: 'out', reason: 'Buy', notes: 'Prepared payment' };

describe('linked safe cash entries', () => {
  it('loads an individual entry scoped to its buy', async () => {
    render(<LootSafeCashLogPage buyId="buy-123" entryId="cash" />);
    await screen.findByText('Prepared payment');
    expect(mocks.fetch).toHaveBeenCalledWith('buy-123', 'cash');
    await userEvent.setup().click(screen.getByRole('button', { name: 'All Cash Entries for This Buy' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId: 'buy-123' } });
  });
  beforeEach(() => { vi.clearAllMocks(); mocks.fetch.mockResolvedValue([entry]); });
  it('opens the exact linked buy and does not offer deletion of linked payments', async () => {
    render(<LootSafeCashLogPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Open buy buy-123' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/BuyLog/Entry/$buyId', params: { buyId: 'buy-123' }, search: { from: 'cash-log' } });
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.getByText('Linked payment')).toBeInTheDocument();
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
  it('retains deletion for standalone cash entries only', async () => {
    mocks.fetch.mockResolvedValue([entry, { ...entry, id: 'standalone', buy_transaction_id: null, notes: 'Standalone entry' }]);
    mocks.remove.mockResolvedValue(undefined);
    render(<LootSafeCashLogPage />);
    const cell = await screen.findByText('Standalone entry');
    await userEvent.setup().click(within(cell.closest('tr')!).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('standalone'));
  });
});
