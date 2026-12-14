import type { Metadata } from 'next';
import { OPERATOR_LOCATION, OPERATOR_NAME, SUPPORT_EMAIL } from '@/lib/site';
import { LegalPage, LegalSection } from '../LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'What data GCore collects, why, and who it is shared with. Plain-language pilot privacy policy from Arrowhead Resellers.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="December 13, 2026"
      intro={`GCore is operated by ${OPERATOR_NAME} in ${OPERATOR_LOCATION} and is currently in a pilot phase. This page explains, in plain language, what information GCore collects and what we do with it. The short version: we collect what we need to approve your account and fulfill your orders, and we do not sell your data.`}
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
          To approve and manage accounts, confirm and fulfill orders, send
          order confirmations and status updates by email, respond when you
          contact us, and keep the service secure and working. That is the
          whole list — we do not sell personal information, and we do not
          share it for anyone else&apos;s marketing.
        </p>
      </LegalSection>

      <LegalSection title="Who processes it for us">
        <p>
          Running GCore involves a small set of service providers who
          process data on our behalf: our hosting and database/auth
          providers store account and order records, our email provider
          sends order emails, Google Gemini processes scan photos as
          described above, and our customer-relationship (CRM) provider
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
          account closed and your personal information deleted, email us
          and we will take care of it, keeping only what we are required to
          retain.
        </p>
      </LegalSection>

      <LegalSection title="Your choices and contact">
        <p>
          You can ask us what information we hold about you, ask us to
          correct it, or ask us to delete it. Email{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="font-semibold text-[#39FF14] hover:underline"
          >
            {SUPPORT_EMAIL}
          </a>{' '}
          and a person at {OPERATOR_NAME} will handle it. If this policy
          changes as GCore leaves the pilot phase, the date at the top will
          change and we will describe what is different.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
