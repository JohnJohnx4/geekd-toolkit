import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuyEditDialog } from './LootBuyLogPage';
import type { LootBuyLogRecord } from './reservationSupabase';

const mocks = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('./reservationSupabase', () => ({ updateLootBuyTransactionWithEvent: mocks.update,
  fetchLootBuyCategories: vi.fn().mockResolvedValue([{ id: 'pokemon', name: 'Pokemon', is_active: true, is_buying: true }]),
}));
vi.mock('../components/LootBuyPhotos', () => ({ LootBuyPhotos: () => null }));

const buy = {
  id: 'test-buy', customer_name: 'Test Seller', customer_phone: '4075551234',
  buy_type: 'Pokemon - Singles', transaction_date: '2026-12-07', notes: '',
  is_in_progress: true, cash_ready: false, contact_status: 'not_contacted', customer_decision: null,
  appraised_value: 0, cash_offer: 0, bulk_appraised_value: 0, bulk_cash_offer: 0,
  total_appraised_value: 0, photo_urls: [],
} as unknown as LootBuyLogRecord;

describe('working on an in-progress buy', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.update.mockResolvedValue(undefined); });
  it('saves progress without asking for an edit reason and keeps the audit call', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(<BuyEditDialog row={buy} intakeStaffNames="Intake Employee" actorLabel="Supervisor" onClose={vi.fn()} onSaved={onSaved} />);
    expect(await screen.findByRole('heading', { name: 'Buy in Progress', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Entered by: Intake Employee')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Reason for editing/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Notes'), 'Counted the cards');
    await user.click(screen.getByRole('button', { name: 'Save Progress' }));
    expect(await screen.findByText('Confirm buy progress')).toBeInTheDocument();
    expect(screen.queryByText('Reason')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm and Save' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(buy, expect.objectContaining({ notes: 'Counted the cards', edit_reason: 'Buy progress updated', actor_label: 'Supervisor' })));
    expect(onSaved).toHaveBeenCalledOnce();
  });
  it('preserves the correction screen for completed buys', async () => {
    render(<BuyEditDialog row={{ ...buy, contact_status: 'picked_up' }} actorLabel="Supervisor" onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByText('Edit Buy Transaction')).toBeInTheDocument();
    expect(screen.getByLabelText('Reason for editing (optional)')).toBeInTheDocument();
  });
  it('uses the intake checklist and saves structured Buy Type selections', async () => {
    const user = userEvent.setup();
    render(<BuyEditDialog row={buy} actorLabel="Supervisor" onClose={vi.fn()} onSaved={vi.fn().mockResolvedValue(undefined)} />);
    await screen.findByRole('heading', { name: 'Buy in Progress', level: 1 });
    const select = screen.getByRole('combobox', { name: /Buy Type/ });
    await waitFor(() => expect(select).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(select);
    await user.click(screen.getByRole('option', { name: 'Pokemon - Singles' }));
    await user.click(screen.getByRole('option', { name: 'Pokemon - Sealed Product' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Save Progress' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm and Save' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(buy, expect.objectContaining({
      buy_type: 'Pokemon - Singles, Pokemon - Sealed Product',
      buy_items: [{ category_id: 'pokemon', format: 'singles' }, { category_id: 'pokemon', format: 'sealed' }],
    })));
  });
});
