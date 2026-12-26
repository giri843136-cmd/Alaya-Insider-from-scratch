import Link from 'next/link';
import { revenueSummary, REVENUE_WINDOWS, normalizeWindow } from '@/lib/admin-revenue';
import { istDateTime } from '@/lib/ist-time';

/**
 * TASK 24 — /admin/revenue.
 *
 * A server component reading the database directly: this page is a report, not
 * an editor, so there is no client fetch, no spinner, and no stale window.
 *
 * The first thing on the page is not a number — it is the statement of what the
 * number is. The site can prove clicks; it cannot see sales. Anything that
 * looked like revenue here would be an estimate dressed as a fact.
 */
export const dynamic = 'force-dynamic';

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-white p-5">
      <p className="mb-1 text-xs uppercase tracking-wider text-gray-400">{label}</p>
      <p className="text-2xl font-semibold text-gray-800">{value}</p>
      {hint ? <p className="mt-1 text-xs text-gray-400">{hint}</p> : null}
    </div>
  );
}

export default async function AdminRevenuePage({
  searchParams,
}: {
  searchParams?: Promise<{ days?: string }>;
}) {
  const params = searchParams ? await searchParams : undefined;
  const summary = revenueSummary(normalizeWindow(params?.days));
  const { totals, byDay, topProducts, otherProducts, unattributed, byDestination, regionalLogByStore, rejections, purged } = summary;
  const peak = Math.max(1, ...byDay.map((d) => d.total));
  const shownDays = byDay.slice(-30);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Outbound click report</h1>
          <p className="mt-1 text-xs text-gray-400">
            Generated {istDateTime(summary.generatedAt)} IST · window {summary.windowDays} days
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Reporting window">
          {REVENUE_WINDOWS.map((days) => {
            const active = days === summary.windowDays;
            return (
              <Link
                key={days}
                href={`/admin/revenue?days=${days}`}
                aria-current={active ? 'true' : undefined}
                className={`rounded border px-3 py-1.5 text-xs font-medium transition-colors duration-200 ${
                  active
                    ? 'border-forest bg-forest text-white'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                }`}
              >
                {days} days
              </Link>
            );
          })}
        </div>
      </div>

      {/* The honesty panel comes FIRST. It is the frame every number below sits in. */}
      <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-5" role="note">
        <p className="text-sm font-semibold text-amber-900">Earnings are not measurable on this site</p>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-amber-800">{summary.earnings.reason}</p>
        <p className="mt-2 text-xs text-amber-700">
          What would change this: a commission report imported from each network (Amazon Associates → Reports → Download
          CSV) joined to these clicks by day or by ASIN. Until that exists, this page will keep saying this.
        </p>
      </div>

      {summary.error ? (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          The click tables could not be read: {summary.error}. Figures below are zeros from a failed read, not a quiet
          week.
        </div>
      ) : null}

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card label="Outbound clicks" value={String(totals.all)} hint="actual outbound event records" />
        <Card label="Products clicked" value={String(topProducts.length + otherProducts.products)} hint="distinct products in this window" />
        <Card label="Regional log entries" value={String(totals.amazon)} hint="mirror log, not additional clicks" />
        <Card
          label="Refused clicks"
          value={String(totals.rejected)}
          hint={
            totals.rejectionRate === null
              ? 'no attempts in this window'
              : `${(totals.rejectionRate * 100).toFixed(1)}% of all attempts`
          }
        />
      </div>

      <div className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-gray-100 bg-white p-5">
          <h2 className="mb-1 text-sm font-semibold text-gray-700">Clicks per IST day</h2>
          <p className="mb-4 text-xs text-gray-400">
            Bucketed in India Standard Time (+05:30, no DST), not the server clock.
          </p>
          {shownDays.length === 0 ? (
            <p className="text-sm text-gray-400">No clicks recorded in this window.</p>
          ) : (
            <div className="space-y-1.5">
              {shownDays.map((d) => (
                <div key={d.day} className="flex items-center gap-3 text-sm">
                  <span className="w-24 shrink-0 text-xs text-gray-400">{d.day}</span>
                  <div className="h-4 flex-1 overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${d.total > 0 ? Math.max(2, (d.total / peak) * 100) : 0}%` }}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="w-10 shrink-0 text-right text-xs tabular-nums text-gray-600">{d.total}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-gray-100 bg-white p-5">
          <h2 className="mb-1 text-sm font-semibold text-gray-700">Refused clicks, by reason</h2>
          <p className="mb-4 text-xs text-gray-400">
            A refusal is the route declining to log a click — it is counted here so a bot wave or a broken button is
            visible rather than silent.
          </p>
          {rejections.length === 0 ? (
            <p className="text-sm text-gray-400">Nothing was refused in this window.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {rejections.map((r) => (
                  <tr key={r.reason} className="border-b border-gray-50 last:border-0">
                    <td className="py-1.5 text-gray-700">{r.reason}</td>
                    <td className="py-1.5 text-right tabular-nums text-gray-500">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2 className="mb-2 mt-6 text-sm font-semibold text-gray-700">By destination</h2>
          {byDestination.length === 0 ? (
            <p className="text-sm text-gray-400">No destinations clicked in this window.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {byDestination.map((d) => (
                  <tr key={d.dest} className="border-b border-gray-50 last:border-0">
                    <td className="py-1.5 text-gray-700">{d.dest}</td>
                    <td className="py-1.5 text-right tabular-nums text-gray-500">{d.clicks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {regionalLogByStore.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs text-gray-500">Regional log records (not additional clicks or merchant attribution)</p>
              {regionalLogByStore.map((r) => (
                <p className="flex justify-between text-xs text-gray-500" key={r.store}>
                  <span>{r.store === 'us' ? 'US' : r.store === 'in' ? 'India/default' : r.store}</span>
                  <span>{r.records}</span>
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="rounded-lg border border-gray-100 bg-white p-5">
        <h2 className="mb-1 text-sm font-semibold text-gray-700">Product clicks</h2>
        <p className="mb-4 text-xs text-gray-400">
          The 12 most-clicked products are listed individually. Remaining products are grouped together, and clicks
          recorded without a product ID are shown separately so the breakdown reconciles to the accepted-click total. Regional log entries are not added to the total.
          Unpublished and removed products are labelled and are not linked to a public page.
        </p>
        {topProducts.length === 0 && otherProducts.total === 0 && unattributed.total === 0 ? (
          <p className="text-sm text-gray-400">No product clicks in this window.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wider text-gray-400">
                <th className="pb-2 font-medium">Product</th>
                <th className="pb-2 text-right font-medium">Affiliate events</th>
                <th className="pb-2 text-right font-medium">Regional log</th>
                <th className="pb-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {topProducts.map((p) => (
                <tr key={`${p.productId}-${p.slug}`} className="border-b border-gray-50 last:border-0">
                  <td className="py-2 text-gray-700">
                    {p.slug && !p.purged ? (
                      <Link href={`/product/${p.slug}`} className="hover:text-accent hover:underline">
                        {p.label}
                      </Link>
                    ) : (
                      <span className={p.purged ? 'text-gray-400' : ''}>{p.label}</span>
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums text-gray-500">{p.affiliate}</td>
                  <td className="py-2 text-right tabular-nums text-gray-500">{p.amazon}</td>
                  <td className="py-2 text-right font-medium tabular-nums text-gray-700">{p.total}</td>
                </tr>
              ))}
              {otherProducts.total > 0 ? (
                <tr className="border-b border-gray-50 last:border-0">
                  <td className="py-2 text-gray-600">
                    Other products ({otherProducts.products})
                  </td>
                  <td className="py-2 text-right tabular-nums text-gray-500">{otherProducts.affiliate}</td>
                  <td className="py-2 text-right tabular-nums text-gray-500">{otherProducts.amazon}</td>
                  <td className="py-2 text-right font-medium tabular-nums text-gray-700">{otherProducts.total}</td>
                </tr>
              ) : null}
              {unattributed.total > 0 ? (
                <tr className="border-b border-gray-50 last:border-0">
                  <td className="py-2 text-gray-600">Not linked to a product</td>
                  <td className="py-2 text-right tabular-nums text-gray-500">{unattributed.affiliate}</td>
                  <td className="py-2 text-right tabular-nums text-gray-500">{unattributed.amazon}</td>
                  <td className="py-2 text-right font-medium tabular-nums text-gray-700">{unattributed.total}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}

        {purged.products > 0 ? (
          <div className="mt-5 rounded border border-gray-100 bg-gray-50 p-4" role="note">
            <p className="text-xs font-semibold text-gray-700">
              Purged products: {purged.products} tombstone{purged.products === 1 ? '' : 's'}, {purged.clicks} click
              {purged.clicks === 1 ? '' : 's'} preserved as a count only
            </p>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">{purged.note}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
