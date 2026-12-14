import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

// Session-scoped Supabase client for API routes (anon key + the
// caller's cookies, so RLS and auth.uid() apply as that user).
// Extracted in Step 3 for the order routes; older routes still build
// their own inline.
export async function createSessionSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safely ignore errors if the browser blocks setting cookies here
          }
        },
      },
    }
  );
}
