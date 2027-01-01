import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import SupplierImg from '../../components/public/SupplierImg';

test('the supplier CDN remains browser-direct, and only the requested lead photo starts eagerly',()=>{
  const props={src:'https://img.tatacliq.com/sample.jpg',alt:'Product',name:'Product'};
  const first=renderToStaticMarkup(createElement(SupplierImg,{...props,priority:true}));
  const below=renderToStaticMarkup(createElement(SupplierImg,props));
  expect(first).toMatch(/<img[^>]*loading="eager"[^>]*fetchPriority="high"/i);
  expect(below).toMatch(/<img[^>]*loading="lazy"[^>]*fetchPriority="auto"/i);
  expect(first).toContain('referrerPolicy="no-referrer"');
  expect(below).toContain('https://img.tatacliq.com/sample.jpg');
});
test('product links remain ordinary links without a background prefetch stampede',()=>{
  const page=readFileSync('src/app/(public)/products/page.tsx','utf8');
  const card=readFileSync('src/components/public/ProductCard.tsx','utf8');
  const more=readFileSync('src/app/(public)/products/LoadMore.tsx','utf8');
  const board=readFileSync('src/components/looks/LookBoard.tsx','utf8');
  expect(page).toContain('priorityImage={i === 0}');
  expect(more).not.toContain('priorityImage');
  expect(card.match(/<Link href=\{href\} prefetch=\{false\}/g)).toHaveLength(3);
  expect(board).toContain('<Picture item={piece} priority={i===0}/>');
});
