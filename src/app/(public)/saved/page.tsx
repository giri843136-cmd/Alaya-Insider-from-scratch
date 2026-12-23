import PersonalRail from '@/components/looks/PersonalRail';
import SavedList from './SavedList';
import { canonicalMeta, ogMeta } from '@/lib/seo';

export const metadata = {
  title: 'Saved Items — Alaya Insider',
  description: 'Products you saved on this device.',
  robots: { index: false, follow: true },
  ...canonicalMeta('/saved'),
  ...ogMeta({ path: '/saved', title: 'Saved Items — Alaya Insider', allowSiteDefault: false }),
};

import SavedLooks from '@/components/looks/SavedLooks';

export default function SavedPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <header className="mb-10 max-w-2xl">
        <span className="section-eyebrow">Your shortlist</span>
        <h1 className="shop-h1">Saved items</h1>
        <p className="section-subtitle">
          Kept on this device — no account, no sign-in. Tap the heart on any product to add it here.
        </p>
      </header>
      <SavedLooks showEmpty/>
      <PersonalRail/>
      <SavedList />
    </div>
  );
}
