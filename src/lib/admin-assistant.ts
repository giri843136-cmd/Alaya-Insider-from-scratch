import { v4 as uuid } from 'uuid';
import type getDb from '@/lib/db';
import { safeOutboundUrl } from '@/lib/outbound-url';
import { fillCollection } from '@/lib/collection-fill';
import { runAutomationJob } from '@/lib/automation-engine';

export interface BusinessSummary {
  publishedProducts: number;
  draftProducts: number;
  productsNeedingAttention: number;
  validLinks: number;
  brokenAffiliateLinks: number;
  emptyCollections: number;
  underpopulatedCategories: number;
  failedSyncs: number;
  stalePrices: number;
  seoIssues: number;
  attentionCount: number;
}

export interface AssistantFindingItem {
  id: string;
  label: string;
  href: string;
  detail: string;
}

export interface AssistantResponse {
  state: 'suggestion' | 'preview' | 'applied' | 'rolled_back' | 'failed';
  headline: string;
  answer: string;
  items: AssistantFindingItem[];
  suggestedAction?: {
    action: AssistantActionName;
    label: string;
    reversible: boolean;
  };
  auditId?: string;
}

export type AssistantActionName =
  | 'deactivate_empty_collections'
  | 'fill_rule_collections'
  | 'unpublish_broken_products'
  | 'run_validation_audit';

function productHasValidAffiliateUrl(p: any): boolean {
  const candidates = [
    p.india_active !== 0 ? p.india_affiliate_url : null,
    p.global_active !== 0 ? p.global_affiliate_url : null,
    p.global_active !== 0 ? p.us_affiliate_url : null,
    p.amazon_url,
    p.amazon_in_url,
    p.amazon_us_url,
  ];
  return candidates.some((u) => Boolean(safeOutboundUrl(u)));
}

function getAttentionProducts(db: ReturnType<typeof getDb>) {
  const rows = db
    .prepare(
      `SELECT id, name, slug, status, category_id, primary_image, seo_description, image_alt,
              india_active, global_active, india_affiliate_url, global_affiliate_url, us_affiliate_url,
              current_price, price_updated_at
       FROM products WHERE deleted_at IS NULL ORDER BY updated_at DESC`,
    )
    .all() as any[];

  const broken: any[] = [];
  const missingLinks: any[] = [];
  const missingImages: any[] = [];
  const stalePrices: any[] = [];
  const seoGaps: any[] = [];
  const staleCutoff = Date.now() - 7 * 86_400_000;

  for (const p of rows) {
    const reasons: string[] = [];
    if (!String(p.name || '').trim()) reasons.push('missing title');
    if (!String(p.primary_image || '').trim()) {
      reasons.push('missing image');
      missingImages.push(p);
    }
    if (!p.category_id) reasons.push('missing category');
    if (!productHasValidAffiliateUrl(p)) {
      reasons.push('missing valid affiliate link');
      missingLinks.push(p);
    }
    if (p.current_price && p.price_updated_at) {
      const ts = Date.parse(String(p.price_updated_at).replace(' ', 'T') + (String(p.price_updated_at).includes('T') ? '' : 'Z'));
      if (Number.isFinite(ts) && ts < staleCutoff) stalePrices.push(p);
    }
    if (p.status === 'published' && (!String(p.seo_description || '').trim() || !String(p.image_alt || '').trim())) {
      seoGaps.push(p);
    }
    if (reasons.length > 0) broken.push({ ...p, reasons });
  }

  return { rows, broken, missingLinks, missingImages, stalePrices, seoGaps };
}

/**
 * Grounded business summary derived purely from live SQLite/Postgres queries.
 */
export function getBusinessSummary(db: ReturnType<typeof getDb>): BusinessSummary {
  const { rows, broken, missingLinks, stalePrices, seoGaps } = getAttentionProducts(db);
  const publishedProducts = rows.filter((p) => p.status === 'published').length;
  const draftProducts = rows.filter((p) => p.status !== 'published').length;

  const links = db.prepare(`SELECT id, destination_url, is_active FROM affiliate_links`).all() as any[];
  const brokenShortLinks = links.filter((l) => !safeOutboundUrl(l.destination_url)).length;
  const validLinks = links.filter((l) => l.is_active && safeOutboundUrl(l.destination_url)).length;

  const emptyCollections = (
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM collections c
         WHERE c.is_active = 1 AND NOT EXISTS (
           SELECT 1 FROM collection_products cp JOIN products p ON p.id = cp.product_id
           WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
         )`,
      )
      .get() as { cnt: number }
  ).cnt;

  const underpopulatedCategories = (
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM categories c
         WHERE c.parent_id IS NULL AND c.slug != '__parked-legacy__' AND NOT EXISTS (
           SELECT 1 FROM products p
           WHERE (p.category_id = c.id OR p.subcategory_id = c.id OR p.category_id IN (SELECT id FROM categories sub WHERE sub.parent_id = c.id))
             AND p.status = 'published' AND p.deleted_at IS NULL
         )`,
      )
      .get() as { cnt: number }
  ).cnt;

  const failedSyncs = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM product_market_sync WHERE last_result = 'failed'`).get() as { cnt: number }
  ).cnt;

  const productsNeedingAttention = broken.length;
  const attentionCount = productsNeedingAttention + emptyCollections + brokenShortLinks + failedSyncs;

  return {
    publishedProducts,
    draftProducts,
    productsNeedingAttention,
    validLinks,
    brokenAffiliateLinks: brokenShortLinks + missingLinks.length,
    emptyCollections,
    underpopulatedCategories,
    failedSyncs,
    stalePrices: stalePrices.length,
    seoIssues: seoGaps.length,
    attentionCount,
  };
}

/**
 * Answer owner business/health questions using strictly verified repository data.
 */
export function askBusinessAssistant(db: ReturnType<typeof getDb>, rawQuestion: string): AssistantResponse {
  const q = String(rawQuestion || '').trim().toLowerCase();
  const { rows, broken, missingLinks, missingImages, stalePrices, seoGaps } = getAttentionProducts(db);
  const summary = getBusinessSummary(db);
  const matched: AssistantResponse[] = [];

  if (q.includes('affiliate') || q.includes('missing link') || q.includes('broken link') || q.includes('invalid link')) {
    const badShortLinks = (
      db.prepare(`SELECT id, slug, destination_url FROM affiliate_links`).all() as any[]
    ).filter((l) => !safeOutboundUrl(l.destination_url));
    const items: AssistantFindingItem[] = [
      ...missingLinks.slice(0, 10).map((p) => ({
        id: p.id,
        label: p.name || p.slug,
        href: `/admin/products/${p.id}`,
        detail: `${p.status} · missing valid retailer destination URL`,
      })),
      ...badShortLinks.slice(0, 10).map((l) => ({
        id: l.id,
        label: `/go/${l.slug}`,
        href: '/admin/affiliate-links',
        detail: `Invalid redirect destination (${l.destination_url || 'empty'})`,
      })),
    ];
    matched.push({
      state: 'suggestion',
      headline: `${missingLinks.length} products and ${badShortLinks.length} short links have destination issues`,
      answer: items.length === 0
        ? 'All active products and tracked short links carry valid HTTP(S) destinations.'
        : `Found ${missingLinks.length} product(s) without an active valid affiliate URL and ${badShortLinks.length} invalid /go/ redirect destination(s).`,
      items,
    });
  }

  if (q.includes('image') || q.includes('photo')) {
    matched.push({
      state: 'suggestion',
      headline: `${missingImages.length} products are missing a primary image`,
      answer: missingImages.length === 0
        ? 'Every active/draft product has a primary image assigned.'
        : `${missingImages.length} product(s) do not have a primary image set yet.`,
      items: missingImages.slice(0, 12).map((p) => ({
        id: p.id,
        label: p.name || p.slug,
        href: `/admin/products/${p.id}`,
        detail: `${p.status} · missing primary_image`,
      })),
    });
  }

  if (q.includes('duplicate')) {
    const byName = new Map<string, any[]>();
    for (const p of rows) {
      const key = String(p.name || '').trim().toLowerCase();
      if (!key) continue;
      const list = byName.get(key) || [];
      list.push(p);
      byName.set(key, list);
    }
    const dupGroups = [...byName.values()].filter((g) => g.length > 1);
    const dupItems: AssistantFindingItem[] = dupGroups.slice(0, 12).map((g) => ({
      id: g[0].id,
      label: g[0].name,
      href: `/admin/products/${g[0].id}`,
      detail: `${g.length} matching records (${g.map((x) => x.slug).join(', ')})`,
    }));
    matched.push({
      state: 'suggestion',
      headline: `${dupGroups.length} duplicate product title group(s) detected`,
      answer: dupGroups.length === 0
        ? 'No duplicate product titles found among active records.'
        : `Found ${dupGroups.length} duplicate product title group(s) across ${dupGroups.reduce((s, g) => s + g.length, 0)} rows.`,
      items: dupItems,
    });
  }

  if (q.includes('incomplete') || q.includes('description') || q.includes('spec')) {
    const incompleteRows = rows.filter(
      (p) => !String(p.short_description || '').trim() && !String(p.full_description || '').trim(),
    );
    matched.push({
      state: 'suggestion',
      headline: `${incompleteRows.length} product(s) have incomplete descriptions`,
      answer: incompleteRows.length === 0
        ? 'All active/draft products include descriptions.'
        : `${incompleteRows.length} product(s) are missing short and full descriptions.`,
      items: incompleteRows.slice(0, 12).map((p) => ({
        id: p.id,
        label: p.name || p.slug,
        href: `/admin/products/${p.id}`,
        detail: `${p.status} · missing descriptions`,
      })),
    });
  }

  if (q.includes('collection') || q.includes('empty')) {
    const emptyCols = db
      .prepare(
        `SELECT c.id, c.name, c.slug, c.rule_json FROM collections c
         WHERE c.is_active = 1 AND NOT EXISTS (
           SELECT 1 FROM collection_products cp JOIN products p ON p.id = cp.product_id
           WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
         ) ORDER BY c.sort_order ASC`,
      )
      .all() as any[];
    const hasRuleCols = emptyCols.some((c) => Boolean(String(c.rule_json || '').trim()));
    matched.push({
      state: 'suggestion',
      headline: `${emptyCols.length} active collection(s) currently have 0 published products`,
      answer: emptyCols.length === 0
        ? 'All active collections contain published products.'
        : `${emptyCols.length} active collection(s) have no published products. Public listings already hide empty collections from shoppers, and you can safely deactivate empty manual collections with rollback.`,
      items: emptyCols.slice(0, 12).map((c) => ({
        id: c.id,
        label: c.name,
        href: '/admin/collections',
        detail: c.rule_json ? 'Rule-driven · awaiting matching published products' : 'Manual collection · 0 published products',
      })),
      suggestedAction: emptyCols.length > 0
        ? hasRuleCols
          ? { action: 'fill_rule_collections', label: 'Preview rule-based collection refill', reversible: false }
          : { action: 'deactivate_empty_collections', label: 'Preview deactivating empty collections', reversible: true }
        : undefined,
    });
  }

  if (q.includes('categor') || q.includes('underpopulated') || q.includes('department')) {
    const emptyDepts = db
      .prepare(
        `SELECT id, name, slug FROM categories c
         WHERE c.parent_id IS NULL AND c.slug != '__parked-legacy__' AND NOT EXISTS (
           SELECT 1 FROM products p
           WHERE (p.category_id = c.id OR p.subcategory_id = c.id OR p.category_id IN (SELECT id FROM categories sub WHERE sub.parent_id = c.id))
             AND p.status = 'published' AND p.deleted_at IS NULL
         ) ORDER BY c.sort_order ASC`,
      )
      .all() as any[];
    matched.push({
      state: 'suggestion',
      headline: `${emptyDepts.length} department(s) currently have zero published products`,
      answer: emptyDepts.length === 0
        ? 'Every top-level department has published products.'
        : `${emptyDepts.length} department(s) are empty and serve noindex until their first published product arrives.`,
      items: emptyDepts.slice(0, 15).map((d) => ({
        id: d.id,
        label: d.name,
        href: '/admin/categories',
        detail: `/category/${d.slug} · 0 published products`,
      })),
    });
  }

  if (q.includes('sync') || q.includes('provider') || q.includes('fail')) {
    const failed = db
      .prepare(
        `SELECT s.product_id, s.source, s.last_error, s.checked_at, p.name, p.slug
         FROM product_market_sync s LEFT JOIN products p ON p.id = s.product_id
         WHERE s.last_result = 'failed' ORDER BY s.checked_at DESC LIMIT 20`,
      )
      .all() as any[];
    matched.push({
      state: 'suggestion',
      headline: `${failed.length} failed marketplace sync record(s)`,
      answer: failed.length === 0
        ? 'No marketplace sync failures recorded.'
        : `${failed.length} product sync record(s) ended with errors and should be retried or reviewed.`,
      items: failed.map((r) => ({
        id: `${r.product_id}:${r.source}`,
        label: r.name || r.product_id,
        href: r.product_id ? `/admin/products/${r.product_id}` : '/admin/marketplace-sync',
        detail: `${r.source}: ${r.last_error || 'sync error'}`,
      })),
    });
  }

  if (q.includes('stale') || q.includes('price')) {
    matched.push({
      state: 'suggestion',
      headline: `${stalePrices.length} product(s) have price timestamps older than 7 days`,
      answer: stalePrices.length === 0
        ? 'No stale cached price timestamps found.'
        : `${stalePrices.length} product(s) need a marketplace price refresh.`,
      items: stalePrices.slice(0, 12).map((p) => ({
        id: p.id,
        label: p.name || p.slug,
        href: `/admin/products/${p.id}`,
        detail: `Last confirmed: ${p.price_updated_at || 'never'}`,
      })),
    });
  }

  if (q.includes('seo') || q.includes('meta') || q.includes('alt')) {
    matched.push({
      state: 'suggestion',
      headline: `${seoGaps.length} published product(s) are missing meta description or image alt text`,
      answer: seoGaps.length === 0
        ? 'All published products have SEO descriptions and image alt text.'
        : `${seoGaps.length} published product(s) can be improved by adding concise meta descriptions and alt text.`,
      items: seoGaps.slice(0, 12).map((p) => ({
        id: p.id,
        label: p.name || p.slug,
        href: `/admin/products/${p.id}`,
        detail: [!p.seo_description ? 'missing meta description' : '', !p.image_alt ? 'missing image alt' : ''].filter(Boolean).join(', '),
      })),
    });
  }

  if (matched.length === 0 && (q.includes('broken') || q.includes('attention') || q.includes('issue'))) {
    const publishedBroken = broken.filter((p) => p.status === 'published');
    matched.push({
      state: 'suggestion',
      headline: `${broken.length} product(s) need attention (${publishedBroken.length} currently published)`,
      answer: broken.length === 0
        ? 'No broken products found across the catalogue.'
        : `${broken.length} product(s) are missing required data (title, image, category, or valid affiliate link).`,
      items: broken.slice(0, 12).map((p) => ({
        id: p.id,
        label: p.name || p.slug || p.id,
        href: `/admin/products/${p.id}`,
        detail: `${p.status} · ${p.reasons.join(', ')}`,
      })),
      suggestedAction: publishedBroken.length > 0
        ? { action: 'unpublish_broken_products', label: 'Preview moving broken published products to draft', reversible: true }
        : undefined,
    });
  }

  if (matched.length === 1) return matched[0];
  if (matched.length > 1) {
    const dedupedItems: AssistantFindingItem[] = [];
    const seenIds = new Set<string>();
    for (const part of matched) {
      for (const item of part.items) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        dedupedItems.push(item);
      }
    }
    return {
      state: 'suggestion',
      headline: matched.map((m) => m.headline).join(' · '),
      answer: matched.map((m) => m.answer).join(' '),
      items: dedupedItems.slice(0, 20),
      suggestedAction: matched.find((m) => m.suggestedAction)?.suggestedAction,
    };
  }

  // Default / "What should be fixed first?" priority queue.
  const queue: AssistantFindingItem[] = [
    ...(summary.brokenAffiliateLinks > 0
      ? [{ id: 'p0-links', label: 'Fix missing/invalid affiliate destinations', href: '/admin/affiliate-links', detail: `${summary.brokenAffiliateLinks} destination gap(s) impacting outbound clicks` }]
      : []),
    ...(summary.failedSyncs > 0
      ? [{ id: 'p1-sync', label: 'Resolve failed marketplace syncs', href: '/admin/marketplace-sync', detail: `${summary.failedSyncs} failed provider sync row(s)` }]
      : []),
    ...(summary.productsNeedingAttention > 0
      ? [{ id: 'p1-products', label: 'Complete missing product fields/images', href: '/admin/products', detail: `${summary.productsNeedingAttention} product(s) missing core information` }]
      : []),
    ...(summary.emptyCollections > 0
      ? [{ id: 'p2-collections', label: 'Deactivate or populate empty active collections', href: '/admin/collections', detail: `${summary.emptyCollections} empty active collection(s)` }]
      : []),
    ...(summary.seoIssues > 0
      ? [{ id: 'p2-seo', label: 'Fill missing meta descriptions and alt text', href: '/admin/products', detail: `${summary.seoIssues} published product(s) with metadata gaps` }]
      : []),
  ];

  return {
    state: 'suggestion',
    headline: queue.length === 0
      ? 'Platform health checks are clear'
      : `${queue.length} priority remediation area(s) detected from live database`,
    answer: queue.length === 0
      ? `${summary.publishedProducts} published product(s), ${summary.validLinks} active redirect link(s), and no critical integrity gaps detected.`
      : `Priority queue across ${summary.publishedProducts} published product(s): resolve affiliate destination gaps and incomplete products first.`,
    items: queue,
    suggestedAction: summary.emptyCollections > 0
      ? { action: 'deactivate_empty_collections', label: 'Preview deactivating empty collections', reversible: true }
      : { action: 'run_validation_audit', label: 'Preview full product validation audit', reversible: false },
  };
}

function resolveActionTargets(db: ReturnType<typeof getDb>, action: AssistantActionName) {
  switch (action) {
    case 'deactivate_empty_collections': {
      const targets = db
        .prepare(
          `SELECT c.id, c.name, c.slug FROM collections c
           WHERE c.is_active = 1
             AND (c.rule_json IS NULL OR TRIM(c.rule_json) = '')
             AND NOT EXISTS (
               SELECT 1 FROM collection_products cp JOIN products p ON p.id = cp.product_id
               WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
             )`,
        )
        .all() as Array<{ id: string; name: string; slug: string }>;
      return targets;
    }
    case 'fill_rule_collections': {
      return db
        .prepare(`SELECT id, name, slug FROM collections WHERE is_active = 1 AND rule_json IS NOT NULL AND TRIM(rule_json) != ''`)
        .all() as Array<{ id: string; name: string; slug: string }>;
    }
    case 'unpublish_broken_products': {
      const { broken } = getAttentionProducts(db);
      return broken
        .filter((p) => p.status === 'published' && (!p.primary_image || !productHasValidAffiliateUrl(p)))
        .map((p) => ({ id: p.id, name: p.name || p.slug, slug: p.slug }));
    }
    case 'run_validation_audit':
      return [];
    default:
      return null;
  }
}

export function previewAssistantAction(db: ReturnType<typeof getDb>, action: AssistantActionName): AssistantResponse {
  const targets = resolveActionTargets(db, action);
  if (!targets) {
    return {
      state: 'failed',
      headline: `Unsupported assistant action "${String(action)}"`,
      answer: 'This action is not permitted or does not exist.',
      items: [],
    };
  }
  return {
    state: 'preview',
    headline: `Preview: ${action.replace(/_/g, ' ')} (${targets.length} record${targets.length === 1 ? '' : 's'})`,
    answer: targets.length === 0 && action !== 'run_validation_audit'
      ? 'No records match this action right now. Nothing will be modified.'
      : `Ready to apply "${action}" to ${targets.length} verified record(s). Previous state will be recorded so changes can be rolled back.`,
    items: targets.slice(0, 20).map((t) => ({
      id: t.id,
      label: t.name || t.slug,
      href: action === 'unpublish_broken_products' ? `/admin/products/${t.id}` : '/admin/collections',
      detail: `Target slug: ${t.slug}`,
    })),
    suggestedAction: {
      action,
      label: `Apply ${action.replace(/_/g, ' ')}`,
      reversible: action === 'deactivate_empty_collections' || action === 'unpublish_broken_products',
    },
  };
}

export async function applyAssistantAction(
  db: ReturnType<typeof getDb>,
  action: AssistantActionName,
  actor: { id?: string; name?: string },
): Promise<AssistantResponse> {
  const auditId = uuid();
  const targets = resolveActionTargets(db, action);
  if (!targets) {
    return {
      state: 'failed',
      headline: `Unsupported assistant action "${String(action)}"`,
      answer: 'This action is not permitted or does not exist.',
      items: [],
    };
  }
  const targetIds = targets.map((t) => t.id);

  if (action === 'run_validation_audit') {
    const res = await runAutomationJob(db, 'product-accuracy-audit', { triggerType: 'manual', allowWhilePaused: true });
    db.prepare(
      `INSERT INTO assistant_audit_logs (id, actor_id, actor_name, question, action_name, mode, target_ids_json, before_snapshot_json, after_snapshot_json, outcome)
       VALUES (?, ?, ?, 'run validation audit', ?, 'apply', '[]', '{}', ?, ?)`,
    ).run(auditId, actor.id || '', actor.name || '', action, JSON.stringify(res.summary || {}), res.status);
    return {
      state: 'applied',
      headline: `Validation audit completed (${res.status})`,
      answer: JSON.stringify(res.summary || {}),
      items: [],
      auditId,
    };
  }

  if (action === 'deactivate_empty_collections') {
    const tx = db.transaction(() => {
      const update = db.prepare(`UPDATE collections SET is_active = 0, updated_at = datetime('now') WHERE id = ?`);
      for (const id of targetIds) update.run(id);
      db.prepare(
        `INSERT INTO assistant_audit_logs (id, actor_id, actor_name, question, action_name, mode, target_ids_json, before_snapshot_json, after_snapshot_json, outcome)
         VALUES (?, ?, ?, 'deactivate empty collections', ?, 'apply', ?, ?, ?, 'ok')`,
      ).run(
        auditId,
        actor.id || '',
        actor.name || '',
        action,
        JSON.stringify(targetIds),
        JSON.stringify({ is_active: 1, ids: targetIds }),
        JSON.stringify({ is_active: 0, ids: targetIds }),
      );
    });
    tx();
    return {
      state: 'applied',
      headline: `Deactivated ${targetIds.length} empty collection(s)`,
      answer: `${targetIds.length} empty collection(s) deactivated. Use Rollback if you want to re-enable them.`,
      items: targets.map((t) => ({ id: t.id, label: t.name, href: '/admin/collections', detail: 'Set to inactive' })),
      auditId,
    };
  }

  if (action === 'unpublish_broken_products') {
    const tx = db.transaction(() => {
      const update = db.prepare(`UPDATE products SET status = 'draft', updated_at = datetime('now') WHERE id = ?`);
      for (const id of targetIds) update.run(id);
      db.prepare(
        `INSERT INTO assistant_audit_logs (id, actor_id, actor_name, question, action_name, mode, target_ids_json, before_snapshot_json, after_snapshot_json, outcome)
         VALUES (?, ?, ?, 'unpublish broken products', ?, 'apply', ?, ?, ?, 'ok')`,
      ).run(
        auditId,
        actor.id || '',
        actor.name || '',
        action,
        JSON.stringify(targetIds),
        JSON.stringify({ status: 'published', ids: targetIds }),
        JSON.stringify({ status: 'draft', ids: targetIds }),
      );
    });
    tx();
    return {
      state: 'applied',
      headline: `Moved ${targetIds.length} incomplete published product(s) to draft`,
      answer: `${targetIds.length} published product(s) missing core media or retailer links were moved to draft with full rollback available.`,
      items: targets.map((t) => ({ id: t.id, label: t.name, href: `/admin/products/${t.id}`, detail: 'Moved from published to draft' })),
      auditId,
    };
  }

  // fill_rule_collections
  let filledCount = 0;
  for (const t of targets) {
    const report = fillCollection(t.slug);
    if (report.outcome === 'filled') filledCount++;
  }
  db.prepare(
    `INSERT INTO assistant_audit_logs (id, actor_id, actor_name, question, action_name, mode, target_ids_json, before_snapshot_json, after_snapshot_json, outcome)
     VALUES (?, ?, ?, 'fill rule collections', ?, 'apply', ?, '{}', ?, 'ok')`,
  ).run(auditId, actor.id || '', actor.name || '', action, JSON.stringify(targetIds), JSON.stringify({ filledCount }));
  return {
    state: 'applied',
    headline: `Refilled ${filledCount} rule-based collection(s)`,
    answer: `Checked ${targets.length} rule-driven collection(s) and stocked ${filledCount}.`,
    items: [],
    auditId,
  };
}

export function rollbackAssistantAction(
  db: ReturnType<typeof getDb>,
  auditId: string,
  actor: { id?: string; name?: string },
): AssistantResponse {
  const log = db.prepare(`SELECT * FROM assistant_audit_logs WHERE id = ?`).get(auditId) as any;
  if (!log) throw new Error('Audit record not found');
  if (log.mode === 'rollback') throw new Error('This entry is already a rollback record');

  const ids: string[] = JSON.parse(log.target_ids_json || '[]');
  if (ids.length === 0) throw new Error('This action has no reversible record changes');

  const rollbackId = uuid();
  const tx = db.transaction(() => {
    if (log.action_name === 'deactivate_empty_collections') {
      const restore = db.prepare(`UPDATE collections SET is_active = 1, updated_at = datetime('now') WHERE id = ?`);
      for (const id of ids) restore.run(id);
    } else if (log.action_name === 'unpublish_broken_products') {
      const restore = db.prepare(`UPDATE products SET status = 'published', updated_at = datetime('now') WHERE id = ?`);
      for (const id of ids) restore.run(id);
    } else {
      throw new Error(`Action "${log.action_name}" is not automatically reversible`);
    }

    db.prepare(
      `INSERT INTO assistant_audit_logs (id, actor_id, actor_name, question, action_name, mode, target_ids_json, before_snapshot_json, after_snapshot_json, outcome)
       VALUES (?, ?, ?, ?, ?, 'rollback', ?, ?, ?, 'ok')`,
    ).run(
      rollbackId,
      actor.id || '',
      actor.name || '',
      `rollback ${log.id}`,
      log.action_name,
      JSON.stringify(ids),
      log.after_snapshot_json || '{}',
      log.before_snapshot_json || '{}',
    );
  });
  tx();

  return {
    state: 'rolled_back',
    headline: `Rolled back ${ids.length} record(s) from "${log.action_name}"`,
    answer: `Restored previous state for ${ids.length} record(s).`,
    items: [],
    auditId: rollbackId,
  };
}
