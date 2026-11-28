'use client';
import { adminFetch } from '@/lib/admin-auth-context';
import { useState, useEffect } from 'react';

const statusColor = (s: string) => {
  if (s === 'healthy' || s === 'connected' || s === 'active' || s === 'running' || s === 'configured') return 'bg-green-500';
  if (s === 'error') return 'bg-red-500';
  if (s === 'not_configured') return 'bg-yellow-500';
  return 'bg-gray-400';
};
const statusLabel = (s: string) => {
  if (s === 'healthy' || s === 'connected' || s === 'active' || s === 'running' || s === 'configured') return s.charAt(0).toUpperCase() + s.slice(1);
  if (s === 'not_configured') return 'Not Configured';
  if (s === 'error') return 'Error';
  return s;
};

export default function AdminSystemHealth() {
  const [h, setH] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminFetch('/api/admin/system-health').then(r => r.json()).then(d => { setH(d); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-gray-400 text-sm">Checking system health...</p>;
  if (!h) return <p className="text-red-500 text-sm">Failed to load system health.</p>;

  const items = [
    { label: 'Database', status: h.database || 'unknown' },
    { label: 'Application', status: h.application || 'unknown' },
    { label: 'Authentication', status: h.auth || 'unknown' },
    { label: 'Email / SMTP', status: h.email || 'unknown' },
    { label: 'Analytics', status: h.analytics || 'unknown' },
    { label: 'Cache', status: h.cache || 'unknown' },
  ];

  return (
    <div>
      <h1 className="text-xl font-semibold text-gray-800 mb-6">System Health</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {items.map((item, i) => (
          <div key={i} className="bg-white border border-gray-100 rounded-lg p-5">
            <div className="flex items-center gap-2 mb-2">
              <span className={`w-2.5 h-2.5 rounded-full ${statusColor(item.status)}`} />
              <h3 className="text-sm font-medium text-gray-700">{item.label}</h3>
            </div>
            <p className="text-xs text-gray-500">{statusLabel(item.status)}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <div className="bg-white border border-gray-100 rounded-lg p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Storage</h3>
          <p className="text-lg font-semibold text-gray-800">{h.storage?.formatted || '0 MB'}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-lg p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Errors (7 days)</h3>
          <p className="text-lg font-semibold text-gray-800">{h.errorCount ?? 0}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-lg p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Uptime</h3>
          <p className="text-lg font-semibold text-gray-800">{h.uptime ? `${Math.floor(h.uptime / 60)} min` : '—'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <div className="bg-white border border-gray-100 rounded-lg p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Affiliate Links</h3>
          <p className="text-xs text-gray-500">Active links: {h.affiliateRedirects?.totalLinks ?? 0}</p>
          <p className="text-xs text-gray-500">Products with destinations: {h.affiliateRedirects?.productLinks ?? 0}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-lg p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Products</h3>
          <p className="text-xs text-gray-500">Total: {h.counts?.totalProducts ?? 0}</p>
          <p className="text-xs text-gray-500">Published: {h.counts?.publishedProducts ?? 0}</p>
        </div>
      </div>

      {/* Image integrity: the catalogue lives in the database, the files live
          in the build. When they disagree — a host that never received
          public/images, or an upload that never happened — the page still
          renders and only the <img> fails, on someone else's phone. */}
      <div
        className={`rounded-lg p-5 mb-8 border ${
          h.images?.ok ? 'bg-white border-gray-100' : 'bg-red-50 border-red-200'
        }`}
      >
        <h3 className="text-sm font-medium text-gray-700 mb-2">Product images</h3>
        {h.images?.ok ? (
          <p className="text-xs text-gray-500">
            {h.images?.sampled
              ? <>No missing references were found in the <span className="text-gray-700">{h.images?.sampleSize ?? 0}</span>-product sample from {h.images?.productsConsidered ?? 0} products with image data. This is a sample, not a full catalogue scan. <a className="underline text-gray-700" href="/api/version?full=1" target="_blank" rel="noopener noreferrer">Run full catalogue image audit</a>.</>
              : <>All <span className="text-gray-700">{h.images?.checked ?? 0}</span> file references resolve on this deployment ({h.images?.productsWithImages ?? 0} products with images).</>}
          </p>
        ) : (
          <>
            <p className="text-xs font-semibold text-red-800 mb-1">
              {h.images?.missingCount ?? 0} image reference{(h.images?.missingCount ?? 0) === 1 ? '' : 's'} do not
              resolve {h.images?.sampled ? 'in this sample' : 'here'} — those pictures will be broken for visitors.
            </p>
            {h.images?.sampled && (
              <p className="text-[11px] text-red-600/90 mb-2">
                Sampled {h.images?.sampleSize ?? 0} of {h.images?.productsConsidered ?? 0} products with image data; a full scan has not run. <a className="underline" href="/api/version?full=1" target="_blank" rel="noopener noreferrer">Run full catalogue image audit</a>.
              </p>
            )}
            <ul className="text-[11px] text-red-700 space-y-0.5 font-mono">
              {(h.images?.missing ?? []).map((m: any) => (
                <li key={`${m.slug}:${m.path}`}>{m.path}</li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-red-600/90 leading-relaxed">
              <code>/images/…</code> files ship with the build (check the deploy carried{' '}
              <code>public/images/</code>); <code>/api/uploads/…</code> files are runtime media uploaded per host.
            </p>
          </>
        )}
      </div>

      {/* Import readiness: the one blocker on Admin → Import that used to be
          invisible here. While IMPORT_MEM_BUDGET_MIB is unset the route
          refuses every upload (preview included) and Apply stays locked, so
          the reason has to be readable before the operator picks a file. */}
      <div
        className={`rounded-lg p-5 mb-8 border ${
          h.import?.ready ? 'bg-white border-gray-100' : 'bg-amber-50 border-amber-200'
        }`}
      >
        <h3 className="text-sm font-medium text-gray-700 mb-2">Product import</h3>
        {h.import?.ready ? (
          <p className="text-xs text-gray-500">
            Ready — memory budget <span className="text-gray-700">{h.import.budgetMiB} MiB</span>
            {' '}(<code className="text-[11px]">IMPORT_MEM_BUDGET_MIB</code>).
          </p>
        ) : (
          <>
            <p className="text-xs font-semibold text-amber-800 mb-1">
              Blocked — every CSV is refused with HTTP 413 before a single row is parsed.
            </p>
            <p className="text-xs text-amber-700 leading-relaxed">{h.import?.blocker}</p>
          </>
        )}
      </div>

      <div className="bg-white border border-gray-100 rounded-lg p-5">
        <h3 className="text-sm font-medium text-gray-700 mb-3">Environment</h3>
        <div className="space-y-1 text-xs text-gray-500">
          <p>Mode: <span className="text-gray-700">{h.environment}</span></p>
          <p>Site URL: <span className="text-gray-700">{h.siteUrl}</span></p>
        </div>
      </div>
    </div>
  );
}
