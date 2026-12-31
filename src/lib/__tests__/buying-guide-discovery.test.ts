import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import BuyingGuideLinks from '@/components/public/BuyingGuideLinks';
import { buyingNotes } from '@/lib/buying-notes';

test('the measurement guides are visible descriptive HTML links, not client-only actions', () => {
  const html = renderToStaticMarkup(React.createElement(BuyingGuideLinks));
  expect(html).toContain('Measure before you buy');
  for (const guide of buyingNotes) {
    expect(html).toContain('href="/buying-guides/' + guide.slug + '"');
    expect(html).toContain(guide.title.replaceAll("'", '&#x27;'));
  }
  expect(html).toContain('href="/journal"');
});

test('the homepage and unfiltered first journal page surface the existing guides', () => {
  const home = fs.readFileSync(path.join(process.cwd(),'src/app/(public)/page.tsx'),'utf8');
  const journal = fs.readFileSync(path.join(process.cwd(),'src/app/(public)/journal/(index)/page.tsx'),'utf8');
  expect(home).toContain('<BuyingGuideLinks />');
  expect(journal).toContain('!activeCategory && !searchQ && page === 1 && <BuyingGuideLinks showJournalLink={false} />');
  expect(renderToStaticMarkup(React.createElement(BuyingGuideLinks, { showJournalLink: false }))).not.toContain('href="/journal"');
});
