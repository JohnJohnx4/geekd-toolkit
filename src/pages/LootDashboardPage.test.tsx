import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LootDashboardPage from './LootDashboardPage';

const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('../hooks/useEmployeeAuth', () => ({ useEmployeeAuth: () => ({ profile: { role: 'card_supervisor', staff_profile_id: 'staff' } }) }));
vi.mock('./reservationSupabase', () => ({ fetchLootBuyLog: vi.fn().mockResolvedValue([]) }));

describe('buy queue intake shortcut', () => {
  it('opens intake even when there are no buys to start', async () => {
    const user = userEvent.setup(); render(<LootDashboardPage />);
    const newEntry = await screen.findByRole('button', { name: 'New Buy Log Entry' });
    expect(newEntry).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Start Next Buy' })).toBeDisabled();
    await user.click(newEntry);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/NewBuyEntry' });
  });
});
