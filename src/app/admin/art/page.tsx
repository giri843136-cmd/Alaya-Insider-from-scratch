'use client';

/**
 * /admin/art — the Art Studio.
 *
 * Why a separate page: the category editor's single "Image" field cannot
 * express what the storefront paints. A department has a WIDE banner (3:1)
 * above the page AND a tile used in cards; a subcategory has no banner at all.
 * Cramming those into one field is what produced banners that were really tile
 * crops, and tiles that were really banners.
 *
 * So each node gets explicit, named slots with the frame ratio and the export
 * size printed on them, plus a cropper that writes the exact pixels the slot
 * needs. Departments, categories and subcategories are all listed — every
 * level can carry art, even where the current layout only paints some of it.
 *
 * Nothing here invents data: an empty slot stays empty and the storefront
 * falls back to the tile image, exactly as it does today.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import ImageCropEditor from '@/components/admin/ImageCropEditor';

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  image_source?: string;
  banner_image?: string | null;
  banner_image_mobile?: string | null;
  banner_focus?: string | null;
  parent_id: string | null;
  sort_order: number;
  is_featured: number;
}

type Depth = 0 | 1 | 2;

const DEPTH_LABEL: Record<Depth, string> = {
  0: 'Department',
  1: 'Category',
  2: 'Subcategory',
};

const FOCUS_POINTS = ['0% 0%', '50% 0%', '100% 0%', '0% 50%', '50% 50%', '100% 50%', '0% 100%', '50% 100%', '100% 100%'];

export default function AdminArtStudio() {
  const [rows, setRows] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Category | null>(null);
  const [query, setQuery] = useState('');
  const [depthFilter, setDepthFilter] = useState<'all' | Depth>('all');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const { success, error: showError } = useToast();

  /**
   * WHICH BUILD IS THIS BROWSER RUNNING?
   *
   * Owner reported the same symptom twice after a merge. A merge to GitHub does
   * not change a running site — it has to be rebuilt and redeployed, and a
   * browser can hold an old JS bundle after that. Without a stamp there is no
   * way for either of us to tell "the fix is wrong" from "the fix is not here".
   * /api/admin/build reports the sha baked into the running build; this prints
   * it in the panel.
   */
  const [build, setBuild] = useState<{ sha?: string; builtAt?: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/admin/build')
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setBuild({ sha: data?.marker?.sha, builtAt: data?.marker?.builtAt });
      })
      .catch(() => { /* stamp is a nicety; never blocks the studio */ });
    return () => { cancelled = true; };
  }, []);

  // Load through promise callbacks, not a synchronous setState inside the
  // effect body — the React lint treats the latter as a render cascade.
  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/admin/categories?flat=true&admin=true')
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setRows((data.categories || []) as Category[]);
        setLoading(false);
      })
      .catch((e: any) => {
        if (cancelled) return;
        setLoading(false);
        showError(e?.message || 'Could not load categories');
      });
    return () => { cancelled = true; };
  }, [showError]);

  /* Paths and depths are derived from parent links, never from array order. */
  const meta = useMemo(() => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const depthOf = (row: Category): Depth => {
      let d = 0;
      let cur: Category | undefined = row;
      let guard = 0;
      while (cur?.parent_id && guard++ < 10) {
        cur = byId.get(cur.parent_id);
        d += 1;
      }
      return (Math.min(d, 2) as Depth);
    };
    const pathOf = (row: Category): string => {
      const parts: string[] = [];
      let cur: Category | undefined = row;
      let guard = 0;
      while (cur && guard++ < 10) {
        parts.unshift(cur.slug);
        cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
      }
      return parts.join(' / ');
    };
    return { depthOf, pathOf };
  }, [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => (depthFilter === 'all' ? true : meta.depthOf(r) === depthFilter))
      .filter((r) => (q ? r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q) : true))
      .sort((a, b) => meta.pathOf(a).localeCompare(meta.pathOf(b)));
  }, [rows, query, depthFilter, meta]);

  // Selecting copies the row into the draft. Doing it in the handler instead
  // of an effect keeps the draft in one place and "unsaved changes" honest.
  const selectNode = useCallback((row: Category) => {
    setSelectedId(row.id);
    setDraft({ ...row });
    setDirty(false);
  }, []);

  const patch = (p: Partial<Category>) => {
    setDraft((d) => (d ? { ...d, ...p } : d));
    setDirty(true);
  };

  /**
   * Persist ONE field the moment it changes.
   *
   * The owner's report — "we have already uploaded but it is not reflecting" —
   * was this: an upload wrote the bytes and the draft, but the row only
   * changed when Save art was pressed. Leave the page and the upload is gone
   * from the panel even though the media row exists. A slot that saves itself
   * cannot produce that state.
   */
  const saveField = async (field: keyof Category, value: string) => {
    if (!draft) return;
    const next = { ...draft, [field]: value } as Category;
    setDraft(next);
    setSaving(true);
    try {
      await writeAdmin(`/api/admin/categories/${draft.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...next, slug: next.slug }),
      });
      setRows((rs) => rs.map((r) => (r.id === draft.id ? next : r)));
      setDirty(false);
      success('Saved');
    } catch (e: any) {
      // Keep the draft visible so the owner can retry, but say it did not land.
      showError(e instanceof AdminWriteError ? `${e.error} — nothing was written` : (e?.message || 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      // The PUT is a full-row write; send the whole draft so no field the
      // studio does not own can be blanked by omission.
      await writeAdmin(`/api/admin/categories/${draft.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...draft, slug: draft.slug }),
      });
      setRows((rs) => rs.map((r) => (r.id === draft.id ? { ...draft } : r)));
      setDirty(false);
      success('Art saved');
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? `${e.error} — nothing was written` : (e?.message || 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  const depth = selectedId ? meta.depthOf(rows.find((r) => r.id === selectedId) as Category) : null;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-semibold text-gray-900">Art Studio</h1>
          <span
            className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 font-mono text-[10px] text-gray-500"
            data-testid="panel-build"
            title="The commit this panel was built from. If it is older than the fix you are waiting for, the site has not been redeployed yet."
          >
            panel build {build?.sha ? build.sha.slice(0, 7) : 'unknown'}
            {build?.builtAt ? ` · ${new Date(build.builtAt).toISOString().slice(0, 16).replace('T', ' ')}` : ''}
          </span>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-gray-500">
          Upload, crop and resize every image the storefront paints. Each slot prints
          the frame ratio and the exact pixels it exports, so an image cannot be
          saved at the wrong shape. Leave a slot empty and the page keeps its
          current fallback.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        {/* ---------------- node list ---------------- */}
        <aside className="rounded-xl border border-gray-200 bg-white">
          <div className="space-y-2 border-b border-gray-100 p-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or slug"
              className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-xs focus:border-accent focus:outline-none"
            />
            <div className="flex gap-1">
              {(['all', 0, 1, 2] as const).map((d) => (
                <button
                  key={String(d)}
                  type="button"
                  onClick={() => setDepthFilter(d)}
                  className={`flex-1 rounded-md px-2 py-1 text-[11px] ${
                    depthFilter === d ? 'bg-accent text-white' : 'border border-gray-200 text-gray-600 hover:border-gray-300'
                  }`}
                >
                  {d === 'all' ? 'All' : DEPTH_LABEL[d]}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[70vh] overflow-y-auto p-2">
            {loading && <p className="p-3 text-xs text-gray-400">Loading…</p>}
            {!loading && visible.length === 0 && <p className="p-3 text-xs text-gray-400">Nothing matches.</p>}
            <ul className="space-y-0.5">
              {visible.map((row) => {
                const d = meta.depthOf(row);
                const isSel = row.id === selectedId;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => selectNode(row)}
                      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs ${
                        isSel ? 'bg-accent/10 text-accent' : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          row.banner_image
                            ? 'bg-emerald-500'
                            : row.image
                              ? 'bg-amber-400'
                              : 'bg-gray-300'
                        }`}
                        title={
                          row.banner_image
                            ? 'Has its own banner'
                            : row.image
                              ? 'Inherits the tile image as its banner'
                              : 'No art at all'
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${d === 0 ? 'font-semibold' : ''}`}>{row.name}</span>
                        <span className="block truncate text-[10px] text-gray-400">
                          {DEPTH_LABEL[d]} · {meta.pathOf(row)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* ---------------- the studio ---------------- */}
        <section className="space-y-4">
          {!draft && (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-10 text-center">
              <p className="text-sm text-gray-500">Pick a department, category or subcategory on the left.</p>
            </div>
          )}

          {draft && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">{draft.name}</h2>
                  <p className="text-xs text-gray-500">
                    {depth !== null ? DEPTH_LABEL[depth] : ''} · <span className="font-mono">{meta.pathOf(draft)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {dirty && <span className="text-[11px] text-amber-600">Unsaved changes</span>}
                  <button
                    type="button"
                    onClick={save}
                    disabled={saving || !dirty}
                    className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                  >
                    {saving ? 'Saving…' : 'Save art'}
                  </button>
                </div>
              </div>

              {/* Banner */}
              <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/60 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-gray-800">Banner</h3>
                  <p className="text-[11px] text-gray-500">
                    The wide art above the page. {depth === 0
                      ? 'A department paints this instead of its tile image.'
                      : 'Stored on every level, so art can be prepared before a level starts painting one.'}{' '}
                    Any shape or size is accepted: by default it is fitted into the frame with the
                    whole picture visible, or cropped if you choose Fill.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <SlotPreview
                      url={draft.banner_image || ''}
                      fallbackUrl={draft.image || ''}
                      fallbackNote="Tile image — reference only, never painted on the banner"
                      aspect={3}
                      caption="Banner · 3:1 · 2400×800 · whole image"
                      onUseFallback={() => saveField('banner_image', draft.image || '')}
                      onClear={() => saveField('banner_image', '')}
                      onUrl={(url) => patch({ banner_image: url })}
                    />
                    <div className="mt-2">
                      <ImageCropEditor
                        label="Banner — 3:1"
                        defaultMode="fit"
                        hint="Frame the subject in the middle; the page's copy sits over the left third."
                        aspect={3}
                        outWidth={2400}
                        outHeight={800}
                        onUploaded={(url) => { void saveField('banner_image', url); }}
                        onError={showError}
                      />
                    </div>
                  </div>

                  <div>
                    <SlotPreview
                      url={draft.banner_image_mobile || ''}
                      fallbackUrl={draft.banner_image || draft.image || ''}
                      fallbackNote="Inherited from the wide banner"
                      aspect={16 / 9}
                      caption="Banner, phone · 16:9 · 1600×900 · whole image"
                      onUseFallback={() => saveField('banner_image_mobile', draft.banner_image || draft.image || '')}
                      onClear={() => saveField('banner_image_mobile', '')}
                      onUrl={(url) => patch({ banner_image_mobile: url })}
                    />
                    <div className="mt-2">
                      <ImageCropEditor
                        label="Banner, phone — 16:9"
                        defaultMode="fit"
                        hint="Optional. Phones get this instead of the wide banner; without it they crop the wide one."
                        aspect={16 / 9}
                        outWidth={1600}
                        outHeight={900}
                        onUploaded={(url) => { void saveField('banner_image_mobile', url); }}
                        onError={showError}
                      />
                    </div>
                  </div>
                </div>

                <FocusPicker
                  label="Banner focal point"
                  value={draft.banner_focus || ''}
                  onChange={(v) => patch({ banner_focus: v })}
                  hint="Only matters when the frame crops the art — pick the point that must stay visible."
                />
              </div>

              {/* Tile */}
              <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/60 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-gray-800">Tile</h3>
                  <p className="text-[11px] text-gray-500">
                    The card art used in grids, rails and department cards across every level.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <SlotPreview
                      url={draft.image || ''}
                      aspect={4 / 3}
                      caption="Tile · 4:3 · 1200×900 · whole image"
                      onClear={() => saveField('image', '')}
                      onUrl={(url) => patch({ image: url })}
                    />
                    <div className="mt-2">
                      <ImageCropEditor
                        label="Tile — 4:3"
                        defaultMode="fit"
                        aspect={4 / 3}
                        outWidth={1200}
                        outHeight={900}
                        onUploaded={(url) => { void saveField('image', url); }}
                        onError={showError}
                      />
                    </div>
                  </div>
                  <div className="rounded-lg border border-dashed border-gray-200 bg-white p-3 text-[11px] leading-relaxed text-gray-500">
                    <p className="font-medium text-gray-600">Why two slots?</p>
                    <p className="mt-1">
                      The banner is 3:1 and only exists at department level; the tile is 4:3 and
                      appears on every level. A picture cropped for one looks wrong in the other,
                      so the storefront reads the banner first and falls back to the tile when
                      none has been set.
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-gray-400">
                Uploading writes the row immediately, so a slot you filled is still
                filled when you come back. Pasting a URL or changing the focal point
                waits for <strong>Save art</strong>. Uploads land in the media library
                with the usual provenance rules.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SlotPreview({
  url, aspect, caption, onClear, onUrl,
  fallbackUrl, fallbackNote, onUseFallback,
}: {
  url: string;
  aspect: number;
  caption: string;
  onClear: () => void;
  onUrl: (url: string) => void;
  /** What the storefront paints while this slot is empty. */
  fallbackUrl?: string;
  fallbackNote?: string;
  onUseFallback?: () => void;
}) {
  const inherited = !url && !!fallbackUrl;
  const shown = url || fallbackUrl || '';

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-gray-600">{caption}</span>
        {url ? (
          <button type="button" onClick={onClear} className="text-[11px] text-red-500 hover:underline">
            Clear
          </button>
        ) : null}
      </div>
      <div
        className={`mt-1 overflow-hidden rounded-lg border bg-white ${
          inherited ? 'border-amber-300' : 'border-gray-200'
        }`}
        style={{ aspectRatio: `${aspect}` }}
      >
        {shown ? (
          <img
            src={shown}
            alt=""
            className={`h-full w-full object-cover ${inherited ? 'opacity-55' : ''}`}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-[11px] text-gray-400">
            Nothing here yet, and nothing to inherit
          </div>
        )}
      </div>

      {/* The slot is empty but the page still paints something. Say so — an
          empty slot that silently renders art elsewhere is how an owner
          concludes his uploads are not showing. */}
      {inherited && (
        <div className="mt-1 flex items-center justify-between gap-2 rounded-md bg-amber-50 px-2 py-1">
          <span className="text-[10px] text-amber-700">{fallbackNote || 'Inherited'}</span>
          {onUseFallback && (
            <button
              type="button"
              onClick={onUseFallback}
              className="text-[10px] font-medium text-amber-800 underline underline-offset-2 hover:text-amber-900"
            >
              Give this slot its own copy
            </button>
          )}
        </div>
      )}

      <input
        type="text"
        value={url}
        onChange={(e) => onUrl(e.target.value)}
        placeholder={inherited ? 'Inherited — paste a URL to override' : 'Or paste an image URL'}
        className="mt-2 w-full rounded-md border border-gray-200 px-2 py-1 text-[11px] focus:border-accent focus:outline-none"
      />
    </div>
  );
}

function FocusPicker({
  label, value, onChange, hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-gray-600">{label}</span>
        <span className="text-[10px] text-gray-400">{value || 'default 50% 30%'}</span>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <div className="grid grid-cols-3 gap-1">
          {FOCUS_POINTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange(p)}
              title={p}
              className={`h-5 w-5 rounded-sm border ${
                value === p ? 'border-accent bg-accent' : 'border-gray-300 bg-white hover:border-gray-400'
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => onChange('')}
          className="text-[11px] text-gray-500 hover:underline"
        >
          Reset to default
        </button>
      </div>
      {hint && <p className="mt-1 text-[10px] text-gray-400">{hint}</p>}
    </div>
  );
}
