/**
 * Small, dependency-free allowlist sanitizer for admin-authored article and
 * legal-page HTML. The input remains HTML so the editor's semantic formatting
 * is preserved, but the browser only receives explicitly permitted elements
 * and attributes. CSS, event handlers, SVG, embeds and active content are not
 * preserved. Unknown harmless wrapper tags are unwrapped.
 *
 * This is deliberately server-only and must be applied immediately before
 * dangerouslySetInnerHTML. It is not a general-purpose HTML templating engine.
 */

type Attribute = { name: string; value: string };
type Token =
  | { type: 'text'; value: string; next: number }
  | { type: 'start'; name: string; attrs: Attribute[]; selfClosing: boolean; next: number }
  | { type: 'end'; name: string; attrs: Attribute[]; selfClosing: boolean; next: number }
  | { type: 'skip'; next: number };

const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'address', 'article', 'aside', 'b', 'blockquote', 'br', 'caption',
  'cite', 'code', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption',
  'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins',
  'kbd', 'li', 'main', 'mark', 'ol', 'p', 'pre', 'q', 's', 'samp', 'section', 'small',
  'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'tr', 'u', 'ul', 'var',
]);
const VOID_TAGS = new Set(['br', 'hr', 'img']);
const DROP_CONTENT_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input',
  'button', 'textarea', 'select', 'option', 'template', 'noscript', 'canvas',
  'video', 'audio', 'source', 'applet', 'portal', 'base', 'meta', 'link', 'head',
]);
const RAW_TEXT_DROP_TAGS = new Set(['script', 'style', 'textarea', 'title', 'xmp']);

function readTag(input: string, start: number): Token | null {
  if (input.startsWith('<!--', start)) {
    const end = input.indexOf('-->', start + 4);
    return { type: 'skip', next: end < 0 ? input.length : end + 3 };
  }
  if (input.startsWith('<![CDATA[', start)) {
    const end = input.indexOf(']]>', start + 9);
    return { type: 'skip', next: end < 0 ? input.length : end + 3 };
  }

  let i = start + 1;
  let closing = false;
  if (input[i] === '/') {
    closing = true;
    i += 1;
  }
  if (input[i] === '!' || input[i] === '?') {
    const end = input.indexOf('>', i + 1);
    return { type: 'skip', next: end < 0 ? input.length : end + 1 };
  }

  const nameStart = i;
  while (i < input.length && /[A-Za-z0-9:-]/.test(input[i])) i += 1;
  if (i === nameStart) return null;
  const name = input.slice(nameStart, i).toLowerCase();

  const attrTextStart = i;
  let quote = '';
  while (i < input.length) {
    const char = input[i];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      break;
    }
    i += 1;
  }
  if (i >= input.length) return null;
  const inside = input.slice(attrTextStart, i);
  const selfClosing = /\/\s*$/.test(inside);
  return {
    type: closing ? 'end' : 'start',
    name,
    attrs: closing ? [] : parseAttributes(inside.replace(/\/\s*$/, '')),
    selfClosing,
    next: i + 1,
  };
}

function parseAttributes(input: string): Attribute[] {
  const attrs: Attribute[] = [];
  let i = 0;
  while (i < input.length) {
    while (i < input.length && /\s|\//.test(input[i])) i += 1;
    if (i >= input.length) break;
    const start = i;
    while (i < input.length && !/[\s=/>]/.test(input[i])) i += 1;
    if (i === start) { i += 1; continue; }
    const name = input.slice(start, i).toLowerCase();
    while (i < input.length && /\s/.test(input[i])) i += 1;
    let value = '';
    if (input[i] === '=') {
      i += 1;
      while (i < input.length && /\s/.test(input[i])) i += 1;
      const quote = input[i] === '"' || input[i] === "'" ? input[i++] : '';
      const valueStart = i;
      if (quote) {
        while (i < input.length && input[i] !== quote) i += 1;
        value = input.slice(valueStart, i);
        if (input[i] === quote) i += 1;
      } else {
        while (i < input.length && !/[\s>]/.test(input[i])) i += 1;
        value = input.slice(valueStart, i);
      }
    }
    attrs.push({ name, value });
  }
  return attrs;
}

function escapeText(value: string): string {
  return value.replace(/</g, '&lt;');
}
function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 2048 || /[\u0000-\u0020\\]/.test(value)) return null;
  if (value.startsWith('#')) return value;
  if (/^\/(?!\/)/.test(value) || /^\.\.?\//.test(value) || value.startsWith('?')) {
    if (/^[^?#]*:/.test(value)) return null;
    return value;
  }
  if (/^(mailto|tel):/i.test(value)) return value;
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function safeImageSrc(raw: string): string | null {
  const value = safeHref(raw);
  if (!value) return null;
  if (value.startsWith('/images/') || value.startsWith('/api/uploads/')) return value;
  if (/^https:\/\//i.test(value)) return value;
  return null;
}

function cleanAttributes(name: string, attrs: Attribute[]): string {
  const out = new Map<string, string>();
  for (const attr of attrs) {
    const key = attr.name;
    const value = attr.value.trim();
    if (!value || key.startsWith('on') || key.startsWith('data-') || key === 'style' || key === 'srcset') continue;

    if (key === 'id' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value)) {
      out.set('id', value);
    } else if (key === 'class' && name === 'a') {
      // Preserve only known product-marker styling emitted by the renderer.
      const safeClasses = new Set(['text-accent', 'underline', 'underline-offset-2', 'font-medium']);
      const classes = value.split(/\s+/).filter((token) => safeClasses.has(token));
      if (classes.length) out.set('class', [...new Set(classes)].join(' '));
    } else if (key === 'title' && value.length <= 200 && ['a', 'abbr', 'dfn', 'img'].includes(name)) {
      out.set('title', value);
    } else if (key === 'href' && name === 'a') {
      const href = safeHref(value);
      if (href) out.set('href', href);
    } else if (key === 'target' && name === 'a' && value === '_blank') {
      out.set('target', '_blank');
    } else if (key === 'rel' && name === 'a') {
      // Only safe relation tokens are retained; noopener is always added below.
      const rel = value.split(/\s+/).filter((token) => /^(nofollow|sponsored|ugc)$/i.test(token));
      if (rel.length) out.set('rel', rel.join(' '));
    } else if (key === 'src' && name === 'img') {
      const src = safeImageSrc(value);
      if (src) out.set('src', src);
    } else if (key === 'alt' && name === 'img') {
      out.set('alt', value.slice(0, 300));
    } else if (['width', 'height', 'colspan', 'rowspan', 'start', 'value'].includes(key)
      && ['img', 'td', 'th', 'ol', 'li'].includes(name)
      && /^\d{1,4}$/.test(value)) {
      out.set(key, value);
    } else if (key === 'scope' && name === 'th' && /^(row|col|rowgroup|colgroup)$/i.test(value)) {
      out.set('scope', value.toLowerCase());
    }
  }

  if (name === 'a' && out.get('target') === '_blank') {
    const prior = out.get('rel') || '';
    out.set('rel', [...new Set([...prior.split(/\s+/).filter(Boolean), 'noopener', 'noreferrer'])].join(' '));
  }
  if (name === 'img' && !out.has('src')) return '';
  return Array.from(out.entries()).map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`).join('');
}

/**
 * Sanitize stored HTML for public rendering. An omitted / malformed tag is
 * treated as text where possible; dangerous containers drop their contents.
 */
export function sanitizeEditorialHtml(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0) return '';
  // Bound worst-case CPU and response size. Content this large must be edited
  // into a normal article rather than sent to every visitor.
  if (input.length > 1_000_000) input = input.slice(0, 1_000_000);

  const source = input as string;
  const output: string[] = [];
  const openTags: string[] = [];
  const dropTags: string[] = [];
  let i = 0;

  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt < 0) {
      if (dropTags.length === 0) output.push(escapeText(source.slice(i)));
      break;
    }
    if (lt > i && dropTags.length === 0) output.push(escapeText(source.slice(i, lt)));

    const token = readTag(source, lt);
    if (!token) {
      if (dropTags.length === 0) output.push('&lt;');
      i = lt + 1;
      continue;
    }
    i = token.next;
    if (token.type === 'skip') continue;

    if (dropTags.length > 0) {
      if (token.type === 'start' && DROP_CONTENT_TAGS.has(token.name) && !token.selfClosing) {
        dropTags.push(token.name);
      } else if (token.type === 'end') {
        const index = dropTags.lastIndexOf(token.name);
        if (index >= 0) dropTags.splice(index);
      }
      continue;
    }

    if (token.type === 'start' && DROP_CONTENT_TAGS.has(token.name)) {
      if (RAW_TEXT_DROP_TAGS.has(token.name)) {
        const close = new RegExp(`<\\/\\s*${token.name}\\s*>`, 'ig');
        close.lastIndex = i;
        const match = close.exec(source);
        i = match ? close.lastIndex : source.length;
      } else if (!token.selfClosing) {
        dropTags.push(token.name);
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(token.name)) continue;

    if (token.type === 'start') {
      // Browsers close an open anchor when a second anchor starts. Mirror that
      // rule so malformed editor output cannot create nested interactive links.
      if (token.name === 'a') {
        const anchorIndex = openTags.lastIndexOf('a');
        if (anchorIndex >= 0) {
          for (let k = openTags.length - 1; k >= anchorIndex; k -= 1) {
            output.push(`</${openTags[k]}>`);
          }
          openTags.length = anchorIndex;
        }
      }

      const attributes = cleanAttributes(token.name, token.attrs);
      if (token.name === 'img' && attributes === '') continue;
      output.push(`<${token.name}${attributes}>`);
      if (!VOID_TAGS.has(token.name) && !token.selfClosing) openTags.push(token.name);
      else if (token.selfClosing && !VOID_TAGS.has(token.name)) output.push(`</${token.name}>`);
    } else {
      const index = openTags.lastIndexOf(token.name);
      if (index >= 0) {
        for (let k = openTags.length - 1; k >= index; k -= 1) {
          output.push(`</${openTags[k]}>`);
        }
        openTags.length = index;
      }
    }
  }

  for (let k = openTags.length - 1; k >= 0; k -= 1) output.push(`</${openTags[k]}>`);
  return output.join('');
}
