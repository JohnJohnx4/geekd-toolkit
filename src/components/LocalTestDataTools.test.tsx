import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LocalTestDataTools from './LocalTestDataTools';

const mocks=vi.hoisted(()=>({run:vi.fn(),cleanup:vi.fn(),pending:vi.fn()}));
vi.mock('../services/supabase/localTestData',()=>({
  runTestDataAction:mocks.run,finishTestDataFileCleanup:mocks.cleanup,getPendingTestDataFiles:mocks.pending,
}));

describe('local test data controls',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.pending.mockResolvedValue([]);
    mocks.run.mockResolvedValue({message:'Done'});
    mocks.cleanup.mockResolvedValue(undefined);
  });

  it('requires exact confirmation and cleans uploads after a confirmed full reset',async()=>{
    const user=userEvent.setup();
    const onUsersChanged=vi.fn();
    render(<LocalTestDataTools onUsersChanged={onUsersChanged}/>);
    const action=screen.getByRole('button',{name:'Clear all app data'});
    await waitFor(()=>expect(action).toBeEnabled());
    await user.click(action);
    const dialog=within(screen.getByRole('dialog'));
    const input=dialog.getByLabelText('Type CLEAR ALL');
    const confirm=dialog.getByRole('button',{name:'Permanently clear'});
    await user.type(input,'clear all');
    expect(confirm).toBeDisabled();
    expect(mocks.run).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input,'CLEAR ALL');
    await user.click(confirm);
    await screen.findByText('Done');
    expect(mocks.run).toHaveBeenCalledWith('clear_all','CLEAR ALL');
    expect(mocks.cleanup).toHaveBeenCalledOnce();
    expect(onUsersChanged).toHaveBeenCalledOnce();
  });

  it('does not seed anything until confirmed and shows errors in the dialog',async()=>{
    mocks.run.mockRejectedValue(new Error('Enable a buying category first.'));
    const user=userEvent.setup();
    render(<LocalTestDataTools onUsersChanged={vi.fn()}/>);
    const button=screen.getByRole('button',{name:'Add 6 months of test data'});
    await waitFor(()=>expect(button).toBeEnabled());
    await user.click(button);
    expect(mocks.run).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button',{name:'Add test data'}));
    expect(await within(screen.getByRole('dialog')).findByText('Enable a buying category first.')).toBeInTheDocument();
    expect(mocks.run).toHaveBeenCalledWith('seed_history','');
  });

  it('lets a super admin finish upload cleanup after reopening the tab',async()=>{
    mocks.pending.mockResolvedValue([{bucket:'buy-transaction-images',path:'test.jpg'}]);
    const user=userEvent.setup();
    render(<LocalTestDataTools onUsersChanged={vi.fn()}/>);
    await user.click(await screen.findByRole('button',{name:'Finish cleanup'}));
    expect(mocks.cleanup).toHaveBeenCalledOnce();
    expect(mocks.run).not.toHaveBeenCalled();
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Finish cleanup'})).not.toBeInTheDocument());
  });
});
