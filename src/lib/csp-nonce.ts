import { headers } from 'next/headers';

/** Return the one-time nonce set by src/proxy.ts for this HTML request. */
export async function getCspNonce(): Promise<string | undefined> {
  return (await headers()).get('x-nonce') || undefined;
}
