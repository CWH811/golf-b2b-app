// Shared site identity (Step 5 landing/legal/PWA copy). One place
// for the support address and operator name so the landing page,
// terms, privacy, and metadata never drift apart.

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://gcoregolf.com').replace(/\/$/, '');

export const SITE_NAME = 'GCore';
export const OPERATOR_NAME = 'GCore';
export const OPERATOR_LOCATION = 'Phoenix, Arizona';
// Public contact address shown on the site (footer, landing,
// terms, privacy). Inbound forwarding for it and outbound order
// email are not live yet; once sending is connected, order-email
// replies use NOTIFY_REPLY_TO_EMAIL (lib/notifications.ts).
export const SUPPORT_EMAIL = 'info@gcoregolf.com';

export const SITE_TITLE = 'GCore | Golf Course Supply Ordering';
export const SITE_DESCRIPTION =
  "GCore is an ordering portal for golf course operations teams: 3,093 Standard Golf and Par Aide products, photo part identification, and supply ordering from your phone. Accounts are approved per course.";
