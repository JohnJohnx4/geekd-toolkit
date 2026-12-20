import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LootInProgressPage, LootPricingWorkspaceRedirect } from './LootInProgressPage';

const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  useSearch: () => ({ buyId: 'selected-buy' }),
  useParams: () => ({ buyId: 'legacy-buy' }),
  Navigate: (props: unknown) => <div data-testid="redirect">{JSON.stringify(props)}</div>,
}));
vi.mock('./LootBuyLogPage', () => ({ default: ({ sectionId, requestedBuyId, onRequestedBuyClosed }: { sectionId: string; requestedBuyId: string; onRequestedBuyClosed: () => void }) => <button onClick={onRequestedBuyClosed}>{sectionId}: {requestedBuyId}</button> }));

describe('In Progress modal navigation', () => {
  it('opens the selected buy and clears its URL selection on close', async () => {
    render(<LootInProgressPage />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'in_progress: selected-buy' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/BuyLog/InProgress', search: {}, replace: true });
  });
  it('redirects saved workspace links to the shared In Progress modal', () => {
    render(<LootPricingWorkspaceRedirect />);
    expect(JSON.parse(screen.getByTestId('redirect').textContent!)).toEqual({ to: '/loot-tracker/BuyLog/InProgress', search: { buyId: 'legacy-buy' }, replace: true });
  });
});
