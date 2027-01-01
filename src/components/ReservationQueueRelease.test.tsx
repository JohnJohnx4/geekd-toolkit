import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReservationQueueRelease } from './ReservationQueueRelease';
import type { ReleaseRecord, ReleaseProductRecord, ReservationRecord, ReservationProductRecord } from '../services/supabase/types';

const props = () => ({
  release: { id: 'release', title: 'New Set', release_date: '2027-01-01', is_active: true } as ReleaseRecord,
  products: [{ id: 'box', name: 'Booster Box', release_id: 'release', release_date: '2027-01-02', sort_order: 0 }] as ReleaseProductRecord[],
  reservations: [{ id: 'amy', employee_name: 'Amy', employee_contact: 'amy@example.com', notes: 'Please hold.', created_at: '2026-12-01T10:00:00Z' }] as ReservationRecord[],
  entries: [{ reservation_id: 'amy', product_id: 'box', quantity: 2, status: 'pending', created_at: '2026-12-01T10:00:00Z' }] as ReservationProductRecord[],
  showCanceled: false, formatDate: (value: string | null) => value || 'TBD', formatTime: (value: string) => value,
  getUrgency: () => null, onProductStatus: vi.fn().mockResolvedValue(undefined),
});
describe('mobile product-first queue release', () => {
  it('renders release, product, and employee headings with quantities, without repeating product names per employee', () => {
    render(<ReservationQueueRelease {...props()} />);
    expect(screen.getByRole('heading', { name: 'New Set' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Booster Box' })).toBeInTheDocument();
    expect(screen.getByText('Amy x2')).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveAccessibleName('Amy, Booster Box');
  });
  it('updates one employee product status from an accessible control', async () => {
    const data = props(); render(<ReservationQueueRelease {...data} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Status for Amy - Booster Box' }));
    await user.click(screen.getByRole('option', { name: 'Set aside' }));
    await waitFor(() => expect(data.onProductStatus).toHaveBeenCalledWith('amy', 'box', 'set_aside'));
  });
  it('reveals email and notes but retains exactly one status control when expanded', async () => {
    render(<ReservationQueueRelease {...props()} />);
    await userEvent.setup().click(screen.getByText('Amy x2'));
    expect(screen.getByRole('link', { name: 'amy@example.com' })).toHaveAttribute('href', 'mailto:amy@example.com');
    expect(screen.getByText('Please hold.')).toBeVisible();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.queryByRole('combobox', { name: 'Request status' })).not.toBeInTheDocument();
  });
  it('shows status-save errors at the affected employee row', async () => {
    const data = props(); data.onProductStatus.mockRejectedValue(new Error('Unable to save status.'));
    render(<ReservationQueueRelease {...data} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Status for Amy - Booster Box' }));
    await user.click(screen.getByRole('option', { name: 'Denied' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save status.');
  });
  it('keeps empty releases thin and allows canceled products to be managed from the sole status control', () => {
    const data = props(); data.entries[0].status = 'canceled';
    const { rerender } = render(<ReservationQueueRelease {...data} />);
    expect(screen.getByText(/0 requests/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    rerender(<ReservationQueueRelease {...data} showCanceled />);
    expect(screen.getByRole('combobox', { name: 'Status for Amy - Booster Box' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});
