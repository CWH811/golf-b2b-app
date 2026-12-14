// Step 5: shared shell for the plain-language pilot terms and
// privacy pages. These are honest pilot documents, not law-firm
// boilerplate — they say what GCore actually does today and are
// updated as the pilot grows.

import type { ReactNode } from 'react';
import { concreteStyle } from '@/lib/concrete';
import { PublicFooter, PublicHeader } from './PublicChrome';

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-black uppercase tracking-[0.22em] text-[#39FF14]">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-300">
        {children}
      </div>
    </section>
  );
}

export function LegalPage({
  title,
  updated,
  intro,
  children,
}: {
  title: string;
  updated: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <main
      className="relative flex min-h-[100dvh] flex-col items-center overflow-hidden font-sans"
      style={concreteStyle}
    >
      <div className="pointer-events-none absolute left-1/2 top-1/4 h-96 w-96 -translate-x-1/2 rounded-full bg-[#39FF14]/5 blur-3xl" />
      <PublicHeader />
      <article className="relative z-10 w-full max-w-3xl px-5 pb-12 pt-4">
        <h1 className="text-3xl font-black uppercase tracking-wide text-white">
          {title}
        </h1>
        <p className="mt-2 text-xs font-bold uppercase tracking-[0.2em] text-slate-500">
          Last updated {updated}
        </p>
        <p className="mt-5 text-sm leading-relaxed text-slate-300">{intro}</p>
        {children}
      </article>
      <PublicFooter />
    </main>
  );
}
