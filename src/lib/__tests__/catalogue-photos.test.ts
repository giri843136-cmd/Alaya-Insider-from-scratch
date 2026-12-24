import {existsSync,readFileSync} from 'node:fs';
import {exhibits} from '../../components/showroom/departments';
import {lookIds,looks,referenceFor,roomPhoto} from '../../components/showroom/catalogue-photos';

test('department photos follow slugs regardless of display order',()=>{
  const assets=exhibits.map(([slug])=>roomPhoto(slug));
  expect(assets).toEqual([0,1,2,3,5,12,4,6,7,8,9,10,11,13,14].map(id=>'/studio/r'+id+'.webp'));
  expect(roomPhoto('constructor')).toBe('/studio/cover.webp');
  for(const path of [...assets,...lookIds.map(id=>looks[id].image)])expect(existsSync('public'+path)).toBe(true);
});
test('the outfit board and product links share the same references',()=>{
  expect(referenceFor('sari')).toEqual(referenceFor('saree'));
  expect(referenceFor('saree')).toEqual('saree');
  expect(referenceFor('ethnic')).toEqual('kurta');
  expect(referenceFor('set',false,'Kurta palazzo set')).toEqual('kurta');
  expect(referenceFor('jeans')).toEqual('denim');
  expect(referenceFor('dress')).toEqual('merlot');
  expect(referenceFor('shirt',true)).toEqual('mens');
});
test('public entry points use still photographs',()=>{
  for(const name of ['showroom/Showroom','showroom/Studio','showroom/ReferencePhoto','looks/LookBoard','public/Header','public/ProductCard']){
    const text=readFileSync('src/components/'+name+'.tsx','utf8');
    expect(text).not.toMatch(/\b3D\b|<canvas|<Stage|\.\/viewer|from ['"]three/i);
  }
});
