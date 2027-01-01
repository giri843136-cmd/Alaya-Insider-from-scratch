'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import slugify from 'slugify';
import { ProvenanceBanner, IMAGE_SOURCES, IMAGE_SOURCE_LABELS } from '@/lib/image-provenance';
import { expandImageList, MAX_GALLERY_IMAGES } from '@/lib/product-gallery';
// The publish gate refuses a claim it cannot back; this is the one-click way
// to obey it without inventing a review (owner, 2026-11-30).
import { removeClaimsFromText } from '@/lib/seo-claims';
// UNIT AC3 (owner ruling, 2026-09-28): the soft-flag banner. The save always
// succeeds; the API answers claimFlags (stored claim sentences lacking basis)
// and the editor surfaces them as an amber advisory — naming field + sentence,
// nothing blocked, nothing rewritten.
import { ClaimFlagBanner, type ClaimFlag } from '@/lib/claim-flag';
// Department → category → subcategory (owner, 2026-12-01): the editor shows all
// three levels, and the reading/writing rules for the two stored columns live in
// that module, where they are tested.
import {
  childrenOf,
  composeTaxonomy,
  departments,
  splitTaxonomy,
  type TaxonomyTriple,
} from '@/lib/admin-product-taxonomy';

interface Props {
  productId?: string;
}

const defaultProduct = {
  name: '', slug: '', brand_id: '', category_id: '', subcategory_id: '', sku: '',
  current_price: 0, previous_price: '', currency: 'USD', rating: 0, review_count: 0,
  primary_image: '', gallery_images: [] as string[], image_alt: '', image_source: '', short_description: '', full_description: '',
  why_we_recommend: '', best_for: '', specifications: {} as Record<string, string>, benefits: [] as string[], pros: [] as string[], cons: [] as string[],
  buying_advice: '', tags: [] as string[], status: 'draft',
  is_featured: false, is_trending: false, is_editors_pick: false,
  affiliate_url: '', marketplace: '', affiliate_network: '', tracking_id: '', cta_text: 'Check Price',
  global_affiliate_url: '', global_affiliate_network: '', global_tracking_id: '', global_cta_label: 'Explore Global Options', global_store_label: '', global_market_scope: 'worldwide', global_active: true,
  india_affiliate_url: '', india_affiliate_network: '', india_tracking_id: '', india_cta_label: 'Explore India', india_store_label: '', india_active: true,
  us_affiliate_url: '',
  seo_title: '', seo_description: '', canonical_url: '', focus_keyword: '',
  test_period: '', test_method: '', reviewer_name: '', reviewer_date: '', verdict: '',
};

export default function ProductEditor({ productId }: Props) {
  const [form, setForm] = useState(defaultProduct);
  /**
   * STALE-TAB TOKEN — the `updated_at` this form was loaded from or last saved
   * with. Sent with every save, so the server can refuse an overwrite of a
   * newer version instead of silently reverting it (src/lib/concurrency.ts).
   */
  const [versionToken, setVersionToken] = useState<string | null>(null);
  const [categories, setCategories] = useState<any[]>([]);
  /**
   * The three dropdowns. `null` until he changes one: while it is null the
   * selects follow whatever the row already stores, so a product loaded from the
   * database always shows its own department / category / subcategory without a
   * second round trip.
   */
  const [taxonomyDraft, setTaxonomyDraft] = useState<TaxonomyTriple | null>(null);
  const [brands, setBrands] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  // Step 4 (2026-09-21): success toasts auto-dismiss quietly; FAILURE toasts
  // persist until dismissed, survive navigation, and name the field/cause.
  const { success: showSuccess, error: showError } = useToast();
  const [activeTab, setActiveTab] = useState('basic');
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishErrors, setPublishErrors] = useState<string[]>([]);
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const deadline = setTimeout(() => controller.abort(), 30000);
    const read = async (url: string, label: string) => {
      const response = await adminFetch(url, {signal:controller.signal});
      if (!response.ok) throw new Error(`Could not load ${label} (HTTP ${response.status}).`);
      return response.json();
    };
    Promise.all([
      read('/api/admin/categories?flat=true&admin=true&options=1','categories'),
      read('/api/admin/brands?options=1','brands'),
      productId ? read(`/api/admin/products/${encodeURIComponent(productId)}`,'the product') : Promise.resolve(null),
    ]).then(([categoryData,brandData,d]) => {
          if (!active) return;
          if (!Array.isArray(categoryData?.categories) || !Array.isArray(brandData?.brands)) {
            throw new Error('The category or brand list could not be loaded.');
          }
          setCategories(categoryData.categories);
          setBrands(brandData.brands);
          if (productId) {
            if (!d?.product || d.product.id !== productId) {
              throw new Error('The requested product was not returned. No changes can be saved.');
            }
            const p = d.product;
            // The version this form was built from — echoed on save so a
            // second tab cannot silently overwrite a newer save.
            setVersionToken(p.updated_at || null);
            setTaxonomyDraft(null); // the selects follow the row that was just loaded
            setForm({
              name: p.name || '', slug: p.slug || '',
              brand_id: p.brand_id || '', category_id: p.category_id || '',
              subcategory_id: p.subcategory_id || '', sku: p.sku || '',
              current_price: p.current_price || 0, previous_price: p.previous_price || '',
              currency: p.currency || 'USD', rating: p.rating || 0, review_count: p.review_count || 0,
              primary_image: p.primary_image || '',
              // GET parses gallery_images to an array; older rows may still
              // carry a JSON string, or one string holding several addresses
              // (the "4 images, 2 shown" defect). expandImageList reads every
              // one of those shapes, so the editor counts the images the page
              // actually shows.
              gallery_images: expandImageList(p.gallery_images).slice(0, MAX_GALLERY_IMAGES),
              image_alt: p.image_alt || '',
              image_source: p.image_source || '',
              short_description: p.short_description || '', full_description: p.full_description || '',
              why_we_recommend: p.why_we_recommend || '', best_for: p.best_for || '',
              specifications: (p.specifications && typeof p.specifications === 'object' && !Array.isArray(p.specifications)) ? p.specifications : {},
              benefits: p.benefits || [], pros: p.pros || [], cons: p.cons || [],
              buying_advice: p.buying_advice || '', tags: p.tags || [],
              status: p.status || 'draft', is_featured: !!p.is_featured,
              is_trending: !!p.is_trending, is_editors_pick: !!p.is_editors_pick,
              affiliate_url: p.affiliate_url || '', marketplace: p.marketplace || '',
              global_affiliate_url: p.global_affiliate_url || '', global_affiliate_network: p.global_affiliate_network || '',
              global_tracking_id: p.global_tracking_id || '', global_cta_label: p.global_cta_label || 'Explore Global Options', global_store_label: p.global_store_label || '', global_market_scope: p.global_market_scope || 'worldwide', global_active: !!p.global_active,
              india_affiliate_url: p.india_affiliate_url || '', india_affiliate_network: p.india_affiliate_network || '',
              india_tracking_id: p.india_tracking_id || '', india_cta_label: p.india_cta_label || 'Explore India', india_store_label: p.india_store_label || '', india_active: !!p.india_active,
              us_affiliate_url: p.us_affiliate_url || '',
              affiliate_network: p.affiliate_network || '', tracking_id: p.tracking_id || '',
              cta_text: p.cta_text || 'Check Price',
              seo_title: p.seo_title || '', seo_description: p.seo_description || '',
              canonical_url: p.canonical_url || '', focus_keyword: p.focus_keyword || '',
              // UNIT R: the five review-basis fields (claim gate on descriptions)
              test_period: p.test_period || '', test_method: p.test_method || '',
              reviewer_name: p.reviewer_name || '', reviewer_date: p.reviewer_date || '',
              verdict: p.verdict || '',
            });
          }
        }).catch((error:unknown) => {
          if (!active) return;
          setLoadError(controller.signal.aborted
            ? 'The product editor request timed out. Retry once the server is available.'
            : error instanceof Error ? error.message : 'Could not load the product editor.');
        }).finally(() => {
          clearTimeout(deadline);
          if (active) setLoading(false);
        });
    return () => { active=false; clearTimeout(deadline); controller.abort(); };
  }, [productId,loadAttempt]);

  // ── Taxonomy: three levels, three dropdowns ──────────────────────────────
  // What the row stores, read back into the three dropdowns; overridden by his
  // own choices once he touches one.
  const storedTriple: TaxonomyTriple = splitTaxonomy(form.category_id, form.subcategory_id, categories);
  const triple: TaxonomyTriple = taxonomyDraft ?? storedTriple;
  // Level 1 as the plan lists it, plus whatever this row already stores — a
  // legacy row can sit under a node that was later parked, and its department
  // must still show as chosen rather than as a blank select.
  const departmentOptions = departments(categories);
  const nodeName = (id: string) => categories.find((c: any) => c.id === id)?.name || '';
  /** Keep a value that is not among the children (a legacy row) selectable. */
  const withCurrent = (options: any[], currentId: string, fallbackName: string) => {
    if (!currentId || options.some((o: any) => o.id === currentId)) return options;
    return [{ id: currentId, name: fallbackName || 'Current selection' }, ...options];
  };
  const departmentChoices = withCurrent(departmentOptions, triple.department, nodeName(triple.department));
  const categoryOptions = withCurrent(
    childrenOf(categories, triple.department),
    triple.category,
    nodeName(triple.category),
  );
  const subcategoryOptions = withCurrent(
    childrenOf(categories, triple.category),
    triple.subcategory,
    nodeName(triple.subcategory),
  );
  const setLevel = (level: keyof TaxonomyTriple, value: string) => {
    setTaxonomyDraft(() => {
      // Choosing a higher level clears the levels under it: a subcategory from
      // the old branch must never survive a department change.
      if (level === 'department') return { department: value, category: '', subcategory: '' };
      if (level === 'category') return { department: triple.department, category: value, subcategory: '' };
      return { department: triple.department, category: triple.category, subcategory: value };
    });
  };

  // Failure surfaces — persistent until dismissed (step 4 ruling):
  const showToastError = (msg: string) => showError(msg);
  // UNIT AC3: advisory flags from the last save (null until the first save).
  const [claimFlags, setClaimFlags] = useState<ClaimFlag[] | null>(null);

  const handleSave = async (overrideStatus?: string) => {
    if (!form.name) { showToastError('Product name is required'); return; }
    setSaving(true);

    const slug = form.slug || slugify(form.name, { lower: true, strict: true });
    const status = overrideStatus || form.status;
    // Blank spec rows (a label with no value, or vice versa) never leave the
    // browser — the product page renders this as a table and an empty row is
    // worse than no row.
    const specifications = Object.fromEntries(
      Object.entries(form.specifications || {}).filter(([k, v]) => String(k).trim() !== '' && String(v).trim() !== '')
    );
    // The two stored columns are computed from the three dropdowns. An untouched
    // pair is written back verbatim (composeTaxonomy), so opening an old product
    // and saving it cannot re-home it by accident.
    const taxonomy = composeTaxonomy(triple, categories, {
      category_id: form.category_id,
      subcategory_id: form.subcategory_id,
    });
    const body = {
      ...form,
      slug,
      status,
      specifications,
      category_id: taxonomy.category_id,
      subcategory_id: taxonomy.subcategory_id,
      previous_price: form.previous_price || null,
      // Stale-tab token: the version this form was loaded from (or last saved).
      expected_updated_at: versionToken,
    };

    try {
      const url = productId ? `/api/admin/products/${productId}` : '/api/admin/products';
      const method = productId ? 'PUT' : 'POST';
      const data = await writeAdmin(url, { method, body: JSON.stringify(body) });

      // UNIT AC3: capture the advisory flags (save already succeeded — the
      // banner is informational and never gates this flow).
      // Reconcile with what the server actually persisted — never with what we
      // hoped it persisted. The returned version becomes the next token, so
      // repeated saves from this tab stay valid while a stale tab does not.
      if (typeof data?.updated_at === 'string' && data.updated_at) {
        setVersionToken(data.updated_at);
      }
      setClaimFlags(Array.isArray(data?.claimFlags) ? data.claimFlags : []);
      setForm(f => ({
        ...f,
        status,
        category_id: taxonomy.category_id,
        subcategory_id: taxonomy.subcategory_id,
      }));
      setTaxonomyDraft(null);
      if (status === 'published' && form.status !== 'published') {
        showSuccess('Product published ✓');
      } else {
        showSuccess(productId ? 'Product saved' : 'Product created');
      }
      setShowPublishModal(false);
      if (!productId && data?.id) {
        router.push(`/admin/products/${data.id}`);
      }
    } catch (e: any) {
      if (e instanceof AdminWriteError) {
        if (e.status === 422 && e.data?.blockers) {
          // Publish validation failed
          setPublishErrors(e.data.blockers);
          setShowPublishModal(true);
          showToastError('Cannot publish — missing required fields');
        } else if (e.status === 401) {
          showToastError('Session expired — please sign in again');
        } else if (e.data?.field_errors && Object.keys(e.data.field_errors).length > 0) {
          // WAVE 0.5: server-validated, per-field messages — show the first one
          // directly; every message is human-readable and names its field.
          const firstMessage = Object.values(e.data.field_errors)[0] as string;
          showToastError(firstMessage);
          console.warn('Field validation errors:', e.data.field_errors);
        } else {
          showToastError(e.error || 'Save failed — please try again');
        }
      } else {
        showToastError('Unable to save — check your connection');
      }
    }
    setSaving(false);
  };

  /**
   * "Remove the claim from that field", as a button (owner, 2026-11-30).
   *
   * The publish gate's remedy used to be "fill test_period, test_method,
   * reviewer_name, reviewer_date" — i.e. invent a review, or hand-edit the
   * cell. His meta description said "…pyjama set review: 95% rayon…": the claim
   * is a section label, and what it needs is to stop being one. A claim word
   * before a colon becomes "details"; a sentence that claims our experience goes
   * whole. Nothing is invented, the result stays in the form for him to read,
   * and the product is NOT saved or published by this button — he presses
   * Publish himself.
   */
  const claimFields = [
    { key: 'short_description', label: 'Description', tab: 'editorial' },
    { key: 'seo_description', label: 'Meta description', tab: 'seo' },
    { key: 'why_we_recommend', label: 'Why we recommend it', tab: 'editorial' },
  ] as const;

  const handleRemoveClaim = () => {
    const next: any = { ...form };
    const changed: string[] = [];
    const emptied: string[] = [];
    for (const field of claimFields) {
      const result = removeClaimsFromText(String(next[field.key] || ''));
      if (result.removed.length === 0) continue;
      if (!result.text.trim()) {
        emptied.push(field.label);
        continue;
      }
      next[field.key] = result.text;
      changed.push(`${field.label}: removed "${result.removed.join('", "').slice(0, 160)}"`);
    }
    if (changed.length > 0) {
      setForm(next);
      setPublishErrors([]);
      setShowPublishModal(false);
      setActiveTab('editorial');
      showSuccess(`Claim removed — read it, then press Publish. ${changed.join(' · ')}`);
    }
    if (emptied.length > 0) {
      showToastError(
        `${emptied.join(', ')} is nothing but a claim — write what the product IS in that field, then publish.`,
      );
    }
  };

  const handlePublishClick = () => {
    // Client-side pre-check before sending to server
    const blockers: string[] = [];
    if (!form.name?.trim()) blockers.push('Product name is required');
    if (!form.primary_image) blockers.push('Primary image is required');
    if (!triple.department) blockers.push('Department is required');
    if (!triple.category) blockers.push('Category is required');
    if (!form.brand_id) blockers.push('Brand is required');
    if (!form.short_description) blockers.push('Description is required');
    if (!form.why_we_recommend) blockers.push('Why We Recommend It is required');
    if (!form.seo_title) blockers.push('SEO title is required');
    if (!form.seo_description) blockers.push('Meta description is required');
    const hasGlobal = form.global_active && form.global_affiliate_url;
    const hasIndia = form.india_active && form.india_affiliate_url;
    if (!hasGlobal && !hasIndia) blockers.push('At least one affiliate destination is required');

    setPublishErrors(blockers);
    setShowPublishModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const data = await writeAdmin('/api/admin/upload', { method: 'POST', body: fd });
      setForm(f => ({ ...f, primary_image: data.url, image_source: data.source || f.image_source }));
      showSuccess('Image uploaded');
    } catch (e: any) {
      showToastError(e instanceof AdminWriteError ? e.error : 'Upload failed');
    }
    e.target.value = ''; // allow re-picking the same file
  };

  /**
   * GALLERY — several images at once (owner report, 2026-11-26: "why i cant
   * able to upload multiple product images at once").
   *
   * The editor had no gallery control at all: one file input, writing
   * primary_image, and nothing that could ever populate gallery_images. The
   * upload endpoint takes ONE file per request, so this uploads them
   * sequentially and appends each result — order preserved, one failure never
   * discards the ones that already landed.
   */
  const [galleryBusy, setGalleryBusy] = useState<{ done: number; total: number } | null>(null);

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setGalleryBusy({ done: 0, total: files.length });
    const uploaded: string[] = [];
    const failed: string[] = [];
    let firstSource = '';
    for (let i = 0; i < files.length; i++) {
      const fd = new FormData();
      fd.append('file', files[i]);
      try {
        const data = await writeAdmin('/api/admin/upload', { method: 'POST', body: fd });
        if (data?.url) {
          uploaded.push(data.url);
          if (!firstSource && data.source) firstSource = data.source;
        }
      } catch (err: any) {
        failed.push(`${files[i].name}: ${err instanceof AdminWriteError ? err.error : 'upload failed'}`);
      }
      setGalleryBusy({ done: i + 1, total: files.length });
    }
    setForm(f => ({
      ...f,
      gallery_images: [...f.gallery_images, ...uploaded],
      // A first-ever upload also seeds the primary image, so a product is never
      // left with a gallery and no main picture.
      primary_image: f.primary_image || uploaded[0] || '',
      image_source: f.image_source || firstSource,
    }));
    setGalleryBusy(null);
    e.target.value = '';
    if (uploaded.length) showSuccess(`${uploaded.length} image${uploaded.length === 1 ? '' : 's'} added to the gallery`);
    if (failed.length) showToastError(`Could not upload ${failed.length}: ${failed.join(' · ')}`);
  };

  const removeGalleryImage = (url: string) =>
    setForm(f => ({ ...f, gallery_images: f.gallery_images.filter(u => u !== url) }));

  const makePrimary = (url: string) =>
    setForm(f => ({
      ...f,
      primary_image: url,
      // Keep the new primary out of the gallery so it is not rendered twice.
      gallery_images: f.primary_image && !f.gallery_images.includes(f.primary_image)
        ? [f.primary_image, ...f.gallery_images.filter(u => u !== url)]
        : f.gallery_images.filter(u => u !== url),
    }));

  const moveGalleryImage = (url: string, delta: number) =>
    setForm(f => {
      const list = [...f.gallery_images];
      const i = list.indexOf(url);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= list.length) return f;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...f, gallery_images: list };
    });

  const updateList = (field: 'benefits' | 'pros' | 'cons' | 'tags', index: number, value: string) => {
    setForm(f => ({ ...f, [field]: f[field].map((item: string, i: number) => i === index ? value : item) }));
  };
  const addToList = (field: 'benefits' | 'pros' | 'cons' | 'tags') => {
    setForm(f => ({ ...f, [field]: [...f[field], ''] }));
  };
  const removeFromList = (field: 'benefits' | 'pros' | 'cons' | 'tags', index: number) => {
    setForm(f => ({ ...f, [field]: f[field].filter((_: string, i: number) => i !== index) }));
  };

  // Spec sheet rows are a key/value map in the DB and on the product page. The
  // editor keeps them as pairs so the operator can rename a key in place; an
  // emptied key or value row is dropped on save rather than stored blank.
  const specRows = Object.entries(form.specifications || {});

  const tabs = [
    { id: 'basic', label: 'Basic' },
    { id: 'editorial', label: 'Editorial' },
    { id: 'affiliate', label: 'Affiliate' },
    { id: 'seo', label: 'SEO' },
    { id: 'media', label: 'Media' },
  ];

  if (loading) return <div className="text-gray-400 text-sm">Loading product...</div>;
  if (loadError) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700 text-sm">
    <p className="font-medium">{loadError}</p>
    <p className="mt-2">No product edits have been submitted. Retry loading the original record.</p>
    <button type="button" className="mt-3 rounded border border-red-300 px-3 py-2 font-medium" onClick={()=>{setLoading(true);setLoadError('');setLoadAttempt(n=>n+1);}}>Retry product editor</button>
  </div>;

  // Publish checklist
  const missingFields: string[] = [];
  if (!form.name) missingFields.push('Product name');
  if (!form.short_description) missingFields.push('Description');
  if (!triple.department) missingFields.push('Department');
  if (!triple.category) missingFields.push('Category');
  if (!form.seo_title) missingFields.push('SEO title');
  if (!form.seo_description) missingFields.push('Meta description');

  return (
    <div>
      {/* UNIT AC3: amber advisory for stored claim sentences lacking basis —
          renders nothing until a save returns flags. */}
      {claimFlags && <ClaimFlagBanner flags={claimFlags} />}

      {/* Publishing header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-gray-800">
            {productId ? 'Edit Product' : 'New Product'}
          </h1>
          <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider ${
            form.status === 'published' ? 'bg-green-50 text-green-700 border border-green-200' :
            form.status === 'in_review' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
            form.status === 'ready' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
            form.status === 'archived' ? 'bg-gray-100 text-gray-500 border border-gray-200' :
            'bg-amber-50 text-amber-700 border border-amber-200'
          }`}>
            {form.status === 'in_review' ? 'In Review' : form.status === 'ready' ? 'Ready' : form.status}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Status workflow buttons */}
          {form.status !== 'published' && (
            <>
              <button onClick={() => handleSave()} disabled={saving}
                className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-gray-300 transition-colors disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Draft'}
              </button>
              {productId && (
                <a href={`/product/${form.slug || slugify(form.name || '', { lower: true, strict: true })}`}
                  target="_blank" rel="noopener noreferrer"
                  className="px-4 py-2 border border-gray-200 text-gray-500 text-sm rounded-md hover:border-gray-300 transition-colors inline-flex items-center gap-1.5">
                  Preview
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/></svg>
                </a>
              )}
              <button onClick={handlePublishClick} disabled={saving}
                className="px-5 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors disabled:opacity-50">
                Publish
              </button>
            </>
          )}
          {form.status === 'published' && (
            <>
              <button onClick={() => handleSave()} disabled={saving}
                className="px-5 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors disabled:opacity-50">
                {saving ? 'Saving...' : 'Update'}
              </button>
              <button onClick={() => handleSave('draft')} disabled={saving}
                className="px-4 py-2 border border-gray-200 text-gray-500 text-sm rounded-md hover:border-amber-300 hover:text-amber-600 transition-colors disabled:opacity-50">
                Unpublish
              </button>
              <button onClick={() => handleSave('archived')} disabled={saving}
                className="px-4 py-2 border border-gray-200 text-gray-400 text-sm rounded-md hover:border-red-200 hover:text-red-500 transition-colors disabled:opacity-50">
                Archive
              </button>
            </>
          )}
          {form.status === 'archived' && (
            <button onClick={() => handleSave('draft')} disabled={saving}
              className="px-4 py-2 border border-gray-200 text-gray-500 text-sm rounded-md hover:border-accent transition-colors disabled:opacity-50">
              Restore to Draft
            </button>
          )}
        </div>
      </div>

      {/* UNIT J: provenance is visible at the top of EVERY editor session —
          impossible to miss, never behind the Media tab. */}
      <ProvenanceBanner imageSource={form.image_source} hasImage={!!form.primary_image} />

      {/* Publish readiness modal */}
      {showPublishModal && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md shadow-xl">
            {publishErrors.length === 0 ? (
              <>
                <h3 className="text-base font-semibold text-gray-800 mb-4">Ready to Publish?</h3>
                <div className="space-y-2 mb-5">
                  {[
                    ['Product information', !!form.name],
                    ['Brand', !!form.brand_id],
                    ['Department', !!triple.department],
                    ['Category', !!triple.category],
                    ['Primary image', !!form.primary_image],
                    ['Affiliate destination', !!(form.global_active && form.global_affiliate_url) || !!(form.india_active && form.india_affiliate_url)],
                    ['Description', !!form.short_description],
                    ['Recommendation', !!form.why_we_recommend],
                    ['SEO title', !!form.seo_title],
                    ['Meta description', !!form.seo_description],
                  ].map(([label, ok]) => (
                    <div key={label as string} className="flex items-center gap-2 text-sm">
                      <span className={ok ? 'text-green-500' : 'text-red-400'}>{ok ? '✅' : '❌'}</span>
                      <span className={ok ? 'text-gray-700' : 'text-red-600'}>{label as string}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setShowPublishModal(false)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">Cancel</button>
                  <button onClick={() => handleSave('published')} disabled={saving}
                    className="px-5 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors disabled:opacity-50">
                    {saving ? 'Publishing...' : 'Publish Product'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-base font-semibold text-red-700 mb-4">Cannot Publish Yet</h3>
                <div className="space-y-2 mb-5">
                  {publishErrors.map((err, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <span className="text-red-400">❌</span>
                      <span className="text-red-600">{err}</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button onClick={() => setShowPublishModal(false)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">Close</button>
                  {/claim/i.test(publishErrors.join(' ')) && (
                    <button onClick={handleRemoveClaim}
                      className="px-4 py-2 border border-accent text-accent text-sm rounded-md hover:bg-accent/5 transition-colors">
                      Remove the claim for me
                    </button>
                  )}
                  <button onClick={() => {
                    // Land on the tab that owns the problem instead of "Basic",
                    // which holds none of the fields a claim is ever found in.
                    const saysMeta = publishErrors.some((e) => e.includes('seo_description'));
                    const saysDescription = publishErrors.some((e) => e.includes('short_description') || e.includes('why_we_recommend'));
                    setShowPublishModal(false);
                    setActiveTab(saysMeta && !saysDescription ? 'seo' : 'editorial');
                  }}
                    className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors">
                    Fix Now
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-100 overflow-x-auto">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 text-sm whitespace-nowrap border-b-2 transition-colors ${
              activeTab === t.id ? 'border-accent text-accent font-medium' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-gray-100 rounded-lg p-6">
        {/* Basic */}
        {activeTab === 'basic' && (
          <div className="space-y-5 max-w-2xl">
            <div>
              <label htmlFor="product-name" className="text-sm font-medium text-gray-700 mb-1 block">Product Name *</label>
              <input id="product-name" type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value, slug: f.slug || '' }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div>
              <label htmlFor="product-slug" className="text-sm font-medium text-gray-700 mb-1 block">Slug</label>
              <input id="product-slug" type="text" value={form.slug || slugify(form.name || '', { lower: true, strict: true })}
                onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm text-gray-500" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Brand</label>
                <select value={form.brand_id} onChange={e => setForm(f => ({ ...f, brand_id: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
                  <option value="">Select brand</option>
                  {brands.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div className="col-span-2 rounded-md border border-gray-100 bg-gray-50/60 p-3">
                {/* OWNER FIX, 2026-12-01: "i cant see the word department instead
                    its showing as Category ... i cant see orginal Subcategory."
                    Three levels, three dropdowns, each labelled with its own
                    level and listing only what sits under the level above it. */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="product-department" className="text-sm font-medium text-gray-700 mb-1 block">Department</label>
                    <select id="product-department" value={triple.department} onChange={e => setLevel('department', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
                      <option value="">Select department</option>
                      {departmentChoices.map((c: any) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="product-category" className="text-sm font-medium text-gray-700 mb-1 block">Category</label>
                    <select id="product-category" value={triple.category} onChange={e => setLevel('category', e.target.value)}
                      disabled={!triple.department}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white disabled:bg-gray-100 disabled:text-gray-400">
                      <option value="">{triple.department ? 'Select category' : 'Pick a department first'}</option>
                      {categoryOptions.map((c: any) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="product-subcategory" className="text-sm font-medium text-gray-700 mb-1 block">
                      Subcategory <span className="text-xs font-normal text-gray-400">(optional)</span>
                    </label>
                    <select id="product-subcategory" value={triple.subcategory} onChange={e => setLevel('subcategory', e.target.value)}
                      disabled={!triple.category}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white disabled:bg-gray-100 disabled:text-gray-400">
                      <option value="">{triple.category ? 'Select subcategory' : 'Pick a category first'}</option>
                      {subcategoryOptions.map((c: any) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                  {triple.subcategory
                    ? `Lists on all three pages: ${nodeName(triple.department)} › ${nodeName(triple.category)} › ${nodeName(triple.subcategory)}`
                    : triple.category
                      ? `Lists on the department and category pages: ${nodeName(triple.department)} › ${nodeName(triple.category)}`
                      : 'A product lists on its department page and its category page. The subcategory is the leaf level under the category.'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Current Price <span className="text-xs text-gray-400">(internal only — never rendered publicly)</span></label>
                <input type="number" step="0.01" value={form.current_price}
                  onChange={e => setForm(f => ({ ...f, current_price: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Previous Price</label>
                <input type="number" step="0.01" value={form.previous_price}
                  onChange={e => setForm(f => ({ ...f, previous_price: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">SKU</label>
                <input type="text" value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Rating</label>
                <input type="number" step="0.1" min="0" max="5" value={form.rating}
                  onChange={e => setForm(f => ({ ...f, rating: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Review Count</label>
                <input type="number" value={form.review_count}
                  onChange={e => setForm(f => ({ ...f, review_count: parseInt(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
            </div>
            <div className="flex gap-6">
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={form.is_featured} onChange={e => setForm(f => ({ ...f, is_featured: e.target.checked }))} />
                Featured
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={form.is_trending} onChange={e => setForm(f => ({ ...f, is_trending: e.target.checked }))} />
                Trending
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={form.is_editors_pick} onChange={e => setForm(f => ({ ...f, is_editors_pick: e.target.checked }))} />
                Editor&apos;s Pick
              </label>
            </div>
          </div>
        )}

        {/* Editorial */}
        {activeTab === 'editorial' && (
          <div className="space-y-5 max-w-2xl">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Short Description</label>
              <textarea rows={3} value={form.short_description}
                onChange={e => setForm(f => ({ ...f, short_description: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Why We Recommend</label>
              <textarea rows={3} value={form.why_we_recommend}
                onChange={e => setForm(f => ({ ...f, why_we_recommend: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Best For</label>
              <input type="text" value={form.best_for} onChange={e => setForm(f => ({ ...f, best_for: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Key Benefits</label>
              {form.benefits.map((b: string, i: number) => (
                <div key={i} className="flex gap-2 mb-2">
                  <input type="text" value={b} onChange={e => updateList('benefits', i, e.target.value)}
                    className="flex-1 px-3 py-1.5 border border-gray-200 rounded-md text-sm" />
                  <button onClick={() => removeFromList('benefits', i)} className="text-red-400 text-xs px-2">✕</button>
                </div>
              ))}
              <button onClick={() => addToList('benefits')} className="text-xs text-accent hover:underline">+ Add benefit</button>
            </div>
            <div className="md:col-span-2">
              <label className="text-sm font-medium text-gray-700 mb-1 block">Specifications</label>
              {specRows.map(([k, v], i) => (
                <div key={i} className="flex gap-2 mb-2">
                  <input type="text" value={k} placeholder="Label (e.g. Material)"
                    onChange={e => setForm(f => {
                      const pairs = Object.entries(f.specifications || {});
                      pairs[i] = [e.target.value, pairs[i][1]];
                      return { ...f, specifications: Object.fromEntries(pairs) };
                    })}
                    className="w-1/3 px-3 py-1.5 border border-gray-200 rounded-md text-sm" />
                  <input type="text" value={v} placeholder="Value (e.g. Stainless steel)"
                    onChange={e => setForm(f => {
                      const pairs = Object.entries(f.specifications || {});
                      pairs[i] = [pairs[i][0], e.target.value];
                      return { ...f, specifications: Object.fromEntries(pairs) };
                    })}
                    className="flex-1 px-3 py-1.5 border border-gray-200 rounded-md text-sm" />
                  <button onClick={() => setForm(f => {
                    const pairs = Object.entries(f.specifications || {}).filter((_, j) => j !== i);
                    return { ...f, specifications: Object.fromEntries(pairs) };
                  })} className="text-red-400 text-xs px-2">✕</button>
                </div>
              ))}
              <button onClick={() => setForm(f => {
                const pairs = Object.entries(f.specifications || {});
                if (pairs.length >= 20) return f;
                return { ...f, specifications: Object.fromEntries([...pairs, ['', '']]) };
              })} className="text-xs text-accent hover:underline">+ Add specification</button>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Pros</label>
              {form.pros.map((p: string, i: number) => (
                <div key={i} className="flex gap-2 mb-2">
                  <input type="text" value={p} onChange={e => updateList('pros', i, e.target.value)}
                    className="flex-1 px-3 py-1.5 border border-gray-200 rounded-md text-sm" />
                  <button onClick={() => removeFromList('pros', i)} className="text-red-400 text-xs px-2">✕</button>
                </div>
              ))}
              <button onClick={() => addToList('pros')} className="text-xs text-accent hover:underline">+ Add pro</button>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Cons</label>
              {form.cons.map((c: string, i: number) => (
                <div key={i} className="flex gap-2 mb-2">
                  <input type="text" value={c} onChange={e => updateList('cons', i, e.target.value)}
                    className="flex-1 px-3 py-1.5 border border-gray-200 rounded-md text-sm" />
                  <button onClick={() => removeFromList('cons', i)} className="text-red-400 text-xs px-2">✕</button>
                </div>
              ))}
              <button onClick={() => addToList('cons')} className="text-xs text-accent hover:underline">+ Add con</button>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Buying Advice</label>
              <textarea rows={3} value={form.buying_advice}
                onChange={e => setForm(f => ({ ...f, buying_advice: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            {/* UNIT R: the five review-basis fields — the SAME gate the article
                editor uses. A description that makes an experience claim
                ("honest recommendation", "we have tested", "the best") cannot
                be PUBLISHED until these are filled; drafts pass freely. */}
            <div className="border-t border-gray-100 pt-4">
              <p className="text-xs font-medium text-gray-500 mb-3">Review basis (required to publish a description that makes an experience claim — e.g. &quot;honest recommendation&quot;, &quot;we have tested&quot;, &quot;the best&quot;)</p>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs text-gray-500 mb-1 block">Test period</label>
                  <input type="text" value={form.test_period || ''} onChange={e => setForm(f => ({ ...f, test_period: e.target.value }))}
                    placeholder="e.g. three months" className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
                <div><label className="text-xs text-gray-500 mb-1 block">Reviewer name</label>
                  <input type="text" value={form.reviewer_name || ''} onChange={e => setForm(f => ({ ...f, reviewer_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
                <div><label className="text-xs text-gray-500 mb-1 block">Reviewer date</label>
                  <input type="text" value={form.reviewer_date || ''} onChange={e => setForm(f => ({ ...f, reviewer_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
              </div>
              <div className="mt-3"><label className="text-xs text-gray-500 mb-1 block">Test method</label>
                <textarea rows={2} value={form.test_method || ''} onChange={e => setForm(f => ({ ...f, test_method: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
              <div className="mt-3"><label className="text-xs text-gray-500 mb-1 block">Verdict</label>
                <textarea rows={2} value={form.verdict || ''} onChange={e => setForm(f => ({ ...f, verdict: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Full Description (HTML)</label>
              <textarea rows={8} value={form.full_description}
                onChange={e => setForm(f => ({ ...f, full_description: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm font-mono" />
            </div>
          </div>
        )}

        {/* Affiliate */}
        {activeTab === 'affiliate' && (
          <div className="space-y-6 max-w-2xl">
            {/* Global Destination */}
            <div className="border border-gray-100 rounded-lg p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-700">🌍 Global Shopping</h3>
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={form.global_active !== false} onChange={e => setForm(f => ({ ...f, global_active: e.target.checked }))} /> Active
                </label>
                <label className="block text-xs font-medium mt-2">Verified merchant service area
                  <select value={form.global_market_scope} onChange={e=>setForm(f=>({...f,global_market_scope:e.target.value}))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm">
                    <option value="worldwide">Existing Global / worldwide routing</option>
                    <option value="us_only">United States only (draft staging)</option>
                  </select>
                </label>
                {form.global_market_scope==='us_only'&&<p className="text-xs text-amber-700">Keep this merchant in draft. Set USD, use only the Global merchant link, and turn India off. Regional publication is not enabled yet.</p>}
              </div>
              <div className="space-y-3">
                <div><label className="text-xs font-medium text-gray-500 mb-1 block">Global Affiliate URL</label>
                  <input type="url" value={form.global_affiliate_url || ''} onChange={e => setForm(f => ({ ...f, global_affiliate_url: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="text-xs font-medium text-gray-500 mb-1 block">Network</label>
                    <input type="text" value={form.global_affiliate_network || ''} onChange={e => setForm(f => ({ ...f, global_affiliate_network: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="Amazon Associates" /></div>
                  <div><label className="text-xs font-medium text-gray-500 mb-1 block">Tracking ID</label>
                    <input type="text" value={form.global_tracking_id || ''} onChange={e => setForm(f => ({ ...f, global_tracking_id: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">Store name (shown on the buy button)</label>
                  <input type="text" value={form.global_store_label || ''} onChange={e => setForm(f => ({ ...f, global_store_label: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="amazon.com" />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Leave empty and the panel names the shop itself: the marketplace the URL points at, or
                    <strong> amazon.com</strong> when you use an Amazon short link (link.amazon / amzn.to), which does not say which store it opens.
                    Type a name only when this link goes somewhere else — it is shown to shoppers exactly as written.
                  </p>
                </div>
                <div><label className="text-xs font-medium text-gray-500 mb-1 block">CTA Label</label>
                  <input type="text" value={form.global_cta_label || ''} onChange={e => setForm(f => ({ ...f, global_cta_label: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="Explore Global Options" /></div>
              </div>
            </div>

            {/* US Destination (amazon.com) */}
            <div className="border border-gray-100 rounded-lg p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-700">🇺🇸 US Shopping (amazon.com)</h3>
                <span className="text-[11px] text-gray-400">Optional — powers US store prices ($) for US visitors. Leave empty to keep US visitors on the .in link.</span>
              </div>
              <div className="space-y-3">
                <div><label className="text-xs font-medium text-gray-500 mb-1 block">US Affiliate URL (amazon.com)</label>
                  <input type="url" value={form.us_affiliate_url || ''} onChange={e => setForm(f => ({ ...f, us_affiliate_url: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="https://www.amazon.com/dp/B0XXXXXXXX?tag=alayainsider-20" /></div>
                <p className="text-[11px] text-gray-400">The ASIN is extracted from this URL automatically. Products without a US URL never serve US prices.</p>
              </div>
            </div>

            {/* India Destination */}
            <div className="border border-gray-100 rounded-lg p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-700">🇮🇳 India Shopping</h3>
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={form.india_active !== false} onChange={e => setForm(f => ({ ...f, india_active: e.target.checked }))} /> Active
                </label>
              </div>
              <div className="space-y-3">
                <div><label className="text-xs font-medium text-gray-500 mb-1 block">India Affiliate URL</label>
                  <input type="url" value={form.india_affiliate_url || ''} onChange={e => setForm(f => ({ ...f, india_affiliate_url: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="text-xs font-medium text-gray-500 mb-1 block">Network</label>
                    <input type="text" value={form.india_affiliate_network || ''} onChange={e => setForm(f => ({ ...f, india_affiliate_network: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="Amazon Associates" /></div>
                  <div><label className="text-xs font-medium text-gray-500 mb-1 block">Tracking ID</label>
                    <input type="text" value={form.india_tracking_id || ''} onChange={e => setForm(f => ({ ...f, india_tracking_id: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">Store name (shown on the buy button)</label>
                  <input type="text" value={form.india_store_label || ''} onChange={e => setForm(f => ({ ...f, india_store_label: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="amazon.in" />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Leave empty and the panel names the shop itself — here that is <strong>amazon.in</strong>, including for an
                    Amazon short link. Type a name only when this link goes somewhere else.
                  </p>
                </div>
                <div><label className="text-xs font-medium text-gray-500 mb-1 block">CTA Label</label>
                  <input type="text" value={form.india_cta_label || ''} onChange={e => setForm(f => ({ ...f, india_cta_label: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" placeholder="Explore India" /></div>
              </div>
            </div>
          </div>
        )}

        {/* SEO */}
        {activeTab === 'seo' && (
          <div className="space-y-5 max-w-2xl">
            <div>
              <label htmlFor="product-seo-title" className="text-sm font-medium text-gray-700 mb-1 block">SEO Title</label>
              <input id="product-seo-title" type="text" value={form.seo_title}
                onChange={e => setForm(f => ({ ...f, seo_title: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              <p className="text-xs text-gray-400 mt-1">{form.seo_title.length}/60 characters</p>
            </div>
            <div>
              <label htmlFor="product-seo-description" className="text-sm font-medium text-gray-700 mb-1 block">Meta Description</label>
              <textarea id="product-seo-description" rows={2} value={form.seo_description}
                onChange={e => setForm(f => ({ ...f, seo_description: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              <p className="text-xs text-gray-400 mt-1">{form.seo_description.length}/160 characters</p>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Canonical URL</label>
              <input type="text" value={form.canonical_url}
                onChange={e => setForm(f => ({ ...f, canonical_url: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Focus Keyword</label>
              <input type="text" value={form.focus_keyword}
                onChange={e => setForm(f => ({ ...f, focus_keyword: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
          </div>
        )}

        {/* Media */}
        {activeTab === 'media' && (
          <div className="space-y-5 max-w-2xl">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Primary Image</label>
              {form.primary_image && (
                <div className="mb-3">
                  <img src={form.primary_image} alt="" className="w-40 h-40 object-cover rounded-lg border" />
                </div>
              )}
              <input type="file" accept="image/*" onChange={handleImageUpload}
                className="text-sm text-gray-500 file:mr-3 file:py-2 file:px-4 file:border file:border-gray-200 file:rounded-md file:text-sm file:bg-white file:text-gray-600 hover:file:border-accent" />
              <div className="mt-2">
                <label className="text-xs text-gray-500 mb-1 block">Or paste image URL</label>
                <input type="url" value={form.primary_image}
                  onChange={e => setForm(f => ({ ...f, primary_image: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
              <div className="mt-4">
                {/* UNIT J: the recorded provenance of the primary image. */}
                <label className="text-sm font-medium text-gray-700 mb-1 block">Image source</label>
                <select
                  value={form.image_source}
                  onChange={e => setForm(f => ({ ...f, image_source: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm"
                >
                  <option value="">UNVERIFIED — no source recorded</option>
                  {IMAGE_SOURCES.map(s => (
                    <option key={s} value={s}>{IMAGE_SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 mt-1">
                  An image taken from a listing is Program Content and must not be stored. Record owner-photographed, owner-generated, or supplier-permissioned.
                </p>
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">
                Gallery images <span className="text-gray-400 font-normal">({form.gallery_images.length}) — pick several at once</span>
              </label>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleGalleryUpload}
                disabled={!!galleryBusy}
                className="text-sm text-gray-500 file:mr-3 file:py-2 file:px-4 file:border file:border-gray-200 file:rounded-md file:text-sm file:bg-white file:text-gray-600 hover:file:border-accent disabled:opacity-50"
              />
              {galleryBusy && (
                <p className="text-xs text-gray-500 mt-1">
                  Uploading {galleryBusy.done} of {galleryBusy.total}…
                </p>
              )}
              {form.gallery_images.length > 0 ? (
                <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {form.gallery_images.map((url, i) => (
                    <li key={`${url}-${i}`} className="border border-gray-200 rounded-lg overflow-hidden">
                      <img src={url} alt="" className="w-full h-28 object-cover bg-gray-50" />
                      <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px]">
                        <div className="flex gap-1">
                          <button type="button" onClick={() => moveGalleryImage(url, -1)} disabled={i === 0}
                            className="px-1.5 py-0.5 border border-gray-200 rounded disabled:opacity-30" title="Move earlier">↑</button>
                          <button type="button" onClick={() => moveGalleryImage(url, 1)} disabled={i === form.gallery_images.length - 1}
                            className="px-1.5 py-0.5 border border-gray-200 rounded disabled:opacity-30" title="Move later">↓</button>
                          <button type="button" onClick={() => makePrimary(url)}
                            className="px-1.5 py-0.5 border border-gray-200 rounded" title="Use as the primary image">Primary</button>
                        </div>
                        <button type="button" onClick={() => removeGalleryImage(url)}
                          className="px-1.5 py-0.5 border border-red-200 text-red-600 rounded">Remove</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-gray-400 mt-2">
                  No gallery images yet. Select two or more files above — each is uploaded and appended in the order you picked them.
                </p>
              )}
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Image Alt Text</label>
              <input type="text" value={form.image_alt}
                onChange={e => setForm(f => ({ ...f, image_alt: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
