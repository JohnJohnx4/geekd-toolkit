import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planTillFloat } from '../utils/registerCash';
import RegisterCashPage from './RegisterCashPage';

const mocks = vi.hoisted(()=>({fetch:vi.fn(),finish:vi.fn(),deposit:vi.fn(),batch:vi.fn(),role:'lead'}));
vi.mock('../hooks/useEmployeeAuth',()=>({useEmployeeAuth:()=>({profile:{is_active:true,role:mocks.role}})}));
vi.mock('./CashCalculator',()=>({default:()=> <div>Quick count utility</div>}));
vi.mock('../services/supabase/registerCash',()=>({fetchRegisterWorkspace:mocks.fetch,finishRegisterSession:mocks.finish,depositRegisterDrop:mocks.deposit,depositRegisterBatch:mocks.batch}));

const previous = {business_day:'2026-07-06',tills:Array.from({length:3},()=>({retained_cents:30025}))};
const workspace = {buy_expected_cents:5000,day:'2026-07-07',sessions:[],pending:[],previous_close:previous,can_deposit:false};
beforeEach(()=>{
  vi.clearAllMocks();sessionStorage.clear();mocks.role='lead';mocks.fetch.mockResolvedValue(workspace);
  mocks.finish.mockResolvedValue(undefined);mocks.deposit.mockResolvedValue(undefined);
});

async function fillThree(user: ReturnType<typeof userEvent.setup>, hundreds: string) {
  for (let index=0;index<3;index++) {
    await user.type(await screen.findByLabelText('$0.25'),'1');
    expect(screen.queryByLabelText('$0.50')).not.toBeInTheDocument();
    if(hundreds==='3'){
      expect(screen.queryByLabelText('$100.00')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button',{name:'Count bills'}));
      expect(screen.queryByLabelText('$0.25')).not.toBeInTheDocument();
    }
    await user.type(screen.getByLabelText('$100.00'),hundreds);
    if(hundreds==='3'){
      await user.click(screen.getByRole('button',{name:'Check till'}));
      expect(screen.getByText(/Count matches/)).toBeInTheDocument();
    }
    const next=hundreds==='3'?['Next: Front Right','Next: Bar','Count Buy Cash']:['Next till','Next till','Count safe rolls'];
    await user.click(screen.getByRole('button',{name:next[index]}));
  }
}

describe('Lead register wizard',()=>{
  it('finds a $300 float only from bills actually present',()=>{
    expect(planTillFloat({10000:1,2000:10,25:3})).toEqual({10000:1,2000:10});
    expect(planTillFloat({10000:2,2000:4,25:79})).toBeNull();
  });
  it('counts whole dollars of coins toward the target and never exceeds $300.99',()=>{
    expect(planTillFloat({10000:3,2000:5,25:83,1:24})).toEqual({10000:2,2000:4});
    expect(planTillFloat({10000:3,25:4})).toBeNull();
    expect(planTillFloat({25:1203})).toEqual({});
    expect(planTillFloat({25:1204})).toBeNull();
  });
  it('requires an explanation for a Buy Cash discrepancy',async()=>{
    const user=userEvent.setup();
    render(<RegisterCashPage/>);
    await fillThree(user,'3');
    expect(screen.queryByLabelText('$0.25')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Confirm Buy Cash is empty'}));
    await user.click(screen.getByRole('button',{name:'Count safe rolls'}));
    await user.click(screen.getByText('Confirm no rolls in safe'));
    await user.click(screen.getByRole('button',{name:'Review counts'}));
    await user.click(screen.getByRole('checkbox'));
    const save = screen.getByRole('button',{name:'Record opening'});
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText(/Discrepancy notes/),'Missing cash');
    expect(save).toBeEnabled();
  });
  it('compares the opening count with the previous close and saves it',async()=>{
    const user=userEvent.setup();
    render(<RegisterCashPage />);
    expect(await screen.findByText('Expected from 2026-07-06 close: $300.25')).toBeInTheDocument();
    await fillThree(user,'3');
    expect(screen.getByRole('button',{name:'Count safe rolls'})).toBeDisabled();
    await user.type(screen.getByLabelText('$50.00'),'1');
    await user.click(screen.getByText('Count safe rolls'));
    expect(screen.getByText('Review counts')).toBeDisabled();
    await user.click(screen.getByLabelText('Add Quarters'));
    await user.type(screen.getByLabelText('Pennies rolls'),'2');
    expect(screen.getByText('$11.00')).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Review counts'}));
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button',{name:'Record opening'}));
    await waitFor(()=>expect(mocks.finish).toHaveBeenCalledWith(expect.any(String),workspace.day,'opening',
      Array.from({length:3},()=>({counts:{10000:3,25:1},kept:undefined})), '',{5000:1},{25:1,10:0,5:0,1:2}));
  });
  it('holds $300 plus change in each till and confirms the remaining safe drop',async()=>{
    const user=userEvent.setup();
    render(<RegisterCashPage />);
    await user.click(screen.getByRole('tab',{name:'Closing'}));
    await fillThree(user,'4');
    await user.type(screen.getByLabelText('Dimes rolls'),'4');
    await user.click(screen.getByText('Review counts'));
    expect(screen.getByText(/Safe coin rolls: 4/)).toHaveTextContent('$20.00');
    expect(screen.getByText('Total Safe Deposit').parentElement).toHaveTextContent('$300.00');
    expect(screen.getAllByText('Keep in till')).toHaveLength(3);
    expect(screen.getAllByText('$100 x 3')).toHaveLength(3);
    expect(screen.getAllByText('$0.25 in coins')).toHaveLength(3);
    expect(screen.getByRole('button',{name:'Record closing'})).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button',{name:'Record closing'}));
    await waitFor(()=>expect(mocks.finish).toHaveBeenCalledWith(expect.any(String),workspace.day,'closing',
      Array.from({length:3},()=>({counts:{10000:4,25:1},kept:{10000:3}})), '',undefined,{25:0,10:4,5:0,1:0}));
  });
  it('shows the opening snapshot and batches selected drops under one bank reference',async()=>{
    const user=userEvent.setup();
    mocks.role='manager';
    const pending=['2026-07-05','2026-07-06'].map(day=>({id:day,business_day:day,staff_label:'Night Lead',safe_drop_cents:15000}));
    mocks.fetch.mockResolvedValue({...workspace,can_deposit:true,pending,sessions:[{
      business_day:workspace.day,phase:'opening',id:'open',recorded_at:'2026-07-07T15:00Z',staff_label:'Alex Cook',
      counted_cents:90075,tills:Array.from({length:3},()=>({counts:{},counted_cents:30025})),
      buy_cash:{counts:{5000:1},counted_cents:5000,expected_cents:5000}
    }]});
    render(<RegisterCashPage/>);
    await user.click(await screen.findByRole('tab',{name:'Register log'}));
    const log=within(await screen.findByRole('table',{name:'Daily register log'}));
    expect(log.getByText('AC')).toBeInTheDocument();
    expect(log.getByText('$50.00')).toBeInTheDocument();
    expect(log.getAllByText('$300.25')).toHaveLength(3);
    for(const row of pending) await user.click(screen.getByLabelText('Include '+row.business_day));
    await user.click(screen.getByRole('button',{name:/Record 2 deposits/}));
    await user.type(screen.getByLabelText('Bank deposit reference'),'Receipt 99');
    await user.click(screen.getByRole('button',{name:'Confirm deposit'}));
    expect(mocks.batch).toHaveBeenCalledWith(pending.map(row=>row.id),'Receipt 99');
  });
  it('lets a manager record the bank reference for a pending safe drop',async()=>{
    const user=userEvent.setup();
    mocks.role='manager';
    mocks.fetch.mockResolvedValue({...workspace,can_deposit:true,pending:[{id:'drop',business_day:'2026-07-06',staff_label:'Night Lead',safe_drop_cents:30000}]});
    render(<RegisterCashPage />);
    await user.click(screen.getByRole('tab',{name:'Register log'}));
    await user.click(await screen.findByRole('button',{name:'Record bank deposit'}));
    const dialog=within(screen.getByRole('dialog',{name:'Record bank deposit'}));
    await user.type(dialog.getByLabelText('Bank deposit reference'),'Receipt 123');
    await user.click(dialog.getByRole('button',{name:'Confirm deposit'}));
    await waitFor(()=>expect(mocks.deposit).toHaveBeenCalledWith('drop','Receipt 123'));
  });
});
  it('supports touch-sized increments, saves a draft, and clears only the selected till',async()=>{
    const user=userEvent.setup();
    const {unmount}=render(<RegisterCashPage />);
    await user.click(await screen.findByRole('button',{name:/No coins/}));
    await user.click(await screen.findByRole('button',{name:'Add $100.00'}));
    expect(screen.getByLabelText('$100.00')).toHaveValue('1');
    await user.click(screen.getByRole('button',{name:'Check till'}));
    await user.click(screen.getByRole('button',{name:'Next: Front Right'}));
    await user.click(screen.getByRole('button',{name:/No coins/}));
    await user.click(screen.getByRole('button',{name:'Add $20.00'}));
    unmount();
    render(<RegisterCashPage />);
    expect(await screen.findByRole('heading',{name:'Front Right Register'})).toBeInTheDocument();
    expect(screen.getByLabelText('$20.00')).toHaveValue('1');
    await user.click(screen.getByRole('button',{name:'Clear this till'}));
    await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Clear till'}));
    expect(screen.queryByLabelText('$20.00')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button',{name:'Back'}));
    await user.click(await screen.findByRole('button',{name:'Back'}));
    expect(screen.getByLabelText('$100.00')).toHaveValue('1');
  });
