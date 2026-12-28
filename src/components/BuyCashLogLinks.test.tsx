import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuyCashLogLinks } from './BuyCashLogLinks';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('../services/supabase/payments', () => ({ fetchLootSafeCashEntries: mocks.fetch }));
const entries = [
  { id: 'original', direction: 'out', amount: 100, entry_at: '2026-12-20T12:00:00Z', staff_label: 'First employee' },
  { id: 'extra', direction: 'out', amount: 25, entry_at: '2026-12-20T13:00:00Z', staff_label: 'Second employee' },
  { id: 'returned', direction: 'in', amount: 5, entry_at: '2026-12-20T14:00:00Z', staff_label: 'Third employee' },
];
describe('individual cash log links', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.fetch.mockResolvedValue(entries); });
  it('lists every withdrawal and return and opens its exact entry', async () => {
    render(<BuyCashLogLinks buyId="buy" />);
    const user = userEvent.setup();
    for (const entry of entries) {
      const link = await screen.findByRole('button', { name: `Open cash log entry ${entry.id}` });
      expect(link).toHaveTextContent(`$${entry.amount.toFixed(2)}`);
      expect(link).toHaveTextContent(entry.staff_label);
      await user.click(link);
      expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/loot-tracker/SafeCashLog/Buy/$buyId/Entry/$entryId', params: { buyId: 'buy', entryId: entry.id } });
    }
    expect(mocks.fetch).toHaveBeenCalledWith('buy');
  });
  it('prevents navigation while buy edits are unsaved', async () => {
    render(<BuyCashLogLinks buyId="buy" disabled />);
    expect(await screen.findByRole('button', { name: 'Open cash log entry original' })).toBeDisabled();
  });
  it('supports retry if ledger entries cannot be loaded', async () => {
    mocks.fetch.mockRejectedValueOnce(new Error('Offline'));
    render(<BuyCashLogLinks buyId="buy" />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Open cash log entry extra' })).toBeInTheDocument();
  });
});
