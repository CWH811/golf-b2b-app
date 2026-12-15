import type { Metadata } from 'next';
import { OPERATOR_LOCATION, OPERATOR_NAME, SUPPORT_EMAIL } from '@/lib/site';
import { FINAL_PRICE_NOTE } from '@/lib/pricing';
import { LegalPage, LegalSection } from '../LegalPage';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description:
    'Plain-language pilot terms for GCore, the golf course supply ordering portal.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      updated="December 13, 2026"
      intro={`GCore is a golf course supply ordering portal based in ${OPERATOR_LOCATION}. It is currently in a pilot phase with a small number of courses, so these are plain-language pilot terms rather than a long legal document. They describe how GCore works today; as the pilot grows, we will update them and note the change here.`}
    >
      <LegalSection title="Who can use GCore">
        <p>
          GCore accounts are for golf courses and companies, not the general
          public. When you request an account, you give us your name, your
          course or company, your phone number, and your email address, and
          we approve accounts individually. Please give accurate
          information, keep your password to yourself, and let us know if
          someone else starts using your account. We can decline, suspend,
          or close an account — for example if it was created with false
          information or is being misused.
        </p>
      </LegalSection>

      <LegalSection title="How orders work">
        <p>
          Placing an order in GCore sends us an order request with the items
          and quantities you picked, plus any PO number, delivery address,
          or notes you add. There is no online payment in GCore today:
          courses are invoiced when an order ships, and you can reference a
          PO number on your order at checkout if your course uses them.
          After you order, we confirm availability, final pricing, and
          delivery with you directly, and your order status in the app
          reflects where things stand. An order is only final once we have
          confirmed it with you — if something is out of stock, we will
          tell you before anything ships rather than substitute or charge
          you silently.
        </p>
        <p>
          Prices shown in GCore — in the catalog, scanner, cart, order
          confirmations, and order history — are distributor list prices
          shown as estimates, not final prices. Line totals and order
          totals are estimated totals based on those list prices.{' '}
          {FINAL_PRICE_NOTE} The final price for an order may differ from
          the estimate, and we will confirm it with you before the order
          is fulfilled.
        </p>
        <p>
          The photo scanner suggests catalog matches; it can be wrong, and
          GCore flags uncertain matches for you to verify. Please check the
          product before ordering — and if you are not sure, ask us.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>
          Use GCore for your course&apos;s legitimate ordering. Do not try
          to access other customers&apos; accounts or data, probe or disrupt
          the service, scrape the catalog, or use the scanner for anything
          other than identifying parts. We may limit or close accounts that
          do.
        </p>
      </LegalSection>

      <LegalSection title="Pilot service, as-is">
        <p>
          GCore is pilot software. Features may change, the catalog is
          still being stocked, and the service may occasionally be
          unavailable. We work to keep it accurate and running, but during
          the pilot GCore is provided as-is, without warranties, and to the
          extent the law allows, {OPERATOR_NAME} is not liable for losses
          from outages, catalog errors, or scanner misidentifications. None
          of this limits anything we confirm with you directly on a
          specific order.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          We may update these terms as GCore leaves the pilot phase; the
          date at the top will change when we do, and continuing to use
          GCore after an update means you accept the updated terms.
          Questions about these terms or your account:{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="rounded font-semibold text-[#39FF14] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]"
          >
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
