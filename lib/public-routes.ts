// Step 5: which paths a signed-out visitor may reach.
//
// The proxy (middleware) redirects every other path to /login.
// Public paths are the landing page, the legal pages, and the auth
// screens themselves (sign-in, password reset, auth callbacks).
// Everything else — catalog, cart, orders, account, admin, and all
// /api routes — stays behind sign-in, and the API routes re-check
// auth themselves as a second layer.
//
// Matching is exact-or-child (`/login` and `/login/...`), never a
// loose prefix, so lookalike paths such as `/loginx` or
// `/terms-and-conditions` do not slip through. `/` is exact-only:
// it is the landing page signed out and the scanner home signed
// in, and no child path inherits its public status.

export const PUBLIC_PATHS = [
  '/',
  '/terms',
  '/privacy',
  '/login',
  '/reset-password',
  '/auth',
] as const;

export function isPublicPath(pathname: string): boolean {
  if (pathname === '/') return true;
  // Exact-only: the public liveness probe. Children do not
  // inherit (there are none, and /api/health/<anything> must
  // not become a public prefix).
  if (pathname === '/api/health') return true;
  return PUBLIC_PATHS.some(
    (path) =>
      path !== '/' &&
      (pathname === path || pathname.startsWith(`${path}/`))
  );
}
