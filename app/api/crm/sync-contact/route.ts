import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { syncContactToGoHighLevel } from '@/lib/gohighlevel';
import { logger } from '@/lib/logger';

// Step 1 security lockdown: this route previously had NO authentication,
// so anyone who could reach it could sync arbitrary emails/tags into
// GoHighLevel. It now requires an authenticated Supabase user and only
// ever syncs that user's own email. The login page fires it after a
// successful sign-in (see app/login/page.tsx); it is no longer called
// during sign-up, when there is no session yet and the auth proxy would
// redirect the request to /login anyway.

type SyncContactRequestPayload = {
  // Accepted for backwards compatibility but IGNORED: the synced email is
  // always the authenticated user's own email, and the tag/source are
  // always "GCore Login" (see below). Caller-supplied tags/source are
  // never read, so a customer cannot spoof order/signup CRM tags.
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  tags?: string[];
  source?: string;
};

// This route is only ever fired after sign-in, so it only ever writes the
// login tag/source. Order tags are written server-side by the order and
// admin order routes, never through this endpoint.
const LOGIN_TAG = 'GCore Login';
const LOGIN_SOURCE = 'GCore Login';

// Reject oversized bodies outright; a legitimate payload is a few
// short text fields.
const MAX_BODY_BYTES = 16 * 1024;

// ── Best-effort per-user rate limit ──
// Same approach as app/api/scan/route.ts: an in-memory map that only
// bounds abuse within a single serverless instance/process — it is NOT a
// distributed rate limiter. The login page fires this once per sign-in, so
// 10 per 10 minutes is generous for legitimate use.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_REQUESTS = 10;
const rateLimitBuckets = new Map<string, { count: number; windowStart: number }>();
let lastBucketSweep = 0;

// Evict expired buckets so the map cannot grow unboundedly with one entry
// per user who ever signed in. Sweeps at most once a minute unless the
// map gets large, in which case it sweeps immediately.
function evictStaleBuckets(now: number): void {
  if (now - lastBucketSweep < 60 * 1000 && rateLimitBuckets.size <= 1024) {
    return;
  }
  lastBucketSweep = now;
  for (const [key, bucket] of rateLimitBuckets) {
    if (now - bucket.windowStart > RATE_LIMIT_WINDOW_MS) {
      rateLimitBuckets.delete(key);
    }
  }
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  evictStaleBuckets(now);
  const bucket = rateLimitBuckets.get(key);

  if (!bucket || now - bucket.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimitBuckets.set(key, { count: 1, windowStart: now });
    return false;
  }

  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX_REQUESTS;
}

function sanitizeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizePhone(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  // Keep only characters that can legitimately appear in a phone number.
  const cleaned = value.replace(/[^0-9+().\-\s]/g, '').trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : undefined;
}

export async function POST(request: Request) {
  try {
    // Cheap early reject when the client declares an oversized body; the
    // actual byte length is checked again after reading, below.
    const declaredLength = Number(request.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body too large.' }, { status: 413 });
    }

    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll(); },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
            } catch {
              // Safely ignore errors if the browser blocks setting cookies here
            }
          },
        },
      }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    if (!user.email) {
      return NextResponse.json(
        { error: 'Authenticated user has no email address.' },
        { status: 400 }
      );
    }

    if (isRateLimited(user.id)) {
      return NextResponse.json(
        { error: 'Too many CRM sync requests. Please wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    const rawBody = await request.text().catch(() => '');
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body too large.' }, { status: 413 });
    }

    let payload: SyncContactRequestPayload | null = null;
    try {
      payload = rawBody ? (JSON.parse(rawBody) as SyncContactRequestPayload) : null;
    } catch {
      payload = null;
    }

    const result = await syncContactToGoHighLevel({
      // Never trust a payload email: only sync the caller's own address.
      // Tags/source are fixed server-side; caller-supplied values are
      // ignored so order/signup tags cannot be spoofed through here.
      email: user.email,
      firstName: sanitizeText(payload?.firstName, 100),
      lastName: sanitizeText(payload?.lastName, 100),
      phone: sanitizePhone(payload?.phone),
      tags: [LOGIN_TAG],
      source: LOGIN_SOURCE,
    });

    if (!result.synced) {
      // Upstream detail stays in server logs; the client only ever sees a
      // generic success/failure shape.
      logger.error('CRM sync failed', { error: result.reason });
    }

    return NextResponse.json({ synced: result.synced });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to sync contact';
    logger.error('CRM sync failed', { error: message });
    return NextResponse.json(
      { synced: false, error: 'CRM sync failed.' },
      { status: 500 }
    );
  }
}
