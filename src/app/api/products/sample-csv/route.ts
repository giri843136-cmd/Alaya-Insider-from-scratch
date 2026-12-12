import { NextRequest, NextResponse } from 'next/server';
import { SAMPLE_CSV } from '@/lib/product-import';


export async function GET(req: NextRequest) {
  const mode = new URL(req.url).searchParams.get('mode');

  // mode=view: render as a full HTML page with a save button and the raw text
  if (mode === 'view') {
    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Sample Products CSV</title>
<style>
  body { font-family: -apple-system, sans-serif; max-width: 900px; margin: 40px auto; padding: 0 20px; color: #1a1a1a; }
  h1 { font-size: 18px; }
  p { font-size: 13px; color: #666; }
  textarea { width: 100%; height: 300px; font-family: monospace; font-size: 11px; padding: 12px; border: 1px solid #ddd; border-radius: 6px; margin: 16px 0; }
  .btn { display: inline-block; padding: 10px 20px; background: #1a1a2e; color: #fff; border: none; border-radius: 6px; font-size: 14px; cursor: pointer; margin-right: 8px; text-decoration: none; }
  .btn:hover { background: #16213e; }
  .btn-outline { background: #fff; color: #333; border: 1px solid #ddd; }
  .btn-outline:hover { border-color: #1a1a2e; color: #1a1a2e; }
  .status { font-size: 13px; color: #16a34a; margin-left: 8px; display: none; }
</style></head><body>
<h1>Sample Products Import CSV</h1>
<p>Copy this content and paste into Excel or Google Sheets. Edit with your products, save as .csv, and upload in the admin panel.</p>
<p><strong>Placement:</strong> <code>department</code> &rarr; <code>category</code> &rarr; <code>subcategory</code> &mdash; the same three levels, in the same order, as the product editor. Leave <code>department</code> blank and the sheet is read exactly as it always was: <code>category</code> is the most specific node and <code>subcategory</code> the branch it sits in. Every name must already exist; the importer never creates categories. A <code>subcategory</code> in the wrong branch is dropped with a warning; a <code>category</code> outside the named department is refused.</p>
<div style="margin: 16px 0;">
  <button class="btn" onclick="copyCSV()">Copy All to Clipboard</button>
  <button class="btn btn-outline" onclick="selectAll()">Select All</button>
  <span class="status" id="status">✓ Copied!</span>
</div>
<textarea id="csv" readonly onclick="this.select()">${SAMPLE_CSV.replace(/</g, '&lt;')}</textarea>
<p><strong>Tip:</strong> After pasting into Google Sheets, use Data → Split text to columns (delimiter: comma).</p>
<p style="margin-top:24px"><a href="/admin/import" style="color:#1a1a2e">← Back to Import</a></p>
<script>
function copyCSV() {
  var ta = document.getElementById('csv');
  ta.select();
  document.execCommand('copy');
  try { navigator.clipboard.writeText(ta.value); } catch(e) {}
  var s = document.getElementById('status');
  s.style.display = 'inline';
  setTimeout(function(){ s.style.display = 'none'; }, 2000);
}
function selectAll() {
  document.getElementById('csv').select();
}
</script></body></html>`;

    return new NextResponse(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  // Default: force download
  return new NextResponse(SAMPLE_CSV, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="sample-products-import.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
