import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BuyWorkflowSettings from './BuyWorkflowSettings';
const mocks=vi.hoisted(()=>({fetch:vi.fn(),save:vi.fn()}));
vi.mock('../services/supabase/buyWorkflow',()=>({defaultBuyWorkflowSettings:{warning_days:2,severe_days:5,follow_up_days:5},fetchBuyWorkflowSettings:mocks.fetch,saveBuyWorkflowSettings:mocks.save}));
describe('shared admin queue settings',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.fetch.mockResolvedValue({warning_days:3,severe_days:7,follow_up_days:6});mocks.save.mockResolvedValue(undefined);});
  it('loads persisted settings rather than replacing them with defaults',async()=>{
    render(<BuyWorkflowSettings/>);expect(await screen.findByLabelText('Priority after (days)')).toHaveValue(3);
    expect(screen.getByLabelText('Severe priority after (days)')).toHaveValue(7);expect(mocks.save).not.toHaveBeenCalled();
  });
  it.each(['0','-1','3.5','366','7'])('rejects invalid warning day thresholds: %s',async value=>{
    const user=userEvent.setup();render(<BuyWorkflowSettings/>);const input=await screen.findByLabelText('Priority after (days)');
    await user.clear(input);await user.type(input,value);expect(screen.getByRole('button',{name:'Save queue timing'})).toBeDisabled();expect(mocks.save).not.toHaveBeenCalled();
  });
  it('persists all three settings and reports save errors without discarding the draft',async()=>{
    mocks.save.mockRejectedValueOnce(new Error('Admin access is required.'));
    const user=userEvent.setup();render(<BuyWorkflowSettings/>);const input=await screen.findByLabelText('Priority after (days)');
    await user.clear(input);await user.type(input,'4');await user.click(screen.getByRole('button',{name:'Save queue timing'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Admin access');expect(input).toHaveValue(4);
    await user.click(screen.getByRole('button',{name:'Save queue timing'}));
    await screen.findByText('Buy queue timing saved for all employees.');expect(mocks.save).toHaveBeenLastCalledWith({warning_days:4,severe_days:7,follow_up_days:6});
  });
  it('never allows defaults to be saved after a failed load',async()=>{
    mocks.fetch.mockRejectedValue(new Error('Offline'));render(<BuyWorkflowSettings/>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');await waitFor(()=>expect(screen.getByRole('button',{name:'Save queue timing'})).toBeDisabled());
  });
});
