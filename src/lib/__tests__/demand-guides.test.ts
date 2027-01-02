import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buyingNoteForQuery,buyingNotes,measurementDifference} from '@/lib/buying-notes';
import SetupChecklist,{setupPlans} from '@/components/showroom/SetupChecklist';
import {knownSearchCorrection,expandSearchAliases} from '@/lib/search-aliases';
import {existsSync,statSync,readFileSync} from 'node:fs';

test('measured customer spellings correct only the verified whole query',()=>{
  expect(knownSearchCorrection(' BANGELS ')).toBe('bangles');
  expect(expandSearchAliases('bangels')).toBe('bangles');
  expect(expandSearchAliases('bangels box')).toBe('bangels box');
  expect(expandSearchAliases('constructor')).toBe('constructor');
});
test('measurement tool subtracts base from clear space; other guides compare listed to reference',()=>{
  expect(measurementDifference('22','16','first-minus-second')).toBe(6);
  expect(measurementDifference('16','22','first-minus-second')).toBe(-6);
  expect(measurementDifference('58','60')).toBe(2);
  expect(measurementDifference('24.5','25')).toBe(0.5);
  expect(measurementDifference('','25')).toBeNull();
  expect(measurementDifference('Infinity','25')).toBeNull();
  expect(buyingNotes.find(g=>g.slug==='reading-lamp-placement')).toMatchObject({difference:'first-minus-second'});
});
test.each([['socks','sock-size-and-fit'],['bangels','bangle-size-guide'],['bangles','bangle-size-guide'],['black pants','trouser-fit-guide'],['belt','belt-fit-guide'],['reading lamp','reading-lamp-placement'],['packing cubes','travel-organiser-fit'],['travel organizer','travel-organiser-fit'],['toiletry bag','travel-organiser-fit']])('%s has relevant advice but not a stock claim',(q,slug)=>{
  expect(buyingNoteForQuery(q)?.slug).toBe(slug);
});
test.each(['bangle box','kurta with pants','bath robe with belt','sock organizer','kitchen organizer','water bottle'])('%s does not get an unrelated fit guide',q=>expect(buyingNoteForQuery(q)).toBeUndefined());
test.each(['phone','washer'] as const)('%s setup has six specific shopping categories and a private checklist',kind=>{
  expect(setupPlans[kind].items).toHaveLength(6);
  expect(setupPlans[kind].fields).toHaveLength(4);
  const html=renderToStaticMarkup(React.createElement(SetupChecklist,{kind}));
  expect(html).toContain('not a verified compatibility list');
  expect(html).toContain('Notes stay on this device');
  expect((html.match(/href="\/search\?q=/g)||[])).toHaveLength(6);
});
test('the optimized cinematic cover is a new asset, keeping the original',()=>{
  expect(existsSync('public/studio/cover.webp')).toBe(true);
  expect(statSync('public/studio/cover-cinematic.webp').size).toBeLessThan(statSync('public/studio/cover.webp').size);
  expect(readFileSync('src/components/showroom/Studio.tsx','utf8')).toContain('/studio/cover-cinematic.webp');
});
