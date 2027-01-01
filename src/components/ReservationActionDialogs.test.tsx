import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReservationActionDialog } from './ReservationActionDialogs';
const mocks = vi.hoisted(() => ({ cancel: vi.fn(), remove: vi.fn() }));
vi.mock('../services/supabase/reservations', () => ({ cancelOwnReservation: mocks.cancel, deleteArchivedRelease: mocks.remove }));
describe('reservation confirmation dialogs', () => {
  beforeEach(() => vi.resetAllMocks());
  it('requires the exact word DELETE before permanently deleting an archived release', async () => {
    const saved = vi.fn(), user = userEvent.setup();
    render(<ReservationActionDialog action="delete" id="release" title="Archived set" onClose={vi.fn()} onSaved={saved} />);
    const submit = screen.getByRole('button', { name: 'Delete permanently' });
    expect(submit).toBeDisabled();
    const input = screen.getByLabelText('Type DELETE to confirm');
    await user.type(input, 'delete'); expect(submit).toBeDisabled();
    await user.clear(input); await user.type(input, 'DELETE');
    await user.click(submit);
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(mocks.remove).toHaveBeenCalledWith('release', 'DELETE');
  });
  it('keeps a request without calling the cancellation API', async () => {
    const close = vi.fn();
    render(<ReservationActionDialog action="cancel" id="request" title="Set" onClose={close} onSaved={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Keep request' }));
    expect(close).toHaveBeenCalledOnce(); expect(mocks.cancel).not.toHaveBeenCalled();
  });
  it('cancels an employee request only after confirmation', async () => {
    const saved = vi.fn();
    render(<ReservationActionDialog action="cancel" id="request" title="Set" onClose={vi.fn()} onSaved={saved} />);
    expect(mocks.cancel).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel request' }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(mocks.cancel).toHaveBeenCalledWith('request');
  });
  it('keeps errors in the modal and preserves the typed confirmation for retry', async () => {
    mocks.remove.mockRejectedValue(new Error('Archive the release first.'));
    const saved = vi.fn(), user = userEvent.setup();
    render(<ReservationActionDialog action="delete" id="release" title="Set" onClose={vi.fn()} onSaved={saved} />);
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Archive the release first.');
    expect(saved).not.toHaveBeenCalled(); expect(screen.getByLabelText('Type DELETE to confirm')).toHaveValue('DELETE');
  });
  it('locks submission and dismissal while saving', async () => {
    let finish!: () => void;
    mocks.cancel.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    const close = vi.fn();
    render(<ReservationActionDialog action="cancel" id="request" title="Set" onClose={close} onSaved={vi.fn()} />);
    const user = userEvent.setup(); await user.click(screen.getByRole('button', { name: 'Cancel request' }));
    expect(screen.getByRole('button', { name: 'Keep request' })).toBeDisabled();
    await user.keyboard('{Escape}'); expect(close).not.toHaveBeenCalled();
    finish(); await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel request' })).toBeEnabled());
  });
});
