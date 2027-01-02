'use client';
import { istDateTime, istDate } from '@/lib/ist-time';
import { adminFetch } from '@/lib/admin-auth-context';

import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    Promise.all([
      adminFetch('/api/admin/analytics').then(async (r) => {
        if (!r.ok) throw new Error('Unable to load analytics');
        return r.json();
      }),
      adminFetch('/api/admin/assistant?mode=summary')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([analyticsData, healthData]) => {
        setData(analyticsData);
        setHealth(healthData);
        setLoading(false);
      })
      .catch(() => {
        setLoadError('Could not load dashboard metrics. Refresh to retry.');
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-gray-800">Overview</h1>
            <p className="text-xs text-gray-500 mt-0.5">Catalogue health, affiliate link status, and visitor activity.</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="skeleton h-9 w-40 rounded-md" />
            <div className="skeleton h-9 w-28 rounded-md" />
          </div>
        </div>
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <div className="skeleton h-4 w-32 mb-3 rounded" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-md border border-gray-100 p-3">
                <div className="skeleton h-3 w-24 mb-2 rounded" />
                <div className="skeleton h-6 w-12 rounded" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white rounded-lg border border-gray-100 p-5">
              <div className="skeleton h-3 w-20 mb-3 rounded" />
              <div className="skeleton h-7 w-12 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {loadError}
      </div>
    );
  }

  const stats = data?.stats || {};
  const summary = health?.summary;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Overview</h1>
          <p className="text-xs text-gray-500 mt-0.5">Catalogue health, affiliate link status, and visitor activity.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/automations?tab=assistant" className="px-3.5 py-2 border border-gray-200 bg-white text-gray-700 text-sm rounded-md hover:border-accent hover:text-accent transition-colors">
            Ask Business Assistant
          </Link>
          <Link href="/admin/products/new" className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors">
            Add Product
          </Link>
        </div>
      </div>

      {/* Actionable Health Exceptions — always rendered to prevent layout shift */}
      <div className="bg-white rounded-lg border border-gray-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-gray-800">Business Health</h2>
          <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${!summary ? 'bg-gray-100 text-gray-500' : summary.attentionCount === 0 ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'}`}>
            {!summary ? 'Summary unavailable' : summary.attentionCount === 0 ? 'All checks clear' : `${summary.attentionCount} item${summary.attentionCount === 1 ? '' : 's'} need attention`}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <Link href="/admin/products" className="rounded-md border border-gray-100 p-3 hover:border-accent transition-colors">
            <p className="text-xs text-gray-500">Published Products</p>
            <p className="text-lg font-semibold text-gray-800 mt-0.5">{summary ? summary.publishedProducts : stats.activeProducts ?? 0}</p>
          </Link>
          <Link href="/admin/automations?tab=assistant&focus=attention" className="rounded-md border border-gray-100 p-3 hover:border-accent transition-colors">
            <p className="text-xs text-gray-500">Products Needing Attention</p>
            <p className={`text-lg font-semibold mt-0.5 ${(summary?.productsNeedingAttention ?? 0) > 0 ? 'text-amber-700' : 'text-gray-800'}`}>{summary ? summary.productsNeedingAttention : '—'}</p>
          </Link>
          <Link href="/admin/affiliate-links" className="rounded-md border border-gray-100 p-3 hover:border-accent transition-colors">
            <p className="text-xs text-gray-500">Active Redirect Links</p>
            <p className="text-lg font-semibold text-gray-800 mt-0.5">{summary ? summary.validLinks : '—'}</p>
          </Link>
          <Link href="/admin/automations" className="rounded-md border border-gray-100 p-3 hover:border-accent transition-colors">
            <p className="text-xs text-gray-500">Empty Collections</p>
            <p className={`text-lg font-semibold mt-0.5 ${(summary?.emptyCollections ?? 0) > 0 ? 'text-amber-700' : 'text-gray-800'}`}>{summary ? summary.emptyCollections : '—'}</p>
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Products', value: stats.totalProducts },
          { label: 'Active Products', value: stats.activeProducts },
          { label: 'Total Articles', value: stats.totalArticles },
          { label: 'Subscribers', value: stats.subscribers },
          { label: 'Clicks Today', value: stats.clicksToday },
          { label: 'Clicks in past 168 hours', value: stats.clicksWeek },
          { label: 'Global Clicks', value: stats.globalClicks },
          { label: 'India Clicks', value: stats.indiaClicks },
        ].map((s, i) => (
          <div key={i} className="bg-white rounded-lg border border-gray-100 p-5">
            <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">{s.label}</p>
            <p className="text-2xl font-semibold text-gray-800">{s.value ?? 0}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Products */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Top Products</h2>
          {data?.topProducts?.length ? (
            <div className="space-y-3">
              {data.topProducts.slice(0, 5).map((p: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <div>
                    {typeof p.id==='string' && p.id ? <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="text-gray-800 hover:text-accent">
                      {p.name}
                    </Link> : <span className="text-gray-800">{p.name}</span>}
                    <p className="text-xs text-gray-400">{p.brand_name}</p>
                  </div>
                  <span className="text-xs text-gray-500 bg-gray-50 px-2 py-1 rounded">{p.click_count} clicks</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400">No data yet</p>
          )}
        </div>

        {/* Recent Activity */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Recent Activity</h2>
          {data?.recentActivity?.length ? (
            <div className="space-y-3">
              {data.recentActivity.slice(0, 5).map((a: any, i: number) => (
                <div key={i} className="text-sm">
                  <p className="text-gray-700">{a.details || `${a.action} ${a.entity_type}`}</p>
                  <p className="text-xs text-gray-400">{a.username} · {istDateTime(a.created_at)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400">No recent activity</p>
          )}
        </div>

        {/* Top Searches */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Top Searches</h2>
          {data?.topSearches?.length ? (
            <div className="space-y-2">
              {data.topSearches.map((s: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-700">{s.query}</span>
                  <span className="text-xs text-gray-400">{s.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400">No searches yet</p>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Quick Actions</h2>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Add Product', href: '/admin/products/new' },
              { label: 'New Article', href: '/admin/articles/new' },
              { label: 'View Products', href: '/admin/products' },
              { label: 'Homepage', href: '/admin/homepage' },
              { label: 'Subscribers', href: '/admin/newsletter' },
              { label: 'Settings', href: '/admin/settings' },
            ].map(a => (
              <Link key={a.href} href={a.href}
                className="text-sm px-3 py-2 border border-gray-100 rounded-md text-gray-600 hover:border-accent hover:text-accent transition-colors text-center">
                {a.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
