'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { SectionMeta } from '@/lib/admin-homepage-display';
import { useState, useEffect } from 'react';

const SECTION_LABELS: Record<string, string> = {
  announcement: 'Announcement Bar',
  hero: 'Hero Banner',
  featured_categories: 'Department Grid',
  trending: 'Trending Products',
  editors_picks: 'Featured Pick (The Alaya Edit)',
  popular: 'Popular Picks',
  collections: 'Collections Showcase',
  guides: 'Buying Guides',
  newsletter: 'Newsletter Signup',
};

export default function AdminHomepage() {
  const [sections, setSections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showToast, error: showToastError } = useToast();

  useEffect(() => {
    adminFetch('/api/admin/homepage')
      .then(async r => {
        if (!r.ok) throw new Error('Unable to load homepage sections');
        return r.json();
      })
      .then(d => { setSections(d.sections || []); setLoading(false); })
      .catch(() => { setLoadError('Could not load homepage sections.'); setLoading(false); });
  }, []);


  const updateSection = (index: number, updates: any) => {
    setSections(s => s.map((sec, i) => i === index ? { ...sec, ...updates } : sec));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await writeAdmin('/api/admin/homepage', {
        method: 'PUT', body: JSON.stringify({ sections }),
      });
      showToast('Homepage saved');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Save failed');
      showToastError(`${msg} — homepage not saved, nothing was written`);
    }
    setSaving(false);
  };

  if (loading) return <div className="text-gray-500 text-sm">Loading...</div>;
  if (loadError) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Homepage Sections</h1>
        <button onClick={handleSave} disabled={saving}
          className="px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      <div className="space-y-4">
        {sections.map((s, i) => (
          <div key={s.id} className="bg-white border border-gray-100 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={s.is_visible === 1}
                    onChange={e => updateSection(i, { is_visible: e.target.checked ? 1 : 0 })} />
                </label>
                <span className="text-sm font-medium text-gray-800">{SECTION_LABELS[s.section_key] || s.section_key}</span>
                {/* UNIT N: the last-edited age and the visibility state ride
                    every row, so a seasonal line cannot sit unnoticed. */}
                <SectionMeta updatedAt={s.updated_at} isVisible={s.is_visible === 1} sectionKey={s.section_key} />
              </div>
              <span className="text-xs text-gray-400">Position {s.sort_order}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Title</label>
                <input type="text" value={s.title} onChange={e => updateSection(i, { title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
              {s.content?.subtitle !== undefined && s.section_key !== 'trending' && (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Subtitle</label>
                  <input type="text" value={s.content?.subtitle || ''} onChange={e => updateSection(i, { content: { ...s.content, subtitle: e.target.value } })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                </div>
              )}
              {s.section_key === 'trending' && (
                <div>
                  {/* UNIT O: the owner supplies the two subtitle strings here —
                      the site renders NO subtitle while they are unset. The
                      evidence line shows only when real click data backs it. */}
                  <label className="text-xs text-gray-500 mb-1 block">
                    Neutral subtitle (shown when no click data backs a popularity claim)
                  </label>
                  <input type="text" value={s.content?.subtitle_neutral || ''} onChange={e => updateSection(i, { content: { ...s.content, subtitle_neutral: e.target.value } })}
                    placeholder="Owner: supply the neutral line — left empty, no subtitle renders"
                    className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                  <label className="text-xs text-gray-500 mb-1 mt-3 block">
                    Evidence subtitle (shown only when click data backs a popularity claim)
                  </label>
                  <input type="text" value={s.content?.subtitle || ''} onChange={e => updateSection(i, { content: { ...s.content, subtitle: e.target.value } })}
                    placeholder="Owner: supply the evidence line — left empty, no subtitle renders"
                    className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                </div>
              )}
              {s.content?.primary_cta !== undefined && (
                <>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Primary CTA</label>
                    <input type="text" value={s.content?.primary_cta || ''} onChange={e => updateSection(i, { content: { ...s.content, primary_cta: e.target.value } })}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Primary CTA Link</label>
                    <input type="text" value={s.content?.primary_cta_link || ''} onChange={e => updateSection(i, { content: { ...s.content, primary_cta_link: e.target.value } })}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                  </div>
                </>
              )}
              {s.content?.cta_text !== undefined && (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">CTA Text</label>
                  <input type="text" value={s.content?.cta_text || ''} onChange={e => updateSection(i, { content: { ...s.content, cta_text: e.target.value } })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
