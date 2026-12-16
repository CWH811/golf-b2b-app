import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isPublicPath } from '@/lib/public-routes'

export async function proxy(request: NextRequest) {
  // Liveness probe: answer without touching Supabase auth, so
  // /api/health stays up (and cheap) even if auth config breaks.
  if (request.nextUrl.pathname === '/api/health') {
    return NextResponse.next({ request });
  }

  // Create an unmodified response
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh the auth token and get the user
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Protect all routes except the public ones (Step 5 landing,
  // terms, privacy) and the auth screens: login, password reset
  // (the recovery code exchange happens client-side, so there is
  // no session cookie yet), and auth callback routes. The exact
  // list and matching rules live in lib/public-routes.
  if (!user && !isPublicPath(request.nextUrl.pathname)) {
    // If there is no user, redirect them to the login page
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

// Ensure the proxy only runs on relevant routes (ignores static files, images, etc.)
// manifest.webmanifest and sw.js MUST stay excluded: browsers fetch them
// without an auth session, and redirecting them to /login breaks PWA
// installability and service-worker registration for logged-out visitors.
// robots.txt/sitemap.xml are excluded for the same reason (public files),
// and the *.png exclusion covers the PWA icons under /icons/ plus
// /apple-touch-icon.png, which browsers also fetch pre-login.
// Every exclusion is anchored and dot-escaped so lookalike paths such as
// /swXjs or /sw.js-anything do NOT bypass the proxy.
export const config = {
  matcher: [
    '/((?!_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$|manifest\\.webmanifest$|sw\\.js$|robots\\.txt$|sitemap\\.xml$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

export default proxy;
