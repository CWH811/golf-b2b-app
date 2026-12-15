// Step 5: shared header/footer for the public pages (landing,
// terms, privacy) so a signed-out visitor always sees what
// GCore is and how to reach a human. Dark-concrete theme, same
// palette as the signed-in app.

import Link from 'next/link';
import { OPERATOR_LOCATION, OPERATOR_NAME, SUPPORT_EMAIL } from '@/lib/site';

export function PublicHeader() {
  return (
    <header className="relative z-10 flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-5">
      <Link href="/" className="flex items-baseline gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]">
        <span className="text-lg font-black uppercase tracking-[0.28em] text-white">
          G<span className="text-[#39FF14]">Core</span>
        </span>
      </Link>
      <nav className="flex items-center gap-2 text-sm font-semibold">
        <Link
          href="/login"
          className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-slate-200 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]"
        >
          Sign in
        </Link>
        <Link
          href="/login?mode=signup"
          className="rounded-full bg-[#39FF14] px-4 py-2 font-bold text-[#101210] shadow-[0_0_18px_rgba(57,255,20,0.25)] transition hover:bg-[#2fda0d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]"
        >
          Request access
        </Link>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="relative z-10 w-full max-w-5xl px-5 pb-10 pt-4 text-sm text-slate-400">
      <div className="flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {year} {OPERATOR_NAME}, {OPERATOR_LOCATION}. An ordering
          portal for golf course operations teams.
        </p>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold">
          <Link href="/terms" className="rounded transition hover:text-[#39FF14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]">
            Terms
          </Link>
          <Link href="/privacy" className="rounded transition hover:text-[#39FF14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]">
            Privacy
          </Link>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="rounded transition hover:text-[#39FF14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]"
          >
            {SUPPORT_EMAIL}
          </a>
        </nav>
      </div>
    </footer>
  );
}
