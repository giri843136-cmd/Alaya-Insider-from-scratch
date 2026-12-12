import fs from 'node:fs';
import path from 'node:path';
import { sanitizeEditorialHtml } from '@/lib/sanitize-editorial-html';

describe('editorial HTML sanitization', () => {
  it('preserves common semantic editor formatting', () => {
    expect(sanitizeEditorialHtml('<h2>Buying guide</h2><p>Hello <strong>world</strong> and <em>friends</em>.</p><ul><li>One</li><li>Two</li></ul>'))
      .toBe('<h2>Buying guide</h2><p>Hello <strong>world</strong> and <em>friends</em>.</p><ul><li>One</li><li>Two</li></ul>');
  });

  it('removes executable content and its children', () => {
    const clean = sanitizeEditorialHtml('<p>Before</p><script>alert(1)</script><style>body{display:none}</style><iframe src="https://evil.example">secret</iframe><p>After</p>');
    expect(clean).toContain('Before');
    expect(clean).toContain('After');
    expect(clean).not.toMatch(/alert\(|display:none|secret|iframe|script|style/i);
  });

  it('drops event handlers, styles and untrusted attributes', () => {
    const clean = sanitizeEditorialHtml('<p onclick="alert(1)" style="background:url(javascript:alert(1))" data-x="x">Safe</p>');
    expect(clean).toBe('<p>Safe</p>');
  });

  it('rejects javascript, data and protocol-relative links but preserves safe HTTPS and local links', () => {
    const clean = sanitizeEditorialHtml(
      '<a href="javascript:alert(1)">bad</a><a href="&#x6a;avascript:alert(2)">entity</a><a href="//evil.example">external-protocol</a><a href="https://example.com/path" target="_blank">good</a><a href="/product/example">internal</a>',
    );
    expect(clean).toContain('<a>bad</a>');
    expect(clean).toContain('<a>entity</a>');
    expect(clean).toContain('<a>external-protocol</a>');
    expect(clean).toContain('href="https://example.com/path" target="_blank" rel="noopener noreferrer"');
    expect(clean).toContain('href="/product/example"');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('//evil.example');
  });

  it('allows only safe image sources and strips unsafe image elements', () => {
    const clean = sanitizeEditorialHtml(
      '<img src="/api/uploads/a.webp" alt="Product"><img src="data:image/svg+xml,evil" alt="bad"><img src="//evil.example/tracker" alt="bad">',
    );
    expect(clean).toContain('<img src="/api/uploads/a.webp" alt="Product">');
    expect(clean.match(/<img/g)).toHaveLength(1);
  });

  it('removes SVG, MathML, object and form content', () => {
    const clean = sanitizeEditorialHtml('<svg><script>alert(1)</script><text>icon</text></svg><math><mi>x</mi></math><object>object-data</object><form>form-data</form><p>safe</p>');
    expect(clean).toBe('<p>safe</p>');
  });

  it('preserves only approved product-marker link styling', () => {
    const clean = sanitizeEditorialHtml('<a href="/product/muji" class="text-accent underline underline-offset-2 font-medium fixed inset-0" onclick="alert(1)">MUJI</a>');
    expect(clean).toBe('<a href="/product/muji" class="text-accent underline underline-offset-2 font-medium">MUJI</a>');
    expect(clean).not.toContain('fixed');
  });

  it('closes malformed allowed markup without leaving an open element', () => {
    expect(sanitizeEditorialHtml('<p><strong>unfinished')).toBe('<p><strong>unfinished</strong></p>');
    expect(sanitizeEditorialHtml('<a href="https://example.com"><strong>one<a href="/two">two</a>'))
      .toBe('<a href="https://example.com/"><strong>one</strong></a><a href="/two">two</a>');
  });

  it('is applied at both public HTML trust boundaries', () => {
    const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
    expect(read('src/app/(public)/[slug]/page.tsx')).toContain('sanitizeEditorialHtml(contentHtml)');
    expect(read('src/app/(public)/journal/[slug]/page.tsx')).toContain('sanitizeEditorialHtml(renderArticleMarkers(article.content).html)');
    const product = read('src/app/(public)/product/[slug]/page.tsx');
    expect(product).toContain('safeJsonLd(buildProductSchema(product))');
    expect(product).not.toContain('JSON.stringify(buildProductSchema(product))');
  });
});
