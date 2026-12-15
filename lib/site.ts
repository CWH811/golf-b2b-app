// Shared site identity (Step 5 landing/legal/PWA copy). One place
// for the support address and operator name so the landing page,
// terms, privacy, and metadata never drift apart.

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.gcoregolf.com').replace(/\/$/, '');

export const SITE_NAME = 'GCore';
export const OPERATOR_NAME = 'Arrowhead Resellers';
export const OPERATOR_LOCATION = 'Phoenix, Arizona';
// Public contact address shown on the site (footer, landing,
// terms, privacy). Mail to it forwards to Colin; order-email
// replies use NOTIFY_REPLY_TO_EMAIL (lib/notifications.ts).
export const SUPPORT_EMAIL = 'info@gcoregolf.com';

export const SITE_TITLE = 'GCore | Golf Course Supply Ordering';
export const SITE_DESCRIPTION =
  "GCore is Arrowhead Resellers' ordering portal for golf course operations teams: browse the catalog, identify parts from a photo, and place supply orders. Accounts are approved per course.";
