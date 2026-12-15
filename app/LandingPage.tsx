// Public landing page for signed-out visitors at /.
//
// Copy rules (pilot stage, honest by design): catalog size and
// distributor names are real (3,093 visible products, Standard Golf
// and Par Aide); prices shown in the app are distributor list
// prices labeled as estimates, with the final price confirmed
// before fulfillment. No customer names, testimonials, or order
// counts, and no promises about email or response times — we
// confirm availability and fulfillment with each course directly.
// Product-proof cards below use real catalog products, categories,
// and list prices (Step 2 catalog load data), labeled as estimates.

import Image from 'next/image';
import Link from 'next/link';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Mail,
  Search,
} from 'lucide-react';
import { concreteStyle } from '@/lib/concrete';
import { OPERATOR_NAME, SUPPORT_EMAIL } from '@/lib/site';
import {
  ESTIMATED_TOTAL_LABEL,
  FINAL_PRICE_NOTE,
  formatEstimatedPrice,
  formatMoney,
} from '@/lib/pricing';
import { PublicFooter, PublicHeader } from './PublicChrome';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]';

const STATS = [
  '3,093 products',
  '17 categories',
  'Standard Golf & Par Aide',
  'Photo part ID',
] as const;

// Real products from the catalog load (name, clean category,
// distributor list price shown as an estimate).
const CATALOG_PROOF = [
  { name: 'Plain Flag', category: 'Flags & Flagsticks', price: 119 },
  {
    name: 'Medalist TM Ball Washer (Single Ball) - Red',
    category: 'Ball & Club Washers',
    price: 325,
  },
  {
    name: 'Crown Aluminum Tilted Block Marker Tee Marker - Red',
    category: 'Tee Markers',
    price: 16.5,
  },
  // SKU 11660 in the catalog load: exact name, $141 list price.
  { name: 'The Chief Bunker Rake', category: 'Bunker Rakes', price: 141 },
] as const;

const SCANNER_PROOF = {
  name: 'Royaline TM Flagstick - White',
  category: 'Flags & Flagsticks',
  supplier: 'Standard Golf',
  price: 23,
} as const;

const ORDER_PROOF_LINES = [
  { name: 'Royaline TM Flagstick - White', quantity: 18, price: 23 },
  { name: 'St2000 Smart-Fit TM Cups - Hybrid ST2000 Cup', quantity: 18, price: 24 },
] as const;

const ORDER_PROOF_TOTAL = ORDER_PROOF_LINES.reduce(
  (sum, line) => sum + line.quantity * line.price,
  0
);

// The 17 clean catalog categories (exact names as stored).
const CATEGORIES = [
  'Flags & Flagsticks',
  'Signs & Yardage Markers',
  'Range & Practice',
  'Tee Markers',
  'Maintenance & Turf Tools',
  'Benches, Consoles & Fixtures',
  'Ball & Club Washers',
  'Hole Cutters & Greens Tools',
  'Trash & Recycling',
  'Rope, Stakes & Course Markers',
  'Divot Mix & Sand',
  'Parts & Accessories',
  'Bunker Rakes',
  'Water Stations & Coolers',
  'Putting Cups',
  'New Products',
  'Safety Equipment',
] as const;

const STEPS = [
  {
    title: 'Request an account',
    body: 'Tell us your name, your course or company, and a phone number. It takes a minute, and there is nothing to install — GCore runs in your phone browser and can be added to your home screen.',
  },
  {
    title: 'We approve your course',
    body: "We approve accounts one course at a time. While you wait, you can browse the full catalog; scanning and ordering unlock once you're approved.",
  },
  {
    title: 'Browse, scan, and order',
    body: 'Find supplies in the catalog or snap a photo of a part and let GCore identify it. Send your order and we confirm availability and fulfillment with you directly, and update your order status as it moves.',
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
    body: 'Every order gets an order number and a status you can check in the app. Add a PO number, delivery address, or notes at checkout if your course needs them.',
  },
] as const;

const FAQS = [
  {
    question: 'Who can get an account?',
    answer:
      'GCore accounts are for golf courses and companies, not the general public. Accounts are approved one course at a time, and we are onboarding a small group of pilot courses now. The pilot is free for pilot courses.',
  },
  {
    question: 'Why are prices shown as estimates?',
    answer: `Prices shown are distributor list prices and are estimates. ${FINAL_PRICE_NOTE} Nothing ships at a price you have not seen — if the final price differs from the estimate, we confirm it with you before the order is fulfilled.`,
  },
  {
    question: 'What if the photo identification is uncertain?',
    answer:
      'GCore flags uncertain matches instead of guessing. When that happens, verify the part in the catalog before you order — check the product name, category, and details against the part in your hand.',
  },
  {
    question: 'Do I need to install an app?',
    answer:
      'No. GCore runs in your phone browser and can be added to your home screen like an app, but there is nothing to download or install.',
  },
  {
    question: 'How does payment work?',
    answer:
      'There is no online payment in GCore today. Courses are invoiced when an order ships, and you can reference a PO number on your order at checkout if your course uses them.',
  },
] as const;

function PhoneFrame({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <figure className="mx-auto w-full max-w-[320px]">
      <div className="rounded-[2rem] border border-white/15 bg-[#000000]/70 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-white/20"
        />
        {children}
      </div>
      <figcaption className="mt-3 text-center text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
        {label}
      </figcaption>
    </figure>
  );
}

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
          className="relative aspect-[1200/655] w-full max-w-[400px] overflow-hidden rounded-3xl shadow-[0_30px_80px_rgba(0,0,0,0.6)] sm:max-w-[480px]"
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
            sizes="(max-width: 640px) 400px, 480px"
            className="object-cover"
            loading="eager"
          />
        </div>

        <p className="mt-2 rounded-full border border-[#39FF14]/30 bg-[#39FF14]/10 px-4 py-1 text-[0.65rem] font-bold uppercase tracking-[0.22em] text-[#dfffe2]">
          Now onboarding pilot courses
        </p>

        <h1 className="mt-5 max-w-3xl text-3xl font-black uppercase leading-tight tracking-wide text-white sm:text-4xl">
          Every flagstick, cup, and fitting your course needs — ordered
          from your phone
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300">
          {
            "GCore puts 3,093 Standard Golf and Par Aide products in one catalog built for course operations teams. Browse it, or photograph a worn part and let GCore identify it. Prices shown are distributor list prices; your final price is confirmed before anything ships. Accounts are approved per course — we're onboarding a small group of pilot courses now."
          }
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login?mode=signup"
            className={`rounded-full bg-[#39FF14] px-7 py-3 text-sm font-black uppercase tracking-widest text-[#101210] shadow-[0_0_24px_rgba(57,255,20,0.3)] transition hover:bg-[#2fda0d] ${FOCUS_RING}`}
          >
            Request access
          </Link>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Free for pilot courses · No app to install · Approval per course
        </p>

        <ul className="mt-8 grid w-full max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
          {STATS.map((stat) => (
            <li
              key={stat}
              className="rounded-2xl border border-white/10 bg-[#000000]/60 px-3 py-3 text-sm font-bold text-white shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              {stat}
            </li>
          ))}
        </ul>
      </section>

      <section className="relative z-10 w-full max-w-5xl px-5 py-10">
        <h2 className="text-center text-sm font-black uppercase tracking-[0.28em] text-[#39FF14]">
          Inside GCore
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed text-slate-300">
          Real products from the catalog, with distributor list prices
          shown as estimates.
        </p>

        <div className="mt-8 grid gap-8 md:grid-cols-3">
          <PhoneFrame label="Browse the catalog">
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-400">
              <Search className="h-3.5 w-3.5 text-[#39FF14]" aria-hidden="true" />
              Search 3,093 products
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {CATALOG_PROOF.map((product) => (
                <div
                  key={product.name}
                  className="rounded-xl border border-white/10 bg-white/5 p-3"
                >
                  <p className="text-xs font-bold leading-snug text-white">
                    {product.name}
                  </p>
                  <p className="mt-1 text-[0.65rem] uppercase tracking-wide text-slate-400">
                    {product.category}
                  </p>
                  <p className="mt-2 text-sm font-black text-[#39FF14]">
                    {formatEstimatedPrice(product.price)}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[0.65rem] leading-relaxed text-slate-400">
              {FINAL_PRICE_NOTE}
            </p>
          </PhoneFrame>

          <PhoneFrame label="Photograph a part">
            <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl border border-dashed border-[#39FF14]/40 bg-[#39FF14]/5 text-center">
              <Camera className="h-8 w-8 text-[#39FF14]" aria-hidden="true" />
              <p className="mt-2 px-4 text-xs text-slate-300">
                Snap a worn flagstick, cup, or fitting
              </p>
            </div>
            <p className="mt-4 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-[#39FF14]">
              Example catalog match
            </p>
            <p className="mt-1 text-sm font-bold leading-snug text-white">
              {SCANNER_PROOF.name}
            </p>
            <p className="mt-1 text-[0.65rem] uppercase tracking-wide text-slate-400">
              {SCANNER_PROOF.category} · {SCANNER_PROOF.supplier}
            </p>
            <p className="mt-2 text-base font-black text-[#39FF14]">
              {formatEstimatedPrice(SCANNER_PROOF.price)}
            </p>
            <p className="mt-3 text-[0.65rem] leading-relaxed text-slate-400">
              Uncertain match? GCore says so — verify in the catalog
              before you order.
            </p>
          </PhoneFrame>

          <PhoneFrame label="Example order confirmation">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-6 w-6 text-[#39FF14]"
                aria-hidden="true"
              />
              <p className="text-sm font-black uppercase tracking-wide text-white">
                Order received
              </p>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Order <span className="font-bold text-white">GC-1001</span>
            </p>
            <ul className="mt-4 space-y-3">
              {ORDER_PROOF_LINES.map((line) => (
                <li key={line.name} className="text-xs leading-snug">
                  <span className="font-bold text-white">
                    {line.quantity} × {line.name}
                  </span>
                  <span className="mt-0.5 block text-slate-400">
                    {formatEstimatedPrice(line.price)} each ·{' '}
                    {formatEstimatedPrice(line.quantity * line.price)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-white/10 pt-3 text-sm font-black text-white">
              {ESTIMATED_TOTAL_LABEL}: {formatMoney(ORDER_PROOF_TOTAL)}
            </p>
            <p className="mt-2 text-[0.65rem] leading-relaxed text-slate-400">
              {FINAL_PRICE_NOTE} We confirm availability and fulfillment
              with you directly.
            </p>
          </PhoneFrame>
        </div>

        <ul
          aria-label="Catalog categories"
          className="mt-10 flex flex-wrap justify-center gap-2"
        >
          {CATEGORIES.map((category) => (
            <li
              key={category}
              className="rounded-full border border-white/10 bg-[#000000]/60 px-3 py-1.5 text-xs font-semibold text-slate-200 backdrop-blur-xl"
            >
              {category}
            </li>
          ))}
        </ul>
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
      </section>

      <section className="relative z-10 w-full max-w-3xl px-5 pb-10">
        <h2 className="text-center text-sm font-black uppercase tracking-[0.28em] text-[#39FF14]">
          Questions
        </h2>
        <div className="mt-6 space-y-3">
          {FAQS.map((faq) => (
            <details
              key={faq.question}
              className="rounded-2xl border border-white/10 bg-[#000000]/60 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              <summary
                className={`cursor-pointer font-bold text-white ${FOCUS_RING} rounded`}
              >
                {faq.question}
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#000000]/60 p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl">
          <Mail className="h-6 w-6 text-[#39FF14]" strokeWidth={2.25} />
          <p className="max-w-xl text-sm leading-relaxed text-slate-300">
            Questions before you request access, or need a part that is
            not in the catalog yet? Email {OPERATOR_NAME} at{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className={`rounded font-semibold text-[#39FF14] hover:underline ${FOCUS_RING}`}
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
          <Link
            href="/login?mode=signup"
            className={`mt-2 rounded-full bg-[#39FF14] px-7 py-3 text-sm font-black uppercase tracking-widest text-[#101210] shadow-[0_0_24px_rgba(57,255,20,0.3)] transition hover:bg-[#2fda0d] ${FOCUS_RING}`}
          >
            Request access
          </Link>
          <p className="text-xs text-slate-400">
            Free for pilot courses · No app to install · Approval per
            course
          </p>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
