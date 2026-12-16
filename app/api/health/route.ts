import { NextResponse } from 'next/server';
import { buildHealthPayload } from '@/lib/health';

// Public liveness probe for uptime checks: no auth (exact-path
// exception in lib/public-routes), no secrets, no database
// probe, never cached.
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(buildHealthPayload(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
