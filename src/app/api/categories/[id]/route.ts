import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { normalizeImageSource } from '@/lib/image-provenance';
import { invalidateSearchIndex } from '@/lib/search-index';
import { invalidateContent } from '@/lib/revalidate';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const { id } = await params;
  const db = getDb();

  // WAVE 0.5b: the full row + children tree (id, slug, parent_id, sort_order,
  // seo_*) is admin data — same shape TASK 26 strips from the public list.
  // The admin category tree is the only consumer of this handler. The gate
  // sits BEFORE the lookup so unauthenticated callers cannot use 404-vs-200
  // as a category-existence oracle.
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const category = db.prepare(`
    SELECT c.*, pc.name as parent_name
    FROM categories c
    LEFT JOIN categories pc ON c.parent_id = pc.id
    WHERE c.id = ? OR c.slug = ?
  `).get(id, id) as any;

  if (!category) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const children = db.prepare('SELECT * FROM categories WHERE parent_id = ? ORDER BY sort_order').all(category.id);

  return NextResponse.json({ category, children });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const db = getDb();

  // P3 (owner ruling 2026-09-22): unknown id is a named 404 BEFORE any write.
  // UNIT AG: image_source rides the select — the keep-if-absent branch below
  // reads the stored provenance.
  // `name`, `parent_id` and `sort_order` ride the select because the write below
  // has to know whether THIS save moved one of them — that is the moment the row
  // becomes the owner's (owner ruling 2026-11-29) and the boot-time taxonomy
  // pass must stop treating the plan's label and order as authoritative.
  const existing = db.prepare(
    'SELECT id, name, slug, parent_id, sort_order, owner_edited, image_source, banner_image, banner_image_mobile, banner_focus FROM categories WHERE id = ?',
  ).get(id) as any;
  if (!existing) return NextResponse.json({ error: 'Category not found' }, { status: 404 });

  // P3: wrong-shape input is a CLIENT error. slug is written into a NOT NULL
  // column — a body without it must be 400 naming slug, never a caught 500
  // (pre-fix: rename without slug -> 500 from the NOT NULL bind, reproduced
  // in the step-3 sweep).
  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json({ error: 'Request body must be a JSON object of category fields' }, { status: 400 });
  }
  if (!data.name || !data.name.trim()) {
    return NextResponse.json({ error: 'Category name is required', field_errors: { name: 'name is required' } }, { status: 400 });
  }
  if (!data.slug || !String(data.slug).trim()) {
    return NextResponse.json(
      { error: 'Category slug is required — resend the full row including its slug (the UI derives it from the name)', field_errors: { slug: 'slug is required' } },
      { status: 400 },
    );
  }

  try {
    // Prevent setting self as parent
    if (data.parent_id === id) {
      return NextResponse.json({ error: 'Category cannot be its own parent' }, { status: 400 });
    }

    // Check for duplicate slug (exclude self)
    if (data.slug) {
      const dup = db.prepare('SELECT id FROM categories WHERE slug = ? AND id != ?').get(data.slug, id) as any;
      if (dup) {
        return NextResponse.json({ error: 'Category slug already exists' }, { status: 400 });
      }
    }

    // Art Studio (2026-11-21): banner slots ride the same full-row write.
    // Keep-if-absent, exactly like image_source — a save from the category
    // editor (which knows nothing about banners) must not blank them.
    const keep = (key: string) => (data[key] !== undefined ? (data[key] || null) : ((existing as any)[key] ?? null));

    // The owner's rename/reorder/re-parent is FINAL (2026-11-29). Sticky: once
    // set it is never cleared by a later save, so a plain copy edit cannot hand
    // the row back to the taxonomy pass. Kept value-guarded — a save that
    // touches none of these fields leaves the flag as it was.
    const identityMoved =
      data.name.trim() !== existing.name ||
      String(data.slug).trim() !== existing.slug ||
      (data.parent_id || null) !== (existing.parent_id ?? null) ||
      Number(data.sort_order ?? 0) !== Number(existing.sort_order ?? 0);
    const ownerEdited = identityMoved || Number(existing.owner_edited) === 1 ? 1 : 0;

    db.prepare(`
      UPDATE categories SET name = ?, slug = ?, description = ?, image = ?,
        parent_id = ?, sort_order = ?, is_featured = ?, seo_title = ?, seo_description = ?,
        image_source = ?, banner_image = ?, banner_image_mobile = ?, banner_focus = ?,
        owner_edited = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(data.name.trim(), data.slug, data.description || '', data.image || '',
      data.parent_id || null, data.sort_order ?? 0, data.is_featured ? 1 : 0,
      data.seo_title || '', data.seo_description || '',
      // UNIT AG: provenance through the ONE validator; junk normalizes to ''
      // (UNVERIFIED — flagged in the editor, never blocked). An absent key
      // KEEPS the stored value: a full-row save that omits the field must not
      // silently clear provenance (the products PUT semantics, copied).
      data.image_source !== undefined ? normalizeImageSource(data.image_source) : ((existing as any).image_source ?? ''),
      keep('banner_image'), keep('banner_image_mobile'), keep('banner_focus'),
      ownerEdited,
      id);

    // 2026-11-26: the autocomplete snapshot must not outlive a catalogue write.
    invalidateSearchIndex();
    invalidateContent('category');
    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error('Category update error:', e);
    return NextResponse.json({ error: 'Failed to update category' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { id } = await params;
    const db = getDb();

    // Check the category exists
    const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
    if (!category) return NextResponse.json({ error: 'Category not found' }, { status: 404 });

    // Move children to top-level before deleting
    db.prepare('UPDATE categories SET parent_id = NULL WHERE parent_id = ?').run(id);

    // Unassign products from this category
    db.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').run(id);
    db.prepare('UPDATE products SET subcategory_id = NULL WHERE subcategory_id = ?').run(id);

    // Delete the category
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);

    // 2026-11-26: the autocomplete snapshot must not outlive a catalogue write.
    invalidateSearchIndex();
    invalidateContent('category');
    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error('Category delete error:', e);
    return NextResponse.json({ error: 'Failed to delete category' }, { status: 500 });
  }
}
