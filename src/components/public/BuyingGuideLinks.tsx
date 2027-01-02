import Link from 'next/link';
import { buyingNotes } from '@/lib/buying-notes';

/** Real HTML links to the existing editorial tools, without an extra query or
 * client-side widget. Keep the URLs and titles sourced from the guide list. */
export default function BuyingGuideLinks({ showJournalLink = true }: { showJournalLink?: boolean }) {
  return (
    <section className="my-8 rounded-xl border border-line bg-paper p-5 sm:p-7" aria-labelledby="measurement-guides-heading">
      <h2 id="measurement-guides-heading" className="font-display text-2xl text-ink">
        Measure before you buy
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">
        Practical buying guides and free fit calculators to help you choose the right product before ordering.
      </p>
      <div className="swipe-row swipe-wide mt-5 gap-3 md:grid-cols-3">
        {buyingNotes.map(guide => (
          <Link key={guide.slug} href={'/buying-guides/' + guide.slug} prefetch={false}
            className="group flex flex-col rounded-lg border border-line bg-white p-4 transition-colors hover:border-line-strong">
            <span className="section-eyebrow">{guide.label} · Fit calculator</span>
            <span className="my-2 block font-display text-xl text-ink group-hover:underline">{guide.title}</span>
            <span className="mt-auto text-sm text-accent underline">Read and measure <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </div>
      {showJournalLink && <Link href="/journal" prefetch={false} className="mt-5 inline-block text-sm text-accent underline">More buying guides and notes →</Link>}
    </section>
  );
}
