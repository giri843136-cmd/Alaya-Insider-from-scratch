import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { parse } from 'csv-parse/sync';
import { getDb } from './db';
import { initializeDatabase } from './schema';
import { applyCategoryTaxonomy } from './category-taxonomy';

const CSV_PATH = path.join(__dirname, '..', 'seeds', 'alaya-taxonomy-v1.csv');
const OUTPUT_DIR = path.join(__dirname, '..', 'reports');
const OUTPUT_PATH = path.join(OUTPUT_DIR, 'category-adoptions.csv');
const EXPECTED_SHA = 'a6109773aab8e5ae6aef238815977c41aaea333af96c5363dc0c5c40234ee659';

interface CsRow {
  node_id: string;
  parent_id: string;
  parent_name: string;
  level: string;
  node_type: string;
  department_name: string;
  category_name: string;
  slug: string;
  suggested_url_path: string;
  full_path: string;
  sort_order: string;
  direct_child_count: string;
  seo_primary_keyword: string;
  seo_supporting_terms: string;
  meta_title: string;
  meta_description: string;
  editorial_intro: string;
  product_examples: string;
  current_site_route: string;
  route_action: string;
  research_platforms: string;
  marketplace_department_alignment: string;
  research_source_urls: string;
  market_notes: string;
  indexing_guidance: string;
}

function sha256File(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function main(): void {
  const actualSha = sha256File(CSV_PATH);
  if (actualSha !== EXPECTED_SHA) {
    console.log(`DIFFERENT_SOURCE sha256=${actualSha}`);
    process.exit(1);
  }
  console.log(`MATCHED_SOURCE sha256=${actualSha}`);

  const raw = fs.readFileSync(CSV_PATH, 'utf8');
  const rows: CsRow[] = parse(raw, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
  });

  const db = getDb();
  try {
    initializeDatabase();
    applyCategoryTaxonomy(db);

    const countRows = db.prepare('SELECT COUNT(*) AS n FROM categories').get() as { n: number };
    const parentless = db.prepare('SELECT slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order, slug').all() as Array<{ slug: string }>;

    const slugIds = new Map<string, string>();
    for (const r of db.prepare('SELECT slug, id FROM categories').all() as Array<{ slug: string; id: string }>) {
      slugIds.set(r.slug, r.id);
    }

    const already = db
      .prepare('SELECT COUNT(*) AS n FROM categories WHERE slug NOT LIKE ?')
      .get('__parked-legacy__%') as { n: number };
    const adopted = db
      .prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id IS NOT NULL')
      .get() as { n: number };

    const header = 'node_id,level,category_name,parent,slug,status,note';
    const lines = rows.map((r) =>
      [
        r.node_id,
        `L${r.level}`,
        `"${r.category_name.replace(/"/g, '""')}"`,
        slugIds.get(r.parent_id) ?? r.parent_id,
        r.slug,
        'CREATED',
        '',
      ].join(','),
    );
    const report = [header, ...lines].join('\n');

    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    fs.writeFileSync(OUTPUT_PATH, report, 'utf8');

    console.log(`WROTE ${OUTPUT_PATH} (${lines.length} rows)`);
    console.log(`counts: rows=${rows.length}, parentless=${parentless.length}, total=${countRows.n}, adopted=${adopted.n}, already=${already.n}`);
  } finally {
    db.close();
  }
}

main();
