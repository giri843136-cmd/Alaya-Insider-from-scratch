import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('next/font/local', () => ({ __esModule: true, default: () => ({ variable: 'font' }) }));
jest.mock('next/headers', () => ({ headers: async () => new Headers() }));
jest.mock('next/script', () => ({ __esModule: true, default: () => null }));
jest.mock('@/lib/onelink-server', () => ({ getOneLinkSrcs: () => [] }));
jest.mock('@/lib/structured-data', () => ({
  getSiteIdentity: () => ({}),
  organizationNode: () => ({}),
  webSiteNode: () => ({}),
  jsonLdGraph: () => ({}),
  safeJsonLd: () => '{}',
}));
jest.mock('@/components/analytics/ConsentAnalytics', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/public/AgentTools', () => ({ __esModule: true, default: () => null }));

import RootLayout from '../layout';

test('the current Impact verification tag renders once in the document head', async () => {
  const html = renderToStaticMarkup(await RootLayout({ children: createElement('main', null, 'Page') }));
  const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] || '';
  const tags = head.match(/<meta name="impact-site-verification"[^>]*\/>/g) || [];
  expect(tags).toEqual(['<meta name="impact-site-verification" value="9caad47c-ed44-46c6-b89e-90669417d4a2"/>']);
  expect(html).not.toContain('31825b63-f89d-4965-bce6-6cf30eb82fcd');
});
