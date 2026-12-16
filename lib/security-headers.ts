// Security response headers, applied to every route via
// next.config.ts headers(). Pure data so tests can pin the
// policy without booting Next.
//
// CSP ships as Content-Security-Policy-Report-Only first: the app
// uses inline scripts (Next bootstrap + service-worker
// registration in app/layout.tsx), Supabase (https + wss),
// Vercel Analytics, blob: camera previews, and https product
// images. Report-only cannot break any of that; violations show
// in the browser console. Tightening path before enforcing:
// nonce-based script-src via the proxy, then drop
// 'unsafe-inline' and switch the header name. Do not enforce
// blind — a strict CSP that blocks Supabase or the scanner
// would take ordering down.

export interface SecurityHeader {
  key: string;
  value: string;
}

export const CONTENT_SECURITY_POLICY_REPORT_ONLY = [
  "default-src 'self'",
  // Next inline bootstrap + SW registration; Vercel Analytics.
  "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
  // Tailwind/inline style attributes.
  "style-src 'self' 'unsafe-inline'",
  // Product images (https), logo/data URIs, camera previews (blob:).
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Supabase REST/auth/realtime + Vercel Analytics beacons.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://va.vercel-scripts.com https://vitals.vercel-insights.com",
  // Camera capture preview.
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS: SecurityHeader[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    // camera=(self) is required by the part scanner
    // (getUserMedia in app/admin/ProductScanner.tsx and the
    // customer scanner). Everything else unused is off.
    value:
      'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=()',
  },
  {
    key: 'Strict-Transport-Security',
    // Safe on Vercel (HTTPS-only). No preload: that is a
    // one-way door and needs a deliberate decision.
    value: 'max-age=63072000; includeSubDomains',
  },
  {
    key: 'Content-Security-Policy-Report-Only',
    value: CONTENT_SECURITY_POLICY_REPORT_ONLY,
  },
];
