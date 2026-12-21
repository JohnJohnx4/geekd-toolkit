import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuyContactDialog } from './BuyContactDialog';
const record = vi.hoisted(() => vi.fn());
vi.mock('../services/supabase/buyWorkflow', () => ({ recordBuyContact: record }));
describe('contact confirmation', () => {
  beforeEach(() => { vi.resetAllMocks(); record.mockResolvedValue(undefined); });
  it.each([['Customer answered','answered'],['Left a message','left_message'],['No answer; no message left','no_answer']])('records the selected outcome: %s', async (label,outcome) => {
    const user=userEvent.setup(), saved=vi.fn(), close=vi.fn();
    render(<BuyContactDialog buyId="buy-1" customerName="Seller" onSaved={saved} onClose={close} />);
    expect(screen.getByRole('button',{name:'Confirm contact'})).toBeDisabled();
    await user.click(screen.getByLabelText(label));
    await user.click(screen.getByRole('button',{name:'Confirm contact'}));
    await waitFor(()=>expect(record).toHaveBeenCalledExactlyOnceWith('buy-1',outcome));
    expect(saved).toHaveBeenCalledOnce(); expect(close).toHaveBeenCalledOnce();
  });
  it('keeps API failures in the dialog and permits a retry without losing the selection', async () => {
    record.mockRejectedValueOnce(new Error('The buy is no longer ready for pickup.'));
    const user=userEvent.setup(),saved=vi.fn(),close=vi.fn();
    render(<BuyContactDialog buyId="buy" customerName="Seller" onSaved={saved} onClose={close} />);
    await user.click(screen.getByLabelText('Left a message')); await user.click(screen.getByRole('button',{name:'Confirm contact'}));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('no longer ready');
    expect(saved).not.toHaveBeenCalled();expect(close).not.toHaveBeenCalled();expect(screen.getByLabelText('Left a message')).toBeChecked();
    await user.click(screen.getByRole('button',{name:'Confirm contact'}));await waitFor(()=>expect(close).toHaveBeenCalledOnce());
  });
  it('locks confirmation and dismissal while saving', async () => {
    let finish!:()=>void;record.mockReturnValue(new Promise<void>(resolve=>{finish=resolve;}));
    const user=userEvent.setup(),close=vi.fn();
    render(<BuyContactDialog buyId="buy" customerName="Seller" onSaved={vi.fn()} onClose={close} />);
    await user.click(screen.getByLabelText('Customer answered'));await user.click(screen.getByRole('button',{name:'Confirm contact'}));
    expect(screen.getByRole('button',{name:'Saving...'})).toBeDisabled();expect(screen.getByRole('button',{name:'Back'})).toBeDisabled();
    await user.keyboard('{Escape}');expect(close).not.toHaveBeenCalled();
    await act(async()=>finish());expect(record).toHaveBeenCalledOnce();
  });
  it('does not save when cancelled', async () => {
    const close=vi.fn();render(<BuyContactDialog buyId="buy" customerName="Seller" onSaved={vi.fn()} onClose={close} />);
    await userEvent.setup().click(screen.getByRole('button',{name:'Back'}));expect(close).toHaveBeenCalledOnce();expect(record).not.toHaveBeenCalled();
  });
});
