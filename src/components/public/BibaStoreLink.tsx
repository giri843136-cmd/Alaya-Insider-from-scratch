// Creative 17243221 is a BIBA store offer, not a product-level deeplink.
const START = Date.parse('2026-08-01T11:30:00Z');
const END = Date.parse('2027-12-31T18:30:00Z');

type Props = {
  country: string;
  geoMethod: 'test-header' | 'cf-ipcountry' | 'maxmind' | 'default';
  now: number;
};

export default function BibaStoreLink({ country, geoMethod, now }: Props) {
  // The site's default geo is India even when location is unknown. This
  // India-targeted promotion must not treat that fallback as a confirmed geo.
  if (geoMethod === 'default' || country.toUpperCase() !== 'IN' || !Number.isFinite(now) || now < START || now > END) return null;

  return (
    <section className="container-page pt-5 sm:pt-7" aria-labelledby="biba-store-heading">
      <div className="shop-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-forest">Affiliate offer · India</p>
          <h2 id="biba-store-heading" className="mt-1 text-lg font-semibold text-[#0f1111]">Extra 10% off at BIBA</h2>
          <p className="mt-1 text-[13px] text-ink-muted">Use code <strong>LNF10</strong> on orders above ₹3,000. Terms and conditions apply.</p>
          <p className="mt-1 text-[12px] text-ink-muted">Ends 31 December 2027 at 6:30 pm UTC. We may earn a commission from qualifying purchases.</p>
        </div>
        <a
          href="https://www.tkqlhce.com/click-101934675-17243221"
          target="_top"
          rel="nofollow sponsored"
          className="inline-flex min-h-10 items-center rounded-md bg-brand px-4 text-sm font-semibold text-[#1a1206] transition hover:bg-brand-deep"
        >
          Shop at BIBA
        </a>
      </div>
    </section>
  );
}
