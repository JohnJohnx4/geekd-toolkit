import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SellerTabletPage from './SellerTabletPage';

const mocks=vi.hoisted(()=>({lookup:vi.fn(),submit:vi.fn()}));
vi.mock('../services/supabase/counter',async importOriginal=>({
  ...await importOriginal<typeof import('../services/supabase/counter')>(),
  tabletGames:vi.fn().mockResolvedValue([{id:'pokemon',name:'Pokemon'}]),
  lookupTabletSeller:mocks.lookup,submitTablet:mocks.submit,
}));

async function enterPhone(user:ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/^Phone number/),'2025550191');
  await user.click(screen.getByRole('button',{name:'Continue'}));
}

describe('seller tablet names',()=>{
  beforeEach(()=>{
    vi.clearAllMocks();
    vi.spyOn(window,'scrollTo').mockImplementation(()=>undefined);
    sessionStorage.setItem('geekd.counter.tablet','test-token');
  });
  afterEach(()=>{sessionStorage.clear();vi.restoreAllMocks();});

  it('requires both fields and submits the trimmed full name',async()=>{
    mocks.lookup.mockResolvedValue({status:'new'});
    const user=userEvent.setup();
    render(<SellerTabletPage />);
    await enterPhone(user);
    const first=await screen.findByLabelText(/^First name/);
    const last=screen.getByLabelText(/^Last name/);
    const next=screen.getByRole('button',{name:'Continue'});
    await user.type(last,"  O'Neil  ");
    expect(next).toBeDisabled();
    await user.clear(last);
    await user.type(first,'  Maya ');
    expect(next).toBeDisabled();
    await user.type(last,' ');
    expect(next).toBeDisabled();
    await user.type(last," O'Neil  ");
    await user.click(next);
    await user.click(screen.getByRole('button',{name:'Pokemon Singles'}));
    await user.click(screen.getByRole('button',{name:'Review details'}));
    expect(screen.getByText("Maya O'Neil")).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Send to staff'}));
    expect(mocks.submit).toHaveBeenCalledWith('test-token',expect.any(String),"Maya O'Neil",'2025550191',[
      {category_id:'pokemon',format:'singles'},
    ]);
    await user.click(await screen.findByRole('button',{name:'Next customer'}));
    await enterPhone(user);
    expect(await screen.findByLabelText(/^First name/)).toHaveValue('');
    expect(screen.getByLabelText(/^Last name/)).toHaveValue('');
  });

  it('does not ask returning sellers to enter both names again',async()=>{
    mocks.lookup.mockResolvedValue({status:'existing',display_name:'Maya'});
    const user=userEvent.setup();
    render(<SellerTabletPage />);
    await enterPhone(user);
    expect(await screen.findByText('Maya')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^First name/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Last name/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Yes, continue'}));
    expect(screen.getByRole('heading',{name:'What are you selling?'})).toBeInTheDocument();
  });
});
