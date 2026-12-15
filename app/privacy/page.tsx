import type { Metadata } from 'next';
import { OPERATOR_LOCATION, OPERATOR_NAME, SUPPORT_EMAIL } from '@/lib/site';
import { LegalPage, LegalSection } from '../LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'What data GCore collects, why, and who it is shared with. Plain-language pilot privacy policy from GCore.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="December 13, 2026"
      intro={`GCore is based in ${OPERATOR_LOCATION} and is currently in a pilot phase. This page explains, in plain language, what information GCore collects and what we do with it. The short version: we collect what we need to approve your account and fulfill your orders, and we do not sell your data.`}
    >
      <LegalSection title="What we collect">
        <p>
          <strong className="text-white">Account information:</strong> your
          name, course or company, phone number, and email address when you
          request an account, plus your approval status and order history.
        </p>
        <p>
          <strong className="text-white">Order information:</strong> the
          items and quantities you order and anything you add at checkout,
          such as a PO number, delivery address, or notes.
        </p>
        <p>
          <strong className="text-white">Scan photos:</strong> when you use
          the scanner, the photo is sent to our AI image-identification
          provider (Google Gemini) to match it against the catalog. GCore
          does not store your scan photos.
        </p>
        <p>
          <strong className="text-white">Technical basics:</strong> a
          sign-in session cookie keeps you logged in, your cart is kept in
          your browser&apos;s local storage so it survives a refresh, and
          we use basic, aggregate usage analytics to see whether pages
          load and get used. We do not use advertising trackers.
        </p>
      </LegalSection>

      <LegalSection title="How we use it">
        <p>
          To approve and manage accounts, confirm and fulfill orders, use
          your contact details to confirm availability and fulfillment and
          handle account and order matters, and keep the service secure
          and working. That is the whole list — we do not sell personal information, and we do not
          share it for anyone else&apos;s marketing.
        </p>
      </LegalSection>

      <LegalSection title="Who processes it for us">
        <p>
          Running GCore involves a small set of service providers who
          process data on our behalf: our hosting and database/auth
          providers store account and order records, Google Gemini
          processes scan photos as described above, and our customer-relationship (CRM) provider
          receives your email address with activity tags (such as sign-in
          and order status) so we can follow up on your account and
          orders. They get only what they need to provide those
          services.
        </p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          Account and order records are kept while your account is active
          and afterwards as ordinary business records (for example, so we
          can answer questions about a past order). If you want your
          account closed and your personal information deleted, contact us
          using the details below; we will keep only what we are required
          to retain.
        </p>
      </LegalSection>

      <LegalSection title="Your choices and contact">
        <p>
          You can ask us what information we hold about you, ask us to
          correct it, or ask us to delete it. Contact details for{' '}
          {OPERATOR_NAME}:{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="rounded font-semibold text-[#39FF14] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] focus-visible:ring-offset-2 focus-visible:ring-offset-[#161719]"
          >
            {SUPPORT_EMAIL}
          </a>
          . If this policy
          changes as GCore leaves the pilot phase, the date at the top will
          change and we will describe what is different.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
