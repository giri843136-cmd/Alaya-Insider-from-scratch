import {fitting,referenceCut} from '../fitting';
import {tailoring,previewFor} from '../look-preview';
import {type Piece} from '../wardrobe';

test.each([
  ['Women’s sleeveless V-neck mini dress',{pants:false,sleeve:'none',neck:'v',hem:.61}],
  ['Long-sleeve navy midi dress',{hem:.24,sleeve:'long'}],
  ['Women’s wide leg jumpsuit',{pants:true,wide:true}],
  ['Green kurta palazzo set',{pants:true,wide:true,kurta:true}],
  ['Flared lehenga',{shape:-.18,pants:false}],
  ['Rose silk saree',{drape:true,pants:false}],
  ['Black jeans',{pants:true,trouser:'#212121'}],
  ['White shirt dress',{pants:false}],
  ['Striped dress shirt',{buttons:true,pants:true}],
  ['Denim jacket',{buttons:true,sleeve:'long'}],
])('maps %s to its own silhouette',(name,expected)=>{
  const match=fitting(name)!;
  expect(tailoring(referenceCut(match.garment,name),name,'#212121')).toMatchObject(expected);
});
test('adult mini hemlines do not enable children or non-garments',()=>{
  for(const name of ['Toddler mini dress','Kids mini dress','Watch strap','Dress fabric','Dress socks'])expect(fitting(name)).toBeNull();
});
test('a swap keeps the top and applies the selected bottom separately',()=>{
  const top:Piece={role:'top',name:'Red long sleeve top',shade:'red',image:'',slug:'top'};
  const skirt:Piece={role:'skirt',name:'Blue midi skirt',shade:'blue',image:'',slug:'skirt'};
  expect(previewFor([top,skirt],false)).toMatchObject({color:'#b63332',bottom:'#517ba7',pants:false,hem:.24,sleeve:'long'});
  expect(previewFor([top,{...skirt,role:'jeans',name:'Blue jeans'}],false)).toMatchObject({color:'#b63332',trouser:'#517ba7',pants:true});
});
