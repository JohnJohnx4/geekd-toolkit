import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LootBuyPhotos } from './LootBuyPhotos';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), sign: vi.fn() }));
vi.mock('../pages/reservationSupabase', () => ({ fetchLootBuyPhotos: mocks.fetch, signLootBuyPhoto: mocks.sign }));

describe('buy photo viewer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetch.mockResolvedValue([{ id: 'photo', image_path: 'buy/photo/image.jpg', thumbnail_path: 'buy/photo/thumbnail.jpg' }]);
    mocks.sign.mockImplementation(async (path: string) => `https://example.invalid/${path}`);
  });
  it('loads a thumbnail first and requests the inspection image only when opened', async () => {
    const user = userEvent.setup();
    render(<LootBuyPhotos transactionId="buy" />);
    const preview = await screen.findByRole('button', { name: 'Inspect buy photo 1' });
    expect(mocks.sign).toHaveBeenCalledExactlyOnceWith('buy/photo/thumbnail.jpg','buy-transaction-images');
    await user.click(preview);
    await waitFor(() => expect(screen.getByAltText('Buy photo inspection')).toHaveAttribute('src', 'https://example.invalid/buy/photo/image.jpg'));
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('150%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close photo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('reports private photo errors instead of exposing a public URL', async () => {
    mocks.fetch.mockRejectedValue(new Error('Access denied'));
    render(<LootBuyPhotos transactionId="buy" />);
    expect(await screen.findByText('Unable to load buy photos.')).toBeInTheDocument();
    expect(mocks.sign).not.toHaveBeenCalled();
  });
  it('closes the inspector and drops old photos when a different buy is shown', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<LootBuyPhotos transactionId="buy" />);
    await user.click(await screen.findByRole('button', { name: 'Inspect buy photo 1' }));
    await screen.findByAltText('Buy photo inspection');
    mocks.fetch.mockReturnValue(new Promise(() => {}));
    rerender(<LootBuyPhotos transactionId="another-buy" />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByAltText('Buy photo 1')).not.toBeInTheDocument();
  });
  it('shows an edge-to-edge banner and keeps additional photos inspectable', async () => {
    const user = userEvent.setup();
    render(<LootBuyPhotos transactionId="buy" compact banner legacyPhotos={['https://example.invalid/legacy.jpg']} />);
    const preview = await screen.findByRole('button', { name: 'Inspect buy photo 1' });
    expect(getComputedStyle(preview).width).toBe('100%');
    expect(screen.getByText('+1')).toBeInTheDocument();
    await user.click(preview);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByAltText('Buy photo inspection')).toHaveAttribute('src', 'https://example.invalid/legacy.jpg'));
  });
});
