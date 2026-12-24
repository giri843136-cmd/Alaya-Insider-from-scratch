import Database from 'better-sqlite3';
import { atelierMatches } from '../atelier-matches';

function matches(term: string, style: string, names: string[]) {
  const query = atelierMatches('fashion', term, style)!;
  const db = new Database(':memory:');
  try {
    db.exec('CREATE TABLE products(name TEXT)');
    for (const name of names) db.prepare('INSERT INTO products VALUES (?)').run(name);
    const order = [...query.rank, 'p.rowid'].join(', ');
    return (db.prepare('SELECT name FROM products p WHERE ' + query.filter.sql + ' ORDER BY ' + order)
      .all(...query.filter.params, ...query.values) as {name:string}[]).map(row => row.name);
  } finally { db.close(); }
}

test('only adult dress titles appear and the chosen length and shade come first', () => {
  const dresses = ['Black Midi Dress', 'Wine Maxi Dress', "Women’s Teal Maxi Dress", 'Blue Gown'];
  const other = ['Dress Shoes', "Men's Dress Shirt", 'Kids T-Shirt', 'Girls Maxi Dress', 'Loafers', 'Dress Material'];
  expect(matches('dress', 'dress-teal-maxi', [...other, ...dresses])).toEqual([dresses[2], dresses[1], dresses[0], dresses[3]]);
  expect(matches('dress', 'dress-midnight-midi', dresses)[0]).toBe(dresses[0]);
});

test('accessory matching rejects incidental items and ranks the selected bag colour', () => {
  const items = ['Brown Tote', 'Ivory Handbag', 'Backpack', 'Jhumka Earrings', 'Kids Blazer', 'Unisex Sunglasses', 'Maxi Dress'];
  expect(matches('handbag', 'handbag-ivory', items)).toEqual([items[1], items[0]]);
  expect(matches('earrings', 'earrings', items)).toEqual([items[3]]);
  expect(matches('sunglasses', 'sunglasses', items)).toEqual([items[5]]);
  expect(matches('dress', 'dress-teal-maxi', ['Belt'])).toEqual([]);
});

test('ordinary catalogue searches keep their existing scope and query handling', () => {
  expect(atelierMatches('fashion', 'dress')).toBeNull();
  expect(atelierMatches('electronics', 'dress', 'dress-teal-maxi')).toBeNull();
  expect(atelierMatches('fashion', 'socks', 'dress-teal-maxi')).toBeNull();
  expect(atelierMatches('fashion', 'constructor', 'constructor')).toBeNull();
});

test('menswear ranks selected shades and excludes unrelated garments and straps', () => {
  const sample=['Basic Shirt','Men’s Ivory Shirt','Girls Shirt','Women’s Shirt Dress','White T-Shirt','Brown Chinos','Leather Loafers','Watch Strap','Men’s Watch'];
  expect(matches('shirt','shirt-ivory',sample)).toEqual([sample[1],sample[0]]);
  expect(matches('trousers','trousers-brown',sample)).toEqual([sample[5]]);
  expect(matches('loafers','loafers',sample)).toEqual([sample[6]]);
  expect(matches('watch','watch',sample)).toEqual([sample[8]]);
});

test('multiword colour names keep the hem in the last position',()=>{
  expect(matches('dress','dress-deep-teal-mini',['Blue Mini Dress','Teal Maxi Dress','Teal Mini Dress'])).toEqual(['Teal Mini Dress','Blue Mini Dress','Teal Maxi Dress']);
  expect(matches('shirt','shirt-royal-blue',['Red Shirt','Blue Shirt'])[0]).toBe('Blue Shirt');
});
