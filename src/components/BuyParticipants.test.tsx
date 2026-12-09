import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuyParticipants } from './BuyParticipants';
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../pages/reservationSupabase', () => ({ fetchBuyParticipants: mocks.fetch }));
describe('people involved in a buy', () => {
  beforeEach(() => mocks.fetch.mockReset());
  it('shows all returned people, independently of history pagination', async () => {
    mocks.fetch.mockResolvedValue([{ participant_id: 'intake', display_name: 'Nicole' }, { participant_id: 'pricing', display_name: 'John' }]);
    render(<BuyParticipants buyId="buy" />);
    expect(await screen.findByText('Nicole,')).toBeInTheDocument();
    expect(screen.getByText('John')).toBeInTheDocument();
    expect(mocks.fetch).toHaveBeenCalledWith('buy');
  });
  it('supports retry without treating an error as an empty list', async () => {
    mocks.fetch.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue([]);
    const user = userEvent.setup(); render(<BuyParticipants buyId="buy" />);
    expect(await screen.findByText('Unable to load people.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No employees recorded yet.')).toBeInTheDocument();
  });
  it('does not show a previous buy\'s people when a slow response arrives', async () => {
    let resolveOld!: (value: unknown[]) => void;
    mocks.fetch.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValue([{ participant_id: 'new', display_name: 'Current Employee' }]);
    const { rerender } = render(<BuyParticipants buyId="old" />);
    rerender(<BuyParticipants buyId="new" />);
    await screen.findByText('Current Employee');
    await act(async () => resolveOld([{ participant_id: 'old', display_name: 'Wrong Employee' }]));
    expect(screen.queryByText('Wrong Employee')).not.toBeInTheDocument();
  });
});
