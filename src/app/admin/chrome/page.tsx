'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import ChromeLinkEditor from '@/components/admin/ChromeLinkEditor';
import { type ChromeLink, type MenuLocation, type MenuRead } from '@/lib/chrome-defaults';

/**
 * JOB B (owner, 2026-11-20): "in admin pannel i should have an complete
 * accesee to make required changes."
 *
 * One page, four tabs — header rail, search scope, footer, announcement bar.
 * Every write goes through writeAdmin(), so a failed save can never render as
 * success; the success text is derived from the returned payload. A link the
 * storefront guard would refuse is refused here too (the API reuses
 * src/lib/chrome-links.ts).
 */

type Tab = 'header' | 'scope' | 'footer' | 'announcement';

interface Department {
  slug: string;
  name: string;
  is_live: boolean;
  show_in_nav: number;
}

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'header', label: 'Header rail' },
  { id: 'scope', label: 'Search scope' },
  { id: 'footer', label: 'Footer' },
  { id: 'announcement', label: 'Announcement bar' },
];

function errorText(e: unknown): string {
  return e instanceof AdminWriteError ? e.error : (e as any)?.message || 'Save failed';
}

export default function AdminChromePage() {
  const [tab, setTab] = useState<Tab>('header');
  const [menus, setMenus] = useState<Record<string, MenuRead> | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [announcement, setAnnouncement] = useState({ text: '', href: '', visible: true });
  const [saving, setSaving] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [discoverLimit, setDiscoverLimit] = useState(8);
  const { success: showToast, error: showToastError } = useToast();

  useEffect(() => {
    const load = async () => {
      try {
        const [menuRes, deptRes, settingsRes] = await Promise.all([
          adminFetch('/api/admin/menus').then((r) => r.json()),
          adminFetch('/api/admin/chrome/departments').then((r) => r.json()),
          adminFetch('/api/admin/settings').then((r) => r.json()),
        ]);
        setMenus(menuRes.menus || null);
        if (menuRes.menus?.footer_discover?.meta?.limit) {
          setDiscoverLimit(menuRes.menus.footer_discover.meta.limit);
        }
        setDepartments(deptRes.departments || []);
        const settings = settingsRes.settings || {};
        setAnnouncement({
          text: settings.announcement_text ?? '',
          href: settings.announcement_href ?? '',
          visible: (settings.announcement_visible ?? 'true') !== 'false',
        });
      } catch {
        setLoadError('Could not load the chrome. Refresh to try again.');
      }
    };
    void load();
  }, []);

  const setMenuItems = (location: MenuLocation, items: ChromeLink[]) =>
    setMenus((current) => (current ? { ...current, [location]: { ...current[location], items } } : current));

  const setMenuTitle = (location: MenuLocation, title: string) =>
    setMenus((current) => (current ? { ...current, [location]: { ...current[location], title } } : current));

  const saveMenu = async (location: MenuLocation) => {
    if (!menus) return;
    setSaving(location);
    try {
      const meta = location === 'footer_discover' ? { source: 'departments' as const, limit: discoverLimit } : undefined;
      const data = await writeAdmin('/api/admin/menus', {
        method: 'PUT',
        body: JSON.stringify({ location, title: menus[location].title, items: menus[location].items, meta }),
      });
      if (data?.menu) setMenus((current) => (current ? { ...current, [location]: data.menu } : current));
      setSavedAt(location);
      showToast('Chrome saved');
    } catch (e) {
      showToastError(`${errorText(e)} — nothing was written`);
    } finally {
      setSaving(null);
    }
  };

  const saveDepartments = async () => {
    setSaving('scope');
    try {
      const data = await writeAdmin('/api/admin/chrome/departments', {
        method: 'PUT',
        body: JSON.stringify({
          departments: departments.map((d) => ({ slug: d.slug, show_in_nav: d.show_in_nav })),
        }),
      });
      if (Array.isArray(data?.departments)) setDepartments(data.departments);
      setSavedAt('scope');
      showToast('Departments saved');
    } catch (e) {
      showToastError(`${errorText(e)} — nothing was written`);
    } finally {
      setSaving(null);
    }
  };

  const saveAnnouncement = async () => {
    setSaving('announcement');
    try {
      await writeAdmin('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          settings: {
            announcement_text: announcement.text,
            announcement_href: announcement.href,
            announcement_visible: announcement.visible ? 'true' : 'false',
          },
        }),
      });
      setSavedAt('announcement');
      showToast('Announcement saved');
    } catch (e) {
      showToastError(`${errorText(e)} — nothing was written`);
    } finally {
      setSaving(null);
    }
  };

  if (loadError) {
    return <p className="text-sm text-red-600">{loadError}</p>;
  }
  if (!menus) {
    return <p className="text-sm text-gray-400">Loading chrome…</p>;
  }

  const visiblePreview = (location: MenuLocation) =>
    menus[location].items.filter((i) => i.visible).map((i) => i.label).join(' · ') || '—';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Storefront Chrome</h1>
          <p className="mt-1 text-sm text-gray-400">
            The header rail, search scope, footer columns and announcement bar. Saving here changes the live storefront — no rebuild.
          </p>
        </div>
        <Link href="/" target="_blank" className="px-3 py-2 border border-gray-200 rounded-md text-sm text-gray-600 hover:border-accent hover:text-accent">
          View storefront ↗
        </Link>
      </div>

      {savedAt && (
        <div className="mb-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
          Saved. <Link href="/" target="_blank" className="underline">Open the storefront</Link> in a new tab to see it.
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-1 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm transition-colors ${
              tab === t.id ? 'border-accent text-accent' : 'border-transparent text-gray-500 hover:text-accent'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'header' && (
        <section className="max-w-3xl">
          <h2 className="mb-1 text-sm font-medium text-gray-700">Header rail links</h2>
          <p className="mb-4 text-xs text-gray-400">
            These render after the departments in the header. Departments themselves are managed in the Search scope tab.
          </p>
          <ChromeLinkEditor items={menus.header_rail.items} onChange={(items) => setMenuItems('header_rail', items)} />
          <p className="mt-4 text-xs text-gray-500">Preview: {visiblePreview('header_rail')}</p>
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => saveMenu('header_rail')}
              disabled={saving === 'header_rail'}
              className="px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50"
            >
              {saving === 'header_rail' ? 'Saving...' : 'Save header rail'}
            </button>
          </div>
        </section>
      )}

      {tab === 'scope' && (
        <section className="max-w-3xl">
          <h2 className="mb-1 text-sm font-medium text-gray-700">Departments in navigation</h2>
          <p className="mb-4 text-xs text-gray-400">
            Every department appears in the header rail, the department panel, the search scope and the footer. Unchecking one removes it
            from all four. An empty department still opens a valid category page.
          </p>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
            {departments.map((department) => (
              <li key={department.slug} className="flex items-center justify-between px-4 py-3">
                <label className="flex items-center gap-3 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={department.show_in_nav === 1}
                    onChange={(e) =>
                      setDepartments((current) =>
                        current.map((d) => (d.slug === department.slug ? { ...d, show_in_nav: e.target.checked ? 1 : 0 } : d)),
                      )
                    }
                  />
                  {department.name}
                  <span className="text-xs text-gray-400">/{department.slug}</span>
                </label>
                <span className={`text-xs ${department.is_live ? 'text-green-600' : 'text-gray-400'}`}>
                  {department.is_live ? 'Has products' : 'No products yet'}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={saveDepartments}
            disabled={saving === 'scope'}
            className="mt-5 px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50"
          >
            {saving === 'scope' ? 'Saving...' : 'Save departments'}
          </button>
        </section>
      )}

      {tab === 'footer' && (
        <section className="space-y-8">
          {(['footer_shop', 'footer_discover', 'footer_company', 'footer_legal'] as MenuLocation[]).map((location) => (
            <div key={location} className="max-w-3xl rounded-lg border border-gray-200 bg-gray-50 p-4">
              <div className="mb-3 flex flex-wrap items-end gap-3">
                <div>
                  <label className="mb-1 block text-xs text-gray-500">Column title</label>
                  <input
                    type="text"
                    value={menus[location].title}
                    maxLength={60}
                    onChange={(e) => setMenuTitle(location, e.target.value)}
                    className="px-2 py-1.5 border border-gray-200 rounded text-sm"
                  />
                </div>
                {location === 'footer_discover' && (
                  <div>
                    <label className="mb-1 block text-xs text-gray-500">Departments shown (then “All departments”)</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={discoverLimit}
                      onChange={(e) => setDiscoverLimit(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                      className="w-24 px-2 py-1.5 border border-gray-200 rounded text-sm"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => saveMenu(location)}
                  disabled={saving === location}
                  className="ml-auto px-4 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50"
                >
                  {saving === location ? 'Saving...' : 'Save column'}
                </button>
              </div>
              <ChromeLinkEditor
                items={menus[location].items}
                onChange={(items) => setMenuItems(location, items)}
                emptyHint={location === 'footer_discover' ? 'No fixed links — the column will list departments only.' : undefined}
              />
              <p className="mt-3 text-xs text-gray-500">Preview: {visiblePreview(location)}</p>
            </div>
          ))}
        </section>
      )}

      {tab === 'announcement' && (
        <section className="max-w-2xl space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Announcement text</label>
            <input
              type="text"
              value={announcement.text}
              onChange={(e) => setAnnouncement((a) => ({ ...a, text: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Link</label>
            <input
              type="text"
              value={announcement.href}
              onChange={(e) => setAnnouncement((a) => ({ ...a, href: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm font-mono text-xs"
            />
            <p className="mt-1 text-xs text-gray-400">Internal paths only, and the path must exist.</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={announcement.visible}
              onChange={(e) => setAnnouncement((a) => ({ ...a, visible: e.target.checked }))}
            />
            Show the announcement bar
          </label>
          <button
            type="button"
            onClick={saveAnnouncement}
            disabled={saving === 'announcement'}
            className="px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50"
          >
            {saving === 'announcement' ? 'Saving...' : 'Save announcement'}
          </button>
        </section>
      )}
    </div>
  );
}
