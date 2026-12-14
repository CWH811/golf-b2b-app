// Step 5 front door: signed-out visitors at / get the public
// landing page; signed-in users keep the scanner home they already
// know. The proxy allows / through pre-login (lib/public-routes),
// and this server component picks which face to render from the
// session cookie. If Supabase env vars are missing (local build
// without .env), fall back to the landing page rather than crash.

import type { Metadata } from 'next';
import { createSessionSupabaseClient } from '@/lib/supabase-server';
import { SITE_DESCRIPTION, SITE_TITLE } from '@/lib/site';
import { LandingPage } from './LandingPage';
import ScannerHome from './ScannerHome';

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/' },
};

// The signed-in/signed-out split depends on the session cookie, so
// this page is always rendered per-request.
export const dynamic = 'force-dynamic';

async function hasSession(): Promise<boolean> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return false;
  }
  try {
    const supabase = await createSessionSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user !== null;
  } catch {
    return false;
  }
}

export default async function HomePage() {
  return (await hasSession()) ? <ScannerHome /> : <LandingPage />;
}
