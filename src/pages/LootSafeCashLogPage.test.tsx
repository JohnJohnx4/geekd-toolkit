import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LootSafeCashLogPage from './LootSafeCashLogPage';

const mocks = vi.hoisted(() => ({ workspace:vi.fn(),deposit:vi.fn(),role:'manager',rolls:vi.fn(), history:vi.fn(), fetch: vi.fn(), buy: vi.fn(), navigate: vi.fn(), day: vi.fn(), record: vi.fn(), counts:vi.fn(), count:vi.fn() }));
vi.mock('../services/supabase/registerCash',()=>({fetchRegisterWorkspace:mocks.workspace,depositRegisterBatch:mocks.deposit}));
vi.mock('../hooks/useEmployeeAuth',()=>({useEmployeeAuth:()=>({profile:{role:mocks.role,display_name:'John Correia'}})}));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('./reservationSupabase', () => ({ fetchLootSafeCashEntries: mocks.fetch, fetchLootBuyLogRecord: mocks.buy }));
vi.mock('../services/supabase/cashLedger', async importOriginal => ({
  ...await importOriginal<typeof import('../services/supabase/cashLedger')>(),
  recordSafeRolls:mocks.rolls, fetchSafeHistory:mocks.history, fetchCashDay: mocks.day, recordCashMovement: mocks.record,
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
    mocks.role='manager';
    mocks.fetch.mockResolvedValue([entry]);
    mocks.buy.mockResolvedValue({
      customer_name:'Maya Bennett',customer_phone:'4075550191',customer_id_number:'Private ID',
      buy_type:'Pokemon - Singles',transaction_date:report.day,total_appraised_value:225,total_cash_offer:150,
      contact_status:'contacted_awaiting_pickup',cash_ready:true,number_of_items:12,container:'Binder',notes:'Pick up on Friday',
    });
    mocks.day.mockResolvedValue(report);
    mocks.history.mockImplementation(async counts=>counts
      ? {counts,rows:[],total:0,pending:1,pending_value:120}
      : {counts,rows:report.entries,total:1,cash_in:0,cash_out:100,buys:1,buy_paid:100});
    mocks.record.mockResolvedValue(undefined);
    mocks.counts.mockResolvedValue([]);
    mocks.count.mockResolvedValue(undefined);
  });
  it('opens the exact linked buy in a read-only modal without leaving the filtered log', async () => {
    const user=userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(await screen.findByRole('button', { name: 'Yesterday' }));
    const link=await screen.findByRole('button', { name: 'Open buy buy-123' });
    expect(screen.getByRole('columnheader',{name:'Linked Buy'})).toBeInTheDocument();
    expect(link.closest('td')).toHaveAttribute('data-label','Linked Buy');
    expect(screen.getByText('Prepared payment')).toHaveAttribute('data-label','Movement');
    await user.click(link);
    const modal=within(screen.getByRole('dialog',{name:'Linked buy details'}));
    expect(await modal.findByText('Maya Bennett')).toBeInTheDocument();
    expect(mocks.buy).toHaveBeenCalledWith('buy-123');
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(modal.getByText('Ready for Pickup')).toBeInTheDocument();
    expect(modal.getByText('Pokemon - Singles')).toBeInTheDocument();
    expect(modal.getByText('$225.00')).toBeInTheDocument();
    expect(modal.getByText('$150.00')).toBeInTheDocument();
    expect(modal.getByText('Cash out (this entry)').parentElement).toHaveTextContent('$100.00');
    expect(modal.queryByText('Private ID')).not.toBeInTheDocument();
    expect(modal.queryByRole('button', { name: /Edit|Delete/ })).not.toBeInTheDocument();
    await user.click(modal.getByRole('button',{name:'Close'}));
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocks.history).toHaveBeenLastCalledWith(false,'2026-12-08','2026-12-08','','',0);
    expect(screen.getByText('Cashier')).toBeInTheDocument();
  });
  it('can retry a failed linked buy lookup without closing the modal', async () => {
    mocks.buy.mockRejectedValueOnce(new Error('Buy is unavailable'));
    const user=userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(await screen.findByRole('button',{name:'Open buy buy-123'}));
    const modal=within(screen.getByRole('dialog',{name:'Linked buy details'}));
    expect(await modal.findByRole('alert')).toHaveTextContent('Buy is unavailable');
    await user.click(modal.getByRole('button',{name:'Retry'}));
    expect(await modal.findByText('Maya Bennett')).toBeInTheDocument();
    expect(mocks.buy).toHaveBeenCalledTimes(2);
  });
  it('shortens the boilerplate for an ordinary buy payout', async () => {
    mocks.history.mockResolvedValue({counts:false,rows:[
      {...entry,kind:'Buy',notes:'Cash pulled from safe for buy bag'},
      {...entry,id:'return',kind:'Buy',reason:'Buy change',notes:'Cash returned to safe',direction:'in'},
    ],total:2,cash_in:20,cash_out:100,buys:1,buy_paid:100});
    render(<LootSafeCashLogPage />);
    expect(await screen.findByText('Cash added to buy')).toHaveAttribute('data-label','Movement');
    expect(screen.queryByText('Cash pulled from safe for buy bag')).not.toBeInTheDocument();
    expect(screen.getByText(/Buy change.*Cash returned to safe/)).toBeInTheDocument();
  });
  it('filters movements by business day and separates recounts from transactions',async()=>{
    const user=userEvent.setup();
    render(<LootSafeCashLogPage/>);
    await screen.findByText('Cashier');
    await user.click(screen.getByRole('button',{name:'Yesterday'}));
    expect(mocks.history).toHaveBeenLastCalledWith(false,'2026-12-08','2026-12-08','','',0);
    mocks.history.mockResolvedValue({counts:true,total:2,pending:3,pending_value:500,rows:[1,2].map(id=>({
      id,staff_label:'Lead',cash_source:'buy',counted_at:entry.entry_at,phase:'opening',business_day:report.day,
      counted_amount:98,expected_amount:100,notes:'Count '+id,quantities:{100:88,roll_25:1},
    }))});
    await user.click(screen.getByRole('tab',{name:'Safe Counts'}));
    expect(await screen.findByText('Count 2')).toBeInTheDocument();
    expect(screen.getByText('Count 1')).toBeInTheDocument();
    expect(screen.getAllByText('-$2.00')).toHaveLength(2);
    expect(screen.getAllByText('25c rolls × 1',{selector:'details div'})).toHaveLength(2);
    expect(screen.queryByText('Cashier')).not.toBeInTheDocument();
    expect(mocks.history).toHaveBeenLastCalledWith(true,'','','','',0);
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
    expect(await within(screen.getByRole('dialog',{name:'Linked buy details'})).findByText('Maya Bennett')).toBeInTheDocument();
    expect(mocks.buy).toHaveBeenCalledWith('buy-456');
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it('shows the expected opening and current totals across cash and coins', async () => {
    render(<LootSafeCashLogPage />);
    const row = (await screen.findByText('All cash')).closest('tr')!;
    expect(within(row).getByText('$270.00')).toBeInTheDocument();
    expect(within(row).getByText('$170.00')).toBeInTheDocument();
  });
  it('records a manual Buy Cash withdrawal directly and prevents both directions',async()=>{
    const user=userEvent.setup();
    render(<LootSafeCashLogPage/>);
    await screen.findByText('Cashier');
    await user.click(screen.getByRole('button',{name:'New Entry'}));
    const form=within(screen.getByRole('dialog',{name:'New Cash Log Entry'}));
    expect(form.getByLabelText('Employee name')).toHaveValue('John Correia');
    expect(form.getByText('Save Entry')).toBeDisabled();
    await user.type(form.getByLabelText('Cash out'),'20.50');
    expect(form.getByLabelText('Cash in')).toBeDisabled();
    await user.click(form.getByText('Save Entry'));
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({from:'buy',to:'external',reason:'Buy',amount:20.5}));
  });
  it('totals mixed rolls and blocks outgoing stock shortages without posting a cash amount',async()=>{
    const user=userEvent.setup();
    render(<LootSafeCashLogPage/>);
    await screen.findByText('Cashier');
    await user.click(screen.getByRole('button',{name:'New Entry'}));
    const form=within(screen.getByRole('dialog'));
    await user.click(form.getByText('Register Deposits'));
    await user.click(form.getByText('Coins'));
    expect(form.queryByLabelText('Cash in')).not.toBeInTheDocument();
    await user.click(form.getByLabelText('Add Quarters'));
    await user.click(form.getByLabelText('Add Pennies'));
    expect(form.getByLabelText('Pennies rolls')).toHaveValue('1');
    await user.click(form.getByLabelText('Remove Pennies'));
    await user.type(form.getByLabelText('Pennies rolls'),'3');
    expect(form.getByText('4 rolls')).toBeInTheDocument();
    expect(form.getByText('$11.50')).toBeInTheDocument();
    expect(form.getByText('Save Entry')).toBeDisabled();
    await user.click(form.getByText('Rolls In'));
    await user.click(form.getByText('Save Entry'));
    expect(mocks.rolls).toHaveBeenCalledWith(expect.any(String),true,{25:1,1:3},'');
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('selects pending nights, totals them in cents and banks only checked deposits',async()=>{
    mocks.workspace.mockResolvedValue({can_deposit:true,pending:[1,2].map(id=>({
      id:String(id),business_day:'2026-12-0'+id,recorded_at:entry.entry_at,staff_label:'Lead '+id,safe_drop_cents:id*10025,
    }))});
    const user=userEvent.setup();
    render(<LootSafeCashLogPage/>);
    await screen.findByText('Cashier');
    await user.click(screen.getByRole('button',{name:'Create New Bank Deposit'}));
    const form=within(screen.getByRole('dialog',{name:'Bank Deposit'}));
    expect(form.getByText('Record Deposit')).toBeDisabled();
    await user.click(await form.findByText('Select all'));
    expect(form.getByText('$300.75')).toBeInTheDocument();
    await user.click(form.getByRole('checkbox',{name:/Lead 2/}));
    expect(form.getByText('1 of 2 deposits selected')).toBeInTheDocument();
    await user.type(form.getByLabelText('Note (optional)'),'Night run');
    await user.click(form.getByText('Record Deposit'));
    expect(mocks.deposit).toHaveBeenCalledWith(['1'],expect.stringContaining('Night run'));
  });
  it('does not expose bank posting to leads',async()=>{
    mocks.role='lead';
    render(<LootSafeCashLogPage/>);
    await screen.findByText('Cashier');
    expect(screen.queryByText('Create New Bank Deposit')).not.toBeInTheDocument();
  });
  it('records a show bank deposit as money leaving show cash', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await screen.findByText('Cashier');
    await user.click(screen.getByRole('button',{name:'More cash actions'}));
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
  it('counts Buy Cash bills only without posting a cash movement', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(screen.getByRole('tab',{name:'Safe Counts'}));
    await user.click(await screen.findByRole('button',{name:'Count Safe'}));
    const dialog = within(screen.getByRole('dialog',{name:'Daily Safe Count'}));
    await user.type(dialog.getByLabelText('$20.00'),'7');
    expect(dialog.queryByLabelText('$0.25')).not.toBeInTheDocument();
    expect(dialog.getAllByText('$140.00')).toHaveLength(2);
    expect(dialog.getByText('-$10.00')).toBeInTheDocument();
    await user.type(dialog.getByLabelText('Notes'),'Short');
    await user.click(dialog.getByRole('button',{name:'Save Count'}));
    await waitFor(()=>expect(mocks.count).toHaveBeenCalledWith(expect.any(String),'2026-12-09','buy','closing',{'2000':7},'Short'));
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('uses the value per roll when counting the safe coin roll inventory', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await user.click(screen.getByRole('tab',{name:'Safe Counts'}));
    await user.click(await screen.findByRole('button',{name:'Other counts'}));
    await user.click(await screen.findByRole('button',{name:'Count safe coin rolls'}));
    const dialog = within(screen.getByRole('dialog',{name:'Count safe coin rolls'}));
    await user.type(dialog.getByLabelText('25c rolls'),'3');
    expect(dialog.getAllByText('$30.00')).toHaveLength(2);
  });
  it('limits roll withdrawals to safe stock and sends them to the register', async () => {
    const user = userEvent.setup();
    render(<LootSafeCashLogPage />);
    await screen.findByText('Cashier');
    await user.click(screen.getByRole('button',{name:'More cash actions'}));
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
