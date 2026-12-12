import type { Metadata } from 'next';
import { canonicalMeta, ogMeta } from '@/lib/seo';

/**
 * TASK 7 (2026-09-23): metadata carrier for the client-component routes on this
 * subtree. A client page cannot export metadata (it never reaches the
 * server-rendered head), so contact and search take theirs from this layout.
 * canonicalMeta guard: canonical-meta.guard.test.ts fails if either page file
 * ever stops being a client component (its metadata would then belong in-page).
 */
export const metadata: Metadata = {
  title: 'Contact — Alaya Insider',
  description: 'Questions, corrections or partnership requests — reach the Alaya Insider team.',
  ...canonicalMeta('/contact'),
  ...ogMeta({
    path: '/contact',
    title: 'Contact — Alaya Insider',
    description: 'Questions, corrections or partnership requests — reach the Alaya Insider team.',
    allowSiteDefault: true,
  }),
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
