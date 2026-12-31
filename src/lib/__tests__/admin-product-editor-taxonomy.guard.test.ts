/**
 * THE PRODUCT EDITOR SAYS DEPARTMENT, CATEGORY, SUBCATEGORY (owner, 2026-12-01).
 *
 * Source-level guard on the screen he reported: two dropdowns labelled one level
 * too low, the third level missing, and the department list (anchor included)
 * appearing under the word "Category".
 */
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const editor = read('src/components/admin/ProductEditor.tsx');

describe('the three dropdowns', () => {
  test('editor uses lightweight authenticated options and does not reveal an editable empty record after failed load', () => {
    expect(editor).toContain('/api/admin/categories?flat=true&admin=true&options=1');
    expect(editor).toContain('/api/admin/brands?options=1');
    expect(editor).toContain('controller.abort()');
    expect(editor).toContain('d.product.id !== productId');
    expect(editor).toContain('if (loadError) return');
    expect(editor).toContain('Retry product editor');
    expect(editor).toContain('if (active) setLoading(false)');
  });
  test('each level is labelled with its own word', () => {
    expect(editor).toContain('>Department</label>');
    expect(editor).toContain('>Category</label>');
    expect(editor).toContain('Subcategory <span');
  });

  test('each has its own control, and the level below waits for the level above', () => {
    expect(editor).toContain('id="product-department"');
    expect(editor).toContain('id="product-category"');
    expect(editor).toContain('id="product-subcategory"');
    expect(editor).toMatch(/id="product-category"[\s\S]{0,400}disabled=\{!triple\.department\}/);
    expect(editor).toMatch(/id="product-subcategory"[\s\S]{0,400}disabled=\{!triple\.category\}/);
  });

  test('the department list is level 1 — and the parked storage anchor is not a department', () => {
    expect(editor).toContain('departments(categories)');
    // the exclusion itself lives in the helper, which filters the anchor by slug
    expect(read('src/lib/admin-product-taxonomy.ts')).toContain('n.slug !== PARKED_SLUG');
    // the old wiring that showed every parentless row under the word "Category"
    expect(editor).not.toContain('categories.filter((c: any) => !c.parent_id)');
  });

  test('category lists the children of the department, subcategory the children of the category', () => {
    expect(editor).toContain('childrenOf(categories, triple.department)');
    expect(editor).toContain('childrenOf(categories, triple.category)');
  });

  test('no select is bound straight to a stored column any more', () => {
    expect(editor).not.toContain('value={form.category_id}');
    expect(editor).not.toContain('value={form.subcategory_id}');
  });

  test('choosing a higher level clears the levels under it', () => {
    expect(editor).toContain("if (level === 'department') return { department: value, category: '', subcategory: '' };");
    expect(editor).toContain("if (level === 'category') return { department: triple.department, category: value, subcategory: '' };");
  });
});

describe('what gets saved', () => {
  test('the two stored columns are composed from the three dropdowns', () => {
    expect(editor).toContain('composeTaxonomy(triple, categories');
    expect(editor).toMatch(/category_id: taxonomy\.category_id/);
    expect(editor).toMatch(/subcategory_id: taxonomy\.subcategory_id/);
  });

  test('the row that was loaded is the reference, so an untouched pair survives', () => {
    expect(editor).toMatch(/composeTaxonomy\(triple, categories, \{\s*category_id: form\.category_id,\s*subcategory_id: form\.subcategory_id,\s*\}\)/);
  });

  test('publishing asks for both a department and a category', () => {
    expect(editor).toContain("blockers.push('Department is required')");
    expect(editor).toContain("blockers.push('Category is required')");
    expect(editor).toContain("missingFields.push('Department')");
  });
});
