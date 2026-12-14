import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Only the public pages belong in the sitemap (Step 5): the
// landing page, terms, privacy, and sign-in. App routes are
// behind login and stay out.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/terms`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${SITE_URL}/login`, changeFrequency: 'monthly', priority: 0.5 },
  ];
}
