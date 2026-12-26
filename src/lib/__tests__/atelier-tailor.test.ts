import {Group,Mesh} from 'three';
import {cut,tailor} from '../../components/looks/tailor';
import {fabricSample} from '../fabric-sample';
import {clothing,type Piece,type Role} from '../wardrobe';

function piece(role:Role,name:string):Piece{return {role,name,slug:'sample',image:'/example.webp',shade:'navy'};}
test('new titles change the hem, shape, sleeve and neckline independent of slug',()=>{
  const gown=cut(piece('dress','Sleeveless pleated maxi gown'));
  const mini=cut(piece('dress','Long sleeve V-neck mini sheath dress'));
  expect(gown.hem).toBeLessThan(mini.hem);
  expect(gown.sleeve).toBe(0);
  expect(gown.pleats).toBe(true);
  expect(mini).toMatchObject({sleeve:3,slim:true,neck:'v'});
  expect(cut(piece('jeans','Wide leg denim jeans')).wide).toBe(true);
});
test.each(clothing)('produces finite geometry and UVs for %s',role=>{
  const group=new Group(),sku=piece(role,role);
  const mats=tailor(group,[sku],false);
  expect(mats.has(sku)).toBe(true);
  for(const item of group.children){
    const geo=(item as Mesh).geometry;
    for(const name of ['normal','position','uv'])expect(geo.getAttribute(name).array.every(Number.isFinite)).toBe(true);
    geo.dispose();
  }
  mats.forEach(m=>m.dispose());
});
test('only accepts an interior sample matching the garment',()=>{
  const rgb=new Uint8Array(256*256*3).fill(255);
  expect(fabricSample(rgb,'#ffffff',false)).toBeNull();
  for(let y=68;y<157;y++)for(let x=76;x<172;x++)rgb.set([43,53,110],(y*256+x)*3);
  expect(fabricSample(rgb,'#2b356e',false)).toHaveLength(36*36*3);
  expect(fabricSample(rgb,'#d83642',false)).toBeNull();
  expect(fabricSample(rgb,'',false)).toBeNull();
});
