// Step 5: public landing page for signed-out visitors at /.
//
// Copy rules (pilot stage, honest by design): no catalog-size or
// price claims — prices shown in the app are distributor list
// prices labeled as estimates, with the final price confirmed by
// Southern Links before fulfillment — no customer names or
// testimonials, and no promises about response times. It says what
// GCore is, who it is for, and exactly how a course gets access:
// request an account, Arrowhead approves it, then order.

import Image from 'next/image';
import Link from 'next/link';
import { BookOpen, Camera, ClipboardCheck, Mail } from 'lucide-react';
import { concreteStyle } from '@/lib/concrete';
import { OPERATOR_LOCATION, OPERATOR_NAME, SUPPORT_EMAIL } from '@/lib/site';
import { FINAL_PRICE_NOTE } from '@/lib/pricing';
import { PublicFooter, PublicHeader } from './PublicChrome';

const STEPS = [
  {
    title: 'Request an account',
    body: 'Tell us your name, your course or company, and a phone number. It takes a minute, and there is nothing to install — GCore runs in your phone browser and can be added to your home screen.',
  },
  {
    title: 'We approve your course',
    body: `Accounts are approved one course at a time by ${OPERATOR_NAME} in ${OPERATOR_LOCATION}. While you wait, you can browse the catalog; scanning and ordering unlock once your account is approved.`,
  },
  {
    title: 'Browse, scan, and order',
    body: 'Find supplies in the catalog or snap a photo of a part and let GCore identify it. Send your order and you will get a confirmation email; we confirm availability and fulfillment with you directly and update your order status as it moves.',
  },
] as const;

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Catalog ordering',
    body: `Course supplies sourced through our distributor relationships, including Standard Golf and Par Aide. Catalog prices are distributor list prices shown as estimates. ${FINAL_PRICE_NOTE} Availability is also confirmed on every order — if you need something you do not see, ask us.`,
  },
  {
    icon: Camera,
    title: 'Photo part identification',
    body: 'Photograph a worn flagstick, cup, or fitting and GCore matches it against the catalog. If a match is uncertain, GCore says so and sends you to the catalog to verify before you order — no guessing on your order.',
  },
  {
    icon: ClipboardCheck,
    title: 'Orders you can track',
    body: 'Every order gets an order number, an email confirmation, and a status you can check in the app. Add a PO number, delivery address, or notes at checkout if your course needs them.',
  },
] as const;

export function LandingPage() {
  return (
    <main
      className="relative flex min-h-[100dvh] flex-col items-center overflow-hidden font-sans"
      style={concreteStyle}
    >
      {/* Ambient glow, matching the login screen */}
      <div className="pointer-events-none absolute left-1/2 top-1/4 h-96 w-96 -translate-x-1/2 rounded-full bg-[#39FF14]/5 blur-3xl" />

      <PublicHeader />

      <section className="relative z-10 flex w-full max-w-5xl flex-col items-center px-5 pb-4 pt-2 text-center">
        <div
          className="relative aspect-[16/9] w-full max-w-[680px] overflow-hidden rounded-3xl shadow-[0_30px_80px_rgba(0,0,0,0.6)]"
          style={{
            maskImage:
              'radial-gradient(ellipse at center, black 40%, transparent 70%)',
            WebkitMaskImage:
              'radial-gradient(ellipse at center, black 40%, transparent 70%)',
          }}
        >
          <Image
            src="/logo.jpg"
            alt="GCore — Golf Course Operations Resource Engine"
            fill
            sizes="680px"
            className="object-cover"
            loading="eager"
          />
        </div>

        <p className="mt-2 rounded-full border border-[#39FF14]/30 bg-[#39FF14]/10 px-4 py-1 text-[0.65rem] font-bold uppercase tracking-[0.22em] text-[#dfffe2]">
          Now onboarding pilot courses
        </p>

        <h1 className="mt-5 max-w-3xl text-3xl font-black uppercase leading-tight tracking-wide text-white sm:text-4xl">
          Golf course supply ordering, from your phone
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300">
          GCore is a private ordering portal for golf course operations
          teams — superintendents, pro shop staff, and anyone who keeps a
          course stocked — built and run by {OPERATOR_NAME} in{' '}
          {OPERATOR_LOCATION}. Browse the catalog, identify a part from a
          photo, and place your order without the phone tag.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login?mode=signup"
            className="rounded-full bg-[#39FF14] px-7 py-3 text-sm font-black uppercase tracking-widest text-[#101210] shadow-[0_0_24px_rgba(57,255,20,0.3)] transition hover:bg-[#2fda0d]"
          >
            Request access
          </Link>
          <Link
            href="/login"
            className="rounded-full border border-white/20 bg-white/5 px-7 py-3 text-sm font-bold uppercase tracking-widest text-slate-100 transition hover:bg-white/10"
          >
            Sign in
          </Link>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          GCore is for golf courses and companies, not the general public.
          Every account is approved before ordering unlocks.
        </p>
      </section>

      <section className="relative z-10 w-full max-w-5xl px-5 py-10">
        <h2 className="text-center text-sm font-black uppercase tracking-[0.28em] text-[#39FF14]">
          How a course gets access
        </h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="rounded-2xl border border-white/10 bg-[#000000]/60 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#39FF14] text-sm font-black text-[#101210]">
                {index + 1}
              </span>
              <h3 className="mt-4 font-bold uppercase tracking-wide text-white">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="relative z-10 w-full max-w-5xl px-5 pb-10">
        <h2 className="text-center text-sm font-black uppercase tracking-[0.28em] text-[#39FF14]">
          What GCore does
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="rounded-2xl border border-white/10 bg-[#000000]/60 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              <Icon className="h-6 w-6 text-[#39FF14]" strokeWidth={2.25} />
              <h3 className="mt-4 font-bold uppercase tracking-wide text-white">
                {title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {body}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#000000]/60 p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl">
          <Mail className="h-6 w-6 text-[#39FF14]" strokeWidth={2.25} />
          <p className="max-w-xl text-sm leading-relaxed text-slate-300">
            Questions before you request access, or need a part that is not
            in the catalog yet? Email us at{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-semibold text-[#39FF14] hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>{' '}
            and a person at {OPERATOR_NAME} will get back to you.
          </p>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
