import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuyEditDialog } from './LootBuyLogPage';
import type { LootBuyLogRecord } from './reservationSupabase';

const mocks = vi.hoisted(() => ({ update: vi.fn(), one: vi.fn() }));
vi.mock('./reservationSupabase', () => ({ updateLootBuyTransactionWithEvent: mocks.update,
  fetchEmployeeApprovalRules: vi.fn().mockResolvedValue([{action:'buy_card',threshold:500},{action:'buy_payout',threshold:1000}]),
  fetchLootBuyLogRecord: mocks.one,
  BUY_HISTORY_PAGE_SIZE: 30,
  fetchLootBuyActivityEvents: vi.fn().mockResolvedValue([]),
  fetchLootBuyCategories: vi.fn().mockResolvedValue([{ id: 'pokemon', name: 'Pokemon', is_active: true, is_buying: true }]),
}));
vi.mock('../components/LootBuyPhotos', () => ({ LootBuyPhotos: () => null }));
vi.mock('../components/BuyWorkflowActions', () => ({ BuyWorkflowActions: () => null }));
vi.mock('../components/LootPaymentDialog', async () => {
  const { Dialog, Button } = await import('@mui/material');
  return { default: ({ onComplete }: { onComplete: () => void }) => <Dialog open><Button onClick={onComplete}>Save prepared payment</Button></Dialog> };
});

const buy = {
  id: 'test-buy', customer_name: 'Test Seller', customer_phone: '4075551234',
  buy_type: 'Pokemon - Singles', transaction_date: '2026-12-07', notes: '',
  is_in_progress: true, cash_ready: false, contact_status: 'not_contacted', customer_decision: null,
  appraised_value: 0, cash_offer: 0, bulk_appraised_value: 0, bulk_cash_offer: 0,
  total_appraised_value: 0, photo_urls: [],
} as unknown as LootBuyLogRecord;

describe('working on an in-progress buy', () => {
  it('shows editable manual totals without the removed card calculator', async () => {
    render(<BuyEditDialog row={{ ...buy, appraised_value: 100, cash_offer: 60 }} actorLabel="Sup" onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByLabelText('Singles market value')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('Bulk market value')).not.toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Enable saved card calculator' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Card pricing calculator')).not.toBeInTheDocument();
  });
  beforeEach(() => { vi.clearAllMocks(); mocks.update.mockResolvedValue(undefined); });
  it('loads, edits, and includes intake fields in the change summary and save', async () => {
    const user = userEvent.setup(); const onSaved = vi.fn().mockResolvedValue(undefined);
    const existing = { ...buy, number_of_items: 5, container: 'Card box' };
    render(<BuyEditDialog row={existing} actorLabel="Sup" onClose={vi.fn()} onSaved={onSaved} />);
    expect(await screen.findByLabelText('Number of items')).toHaveValue(5);
    expect(screen.getByLabelText('Container')).toHaveValue('Card box');
    await user.clear(screen.getByLabelText('Number of items')); await user.paste('12');
    await user.clear(screen.getByLabelText('Container')); await user.paste('Blue binder');
    await user.click(screen.getByRole('button', { name: 'Save Progress' }));
    const confirmation = await screen.findByRole('dialog', { name: 'Confirm buy progress' });
    expect(within(confirmation).getByRole('cell', { name: 'Number of items' })).toBeInTheDocument();
    expect(within(confirmation).getByRole('cell', { name: 'Container' })).toBeInTheDocument();
    await user.click(within(confirmation).getByRole('button', { name: 'Confirm and Save' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(existing,expect.objectContaining({ number_of_items: 12, container: 'Blue binder' })));
  });
  it('saves progress without asking for an edit reason and keeps the audit call', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(<BuyEditDialog row={buy} intakeStaffNames="Intake Employee" actorLabel="Supervisor" onClose={vi.fn()} onSaved={onSaved} />);
    expect(await screen.findByRole('heading', { name: 'Buy in Progress', level: 1 })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Reason for editing/)).not.toBeInTheDocument();
    const pricingActions = within(screen.getByRole('group', { name: 'Pricing actions' }));
    expect(pricingActions.getByRole('button', { name: 'Save Progress' })).toBeInTheDocument();
    expect(pricingActions.getByRole('button', { name: 'Finish pricing' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Save Progress' })).toHaveLength(1);
    await user.click(screen.getByLabelText('Notes'));
    await user.paste('Counted the cards');
    await user.click(screen.getByRole('button', { name: 'Save Progress' }));
    expect(await screen.findByText('Confirm buy progress')).toBeInTheDocument();
    expect(screen.queryByText('Reason')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm and Save' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(buy, expect.objectContaining({ notes: 'Counted the cards', edit_reason: 'Buy progress updated', actor_label: 'Supervisor' })));
    expect(onSaved).toHaveBeenCalledOnce();
  });
  it('keeps completed buys read-only until reopened', async () => {
    render(<BuyEditDialog row={{ ...buy, contact_status: 'picked_up' }} actorLabel="Supervisor" onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Completed Buy', level: 1 })).toBeInTheDocument();
    expect(screen.queryByLabelText('Reason for editing (optional)')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save Edit' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Finish pricing' })).not.toBeInTheDocument();
  });
  it('saves current pricing and explicitly completes it without marking cash ready', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(<BuyEditDialog row={buy} actorLabel="Supervisor" onClose={vi.fn()} onSaved={onSaved} />);
    await user.click(await screen.findByLabelText('Singles market value')); await user.paste('100');
    expect(screen.getByLabelText('Singles cash offer')).toHaveValue(60);
    await user.click(screen.getByRole('button',{name:'Percentage'}));
    await user.click(screen.getByLabelText('Bulk market value')); await user.paste('50');
    await user.clear(screen.getByLabelText('Bulk cash offer')); await user.paste('10');
    await user.click(screen.getByRole('button', { name: 'Finish pricing' }));
    expect(await screen.findByText('Finish pricing?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to payment queue' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(buy, expect.objectContaining({
      appraised_value: 100, cash_offer: 60, bulk_appraised_value: 50, bulk_cash_offer: 10,
      complete_pricing: true, is_in_progress: false, cash_ready: false, customer_decision: null,
      actor_label: 'Supervisor',
    })));
    await waitFor(()=>expect(onSaved).toHaveBeenCalledOnce());
  });
  it('requires pricing totals before completing', async () => {
    const user = userEvent.setup();
    render(<BuyEditDialog row={buy} actorLabel="Supervisor" onClose={vi.fn()} onSaved={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Finish pricing' }));
    expect(screen.getByText('Enter market value and offer totals before completing pricing.')).toBeInTheDocument();
    expect(mocks.update).not.toHaveBeenCalled();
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
  it('shows an unrecorded format as selected and replaces it with the confirmed format', async () => {
    const legacyBuy: typeof buy = { ...buy, buy_type: 'Pokemon', buy_items: [{ category_id: 'pokemon', format: 'unspecified' }] };
    const user = userEvent.setup();
    render(<BuyEditDialog row={legacyBuy} actorLabel="Supervisor" onClose={vi.fn()} onSaved={vi.fn().mockResolvedValue(undefined)} />);
    const select = await screen.findByRole('combobox', { name: /Buy Type/ });
    await waitFor(() => expect(select).toHaveTextContent('Pokemon - format not recorded'));
    await user.click(select);
    expect(screen.getByRole('option', { name: 'Pokemon - format not recorded' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Pokemon - Singles' })).toHaveAttribute('aria-selected', 'false');
    await user.click(screen.getByRole('option', { name: 'Pokemon - Sealed Product' }));
    expect(screen.queryByRole('option', { name: 'Pokemon - format not recorded' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Save Progress' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm and Save' }));
    expect(mocks.update).toHaveBeenCalledWith(legacyBuy, expect.objectContaining({
      buy_type: 'Pokemon - Sealed Product',
      buy_items: [{ category_id: 'pokemon', format: 'sealed' }],
    }));
  });
  it('saves pricing and opens payment preparation without returning to the queue', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const priced = { ...buy, appraised_value: 100, cash_offer: 60, total_appraised_value: 100, total_cash_offer: 60 };
    mocks.one.mockResolvedValue({ ...priced, is_in_progress: false, pricing_completed_at: '2026-12-08' });
    render(<BuyEditDialog row={priced} actorLabel="Sup" onClose={vi.fn()} onSaved={onSaved} />);
    await user.click(await screen.findByRole('button', { name: 'Finish pricing' }));
    await user.click(await screen.findByRole('button', { name: 'Prepare payment now' }));
    await user.click(await screen.findByRole('button', { name: 'Save prepared payment' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.update).toHaveBeenCalledWith(priced, expect.objectContaining({ complete_pricing: true }));
  });
});
