import {fittingFiles,heightFor} from '../fitted-outfit';
import type {Piece} from '../wardrobe';
test('only fully mapped outfits activate a fitted rig, and every swap changes the file set',()=>{
  const piece=(slug:string):Piece=>({slug,role:'sandal',name:slug,shade:'',image:'/test.webp'});
  const slots=['blue','tan','gold'];
  expect(fittingFiles([piece('blue'),piece('unknown')],false,slots)).toEqual([]);
  expect(fittingFiles([piece('blue'),piece('tan')],false,slots)).toEqual([
    '/studio/fitting/women/body.glb','/studio/fitting/women/items/blue.glb','/studio/fitting/women/items/tan.glb']);
  expect(fittingFiles([piece('blue'),piece('gold')],true,slots).at(-1)).toBe('/studio/fitting/men/items/gold.glb');
  expect(heightFor('pendant')).toBeLessThan(heightFor('sandal'));
});
