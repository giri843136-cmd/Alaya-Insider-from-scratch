import { isAmazonHost } from './outbound-url';

/** True for any Amazon address, including its short-link hosts. */
export function isAmazonUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const host = new URL(value.trim()).hostname.toLowerCase();
    return isAmazonHost(host) || /(?:^|\.)(?:amazon\.|amzn\.)|(?:^|\.)link\.amazon$/.test(host);
  } catch { return false; }
}
