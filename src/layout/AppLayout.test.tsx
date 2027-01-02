import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppLayout from './AppLayout';

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), pathname: '/', signedIn: false, employee: false, role: 'card_supervisor' }));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: mocks.pathname }),
  Outlet: () => <div>Protected page content</div>,
}));
vi.mock('../components/UnifiedLoginPanel', () => ({ default: () => <div>Unified sign-in</div> }));
vi.mock('../hooks/useEmployeeAuth', () => ({ useEmployeeAuth: () => ({
  authSession: mocks.signedIn ? { user: { id: 'user', email: 'user@example.test' } } : null,
  profile: mocks.employee ? { is_active: true, role: mocks.role, display_name: 'Employee' } : null,
  loading: false, authLoading: false, logout: vi.fn(),
}) }));

describe('route-preserving access screens', () => {
  beforeEach(() => {
    mocks.role = 'card_supervisor';
    vi.clearAllMocks(); mocks.pathname = '/'; mocks.signedIn = false; mocks.employee = false;
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 0));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());
  it('opens Buy Log directly below Buy Intake', async () => {
    mocks.signedIn = true; mocks.employee = true;
    const { container } = render(<AppLayout />);
    const items = Array.from(container.querySelectorAll('[data-nav-group="Card Supervisor Tools"] button'));
    expect(items.some(item => item.textContent === 'On the Spot')).toBe(false);
    const index = items.findIndex(item => item.textContent === 'Buy Intake');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(items[index + 1]).toHaveTextContent(/^Buy Log$/);
    await userEvent.setup().click(items[index + 1]);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/BuyLog' });
  });
  it('lets a lead open the Safe Log from Lead Tools while retaining the supervisor shortcut', async () => {
    mocks.signedIn = true; mocks.employee = true; mocks.role = 'lead';
    const { container } = render(<AppLayout />);
    const links = Array.from(container.querySelectorAll('[data-nav-group] button'))
      .filter(button => button.textContent === 'Safe Log');
    expect(links.map(link => link.closest('[data-nav-group]')?.getAttribute('data-nav-group')))
      .toEqual(['Lead Tools', 'Card Supervisor Tools']);
    await userEvent.setup().click(links[0]);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/SafeCashLog' });
  });
  it('opens the account from the app bar and keeps logout in account options', async () => {
    mocks.signedIn = true; mocks.employee = true;
    const user = userEvent.setup();
    render(<AppLayout />);
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open account' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/account' });
    await user.click(screen.getByRole('button', { name: 'Account options' }));
    expect(screen.getByRole('button', { name: 'Account options' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });
  it('shows sign-in at the base route without redirecting to the portal', () => {
    render(<AppLayout />);
    expect(screen.getByText('Unified sign-in')).toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it('keeps the employee route and shows sign-in when the session ends', () => {
    mocks.pathname = '/loot-tracker/BuyLog'; mocks.signedIn = true; mocks.employee = true;
    const { rerender } = render(<AppLayout />);
    expect(screen.getByText('Protected page content')).toBeInTheDocument();
    mocks.signedIn = false; mocks.employee = false; rerender(<AppLayout />);
    expect(screen.getByText('Unified sign-in')).toBeInTheDocument();
    expect(screen.queryByText('Protected page content')).not.toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it('blocks non-employees without navigating until they choose the portal', async () => {
    mocks.signedIn = true;
    const user = userEvent.setup(); render(<AppLayout />);
    expect(screen.getByText('Employee access required')).toBeInTheDocument();
    expect(screen.queryByText('Protected page content')).not.toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Open customer portal' }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/customer' });
  });
  it('still allows an intentional visit to the customer portal', () => {
    mocks.pathname = '/loot-tracker/customer'; render(<AppLayout />);
    expect(screen.getByText('Protected page content')).toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it('aligns section headings and preserves scroll when navigating within the same section', () => {
    mocks.signedIn = true; mocks.employee = true; mocks.pathname = '/loot-tracker/BuyLog/InProgress';
    let frame: FrameRequestCallback = () => {};
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => { frame = callback; return 1; }));
    const { container, rerender } = render(<AppLayout />);
    const navigation = container.querySelector<HTMLElement>('nav[aria-label="Main navigation"]')!;
    Object.defineProperty(navigation, 'clientHeight', { value: 200 });
    navigation.getBoundingClientRect = () => ({ top: 100 } as DOMRect);
    navigation.scrollTo = vi.fn((options?: ScrollToOptions | number, y?: number) => { navigation.scrollTop = typeof options === 'number' ? y ?? 0 : Number(options?.top ?? 0); });
    const supervisorHeading = navigation.querySelector<HTMLElement>('[data-nav-group="Card Supervisor Tools"] [data-nav-heading]')!;
    supervisorHeading.getBoundingClientRect = () => ({ top: 320 } as DOMRect);
    act(() => frame(0));
    expect(navigation.scrollTo).toHaveBeenCalledWith({ top: 220, behavior: 'instant' });
    navigation.scrollTop = 180;
    mocks.pathname = '/loot-tracker/Customers'; rerender(<AppLayout />);
    act(() => frame(0));
    expect(navigation.scrollTo).toHaveBeenCalledTimes(1);
    expect(navigation.scrollTop).toBe(180);
    const employeeHeading = navigation.querySelector<HTMLElement>('[data-nav-group="Employee Tools"] [data-nav-heading]')!;
    employeeHeading.getBoundingClientRect = () => ({ top: 140 } as DOMRect);
    mocks.pathname = '/reservations'; rerender(<AppLayout />);
    act(() => frame(0));
    expect(navigation.scrollTo).toHaveBeenLastCalledWith({ top: 220, behavior: 'instant' });
    expect(navigation.scrollTo).toHaveBeenCalledTimes(2);
  });
});
