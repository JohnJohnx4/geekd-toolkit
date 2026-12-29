import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planTillFloat } from '../utils/registerCash';
import RegisterCashPage from './RegisterCashPage';

const mocks = vi.hoisted(()=>({fetch:vi.fn(),finish:vi.fn(),deposit:vi.fn(),role:'lead'}));
vi.mock('../hooks/useEmployeeAuth',()=>({useEmployeeAuth:()=>({profile:{is_active:true,role:mocks.role}})}));
vi.mock('./CashCalculator',()=>({default:()=> <div>Quick count utility</div>}));
vi.mock('../services/supabase/registerCash',()=>({fetchRegisterWorkspace:mocks.fetch,finishRegisterSession:mocks.finish,depositRegisterDrop:mocks.deposit}));

const previous = {business_day:'2026-07-06',tills:Array.from({length:3},()=>({retained_cents:30025}))};
const workspace = {day:'2026-07-07',sessions:[],pending:[],previous_close:previous,can_deposit:false};
beforeEach(()=>{
  vi.clearAllMocks();sessionStorage.clear();mocks.role='lead';mocks.fetch.mockResolvedValue(workspace);
  mocks.finish.mockResolvedValue(undefined);mocks.deposit.mockResolvedValue(undefined);
});

async function fillThree(user: ReturnType<typeof userEvent.setup>, hundreds: string) {
  for (let index=0;index<3;index++) {
    await user.type(await screen.findByLabelText('$100.00'),hundreds);
    await user.type(screen.getByLabelText('$0.25'),'1');
    await user.click(screen.getByRole('button',{name:index===2?'Review counts':'Next till'}));
  }
}

describe('Lead register wizard',()=>{
  it('finds a $300 float only from bills actually present',()=>{
    expect(planTillFloat({10000:1,2000:10,25:5})).toEqual({10000:1,2000:10});
    expect(planTillFloat({10000:2,2000:4,25:80})).toBeNull();
  });
  it('compares the opening count with the previous close and saves it',async()=>{
    const user=userEvent.setup();
    render(<RegisterCashPage />);
    expect(await screen.findByText('Expected from 2026-07-06 close: $300.25')).toBeInTheDocument();
    await fillThree(user,'3');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button',{name:'Record opening'}));
    await waitFor(()=>expect(mocks.finish).toHaveBeenCalledWith(expect.any(String),workspace.day,'opening',
      Array.from({length:3},()=>({counts:{10000:3,25:1},kept:undefined})), ''));
  });
  it('holds $300 plus change in each till and confirms the remaining safe drop',async()=>{
    const user=userEvent.setup();
    render(<RegisterCashPage />);
    await user.click(screen.getByRole('tab',{name:'Closing'}));
    await fillThree(user,'4');
    expect(screen.getByText('Total Safe Deposit').parentElement).toHaveTextContent('$300.00');
    expect(screen.getAllByText('Keep in till')).toHaveLength(3);
    expect(screen.getAllByText('$100 x 3')).toHaveLength(3);
    expect(screen.getAllByText('$0.25 in coins')).toHaveLength(3);
    expect(screen.getByRole('button',{name:'Record closing'})).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button',{name:'Record closing'}));
    await waitFor(()=>expect(mocks.finish).toHaveBeenCalledWith(expect.any(String),workspace.day,'closing',
      Array.from({length:3},()=>({counts:{10000:4,25:1},kept:{10000:3}})), ''));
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
    await user.click(await screen.findByRole('button',{name:'Add $100.00'}));
    expect(screen.getByLabelText('$100.00')).toHaveValue('1');
    await user.click(screen.getByRole('button',{name:'Next till'}));
    await user.click(screen.getByRole('button',{name:'Add $20.00'}));
    unmount();
    render(<RegisterCashPage />);
    expect(await screen.findByRole('heading',{name:'Count till 2 of 3'})).toBeInTheDocument();
    expect(screen.getByLabelText('$20.00')).toHaveValue('1');
    await user.click(screen.getByRole('button',{name:'Clear this till'}));
    await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Clear till'}));
    expect(screen.getByLabelText('$20.00')).toHaveValue('');
    await user.click(await screen.findByRole('button',{name:'Back'}));
    expect(screen.getByLabelText('$100.00')).toHaveValue('1');
  });
