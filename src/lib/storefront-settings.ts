import getDb from './db';

function setting(key: string): string {
  try {
    const row = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(key) as {value?: string} | undefined;
    return String(row?.value ?? '').trim();
  } catch {
    return '';
  }
}

export function measurementId(value: unknown) {
  const id = String(value ?? '').trim().toUpperCase();
  return /^G-[A-Z0-9]{6,16}$/.test(id) && !/^G-X+$/.test(id) ? id : '';
}

export function analyticsId() {
  return measurementId(setting('analytics_id')) || measurementId(process.env.NEXT_PUBLIC_ANALYTICS_ID);
}

// Identify a retailer's copy of this exact SKU. An unrelated publisher URL,
// including a canonical for another edition, remains an editorial choice.
export function retailerCopy(slug: string, raw: unknown) {
  const code = /-(mp\d{10,20})$/i.exec(slug)?.[1];
  if (!code || typeof raw !== 'string') return false;
  try {
    const url = new URL(raw);
    return /^(www\.)?tatacliq\.com$/i.test(url.hostname) &&
      url.pathname.toLowerCase().replace(/\/+$/, '').endsWith('/p-' + code.toLowerCase());
  } catch {
    return false;
  }
}

export function preserveRetailerCanonicals(): boolean {
  return setting('retailer_canonicals') === 'preserve';
}

// A bulk caller can read this setting once instead of querying it for every SKU.
export function editorialCanonical(slug: string, stored: unknown, preserve?: boolean) {
  if (retailerCopy(slug, stored) && !(preserve ?? preserveRetailerCanonicals())) return '';
  return stored;
}
