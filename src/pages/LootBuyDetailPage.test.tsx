import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LootBuyDetailPage from './LootBuyDetailPage';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), names: vi.fn(), navigate: vi.fn(), from: 'cash-log' }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate, useParams: () => ({ buyId: 'linked-buy' }), useSearch: () => ({ from: mocks.from }) }));
vi.mock('../hooks/useEmployeeAuth', () => ({ useEmployeeAuth: () => ({ profile: { display_name: 'Employee' } }) }));
vi.mock('./reservationSupabase', () => ({ fetchLootBuyLogRecord: mocks.fetch, fetchLootBuyAcceptedBy: mocks.names }));
vi.mock('./LootBuyLogPage', () => ({ BuyEditDialog: ({ row, onClose }: { row: { id: string }; onClose: () => void }) => <div>{row.id}<button onClick={onClose}>Close buy</button></div> }));

describe('buy opened from cash log', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.from = 'cash-log'; mocks.fetch.mockResolvedValue({ id: 'linked-buy', accepted_by_staff_ids: ['staff'] }); mocks.names.mockResolvedValue('Intake employee'); });
  it('loads the exact buy and returns to its linked cash log', async () => {
    render(<LootBuyDetailPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Close buy' }));
    expect(mocks.fetch).toHaveBeenCalledWith('linked-buy');
    expect(mocks.names).toHaveBeenCalledWith(['staff']);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/SafeCashLog/Buy/$buyId', params: { buyId: 'linked-buy' } });
  });
  it('shows a retry when the buy cannot be loaded', async () => {
    mocks.fetch.mockRejectedValueOnce(new Error('Unable to load buy'));
    render(<LootBuyDetailPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load buy');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('linked-buy')).toBeInTheDocument();
  });
});
