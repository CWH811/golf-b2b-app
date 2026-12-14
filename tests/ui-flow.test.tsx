/**
 * @vitest-environment jsdom
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ScannerPage from '@/app/ScannerHome';
import LoginPage from '@/app/login/page';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: pushMock }),
  usePathname: () => '/',
}));

// Signed-in approved customer by default (Step 4 account lookup:
// auth.getUser + is_admin RPC + own profile read).
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      getSession: vi.fn(async () => ({ data: { session: null } })),
      getUser: vi.fn(async () => ({
        data: { user: { id: 'user-1', email: 'customer@example.com' } },
        error: null,
      })),
    },
    rpc: vi.fn(async () => ({ data: false, error: null })),
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: {
              user_id: 'user-1',
              email: 'customer@example.com',
              full_name: 'Test Customer',
              phone: '5555555555',
              company_name: 'Pine Valley',
              organization_id: null,
              approval_status: 'approved',
              created_at: '2026-12-13T00:00:00Z',
              updated_at: '2026-12-13T00:00:00Z',
            },
            error: null,
          })),
        })),
      })),
    })),
  },
}));

describe('UI flow', () => {
  beforeEach(() => {
    pushMock.mockClear();
  });

  it('does not show an admin login option on the login screen (Step 4)', () => {
    render(<LoginPage />);

    expect(
      screen.queryByRole('button', { name: /admin login/i })
    ).toBeNull();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeTruthy();
    expect(screen.getByText(/forgot your password/i)).toBeTruthy();
  });

  it('sign-up captures name, course/company, and phone (Step 4)', () => {
    render(<LoginPage />);

    fireEvent.click(screen.getByText(/need an account\? sign up/i));

    expect(screen.getByLabelText(/your name/i)).toBeTruthy();
    expect(screen.getByLabelText(/course \/ company/i)).toBeTruthy();
    expect(screen.getByLabelText(/phone/i)).toBeTruthy();
    expect(screen.getByLabelText(/email/i)).toBeTruthy();
    expect(screen.getByLabelText(/password/i)).toBeTruthy();
  });

  it('navigates to the cart page when the cart button is pressed', () => {
    render(<ScannerPage />);

    fireEvent.click(screen.getByRole('button', { name: /cart/i }));

    expect(pushMock).toHaveBeenCalledWith('/cart');
  });
});
