import Database from 'better-sqlite3';
import {mergeLooks,packLooks,unpackLooks,personalPicks,type SavedLook} from '../closet';
import {roomPicks} from '../room-picks';
import {previewFor} from '../look-preview';
import {parseLookPicks,outfitUrl,type Piece,type Role} from '../wardrobe';

const look:SavedLook={slug:'blue-dress',name:'Personal label',mode:'Work',picks:['tote','watch']};
const piece=(role:Role,shade='',slug:string=role):Piece=>({slug,name:role,role,shade,image:'/photo.jpg'});

test('the link includes only the chosen combination and strips names',()=>{
  const link=packLooks([look,look]);
  expect(link).not.toContain('Personal');
  expect(unpackLooks(link)).toEqual([{slug:'blue-dress',mode:'Work',picks:['tote','watch']}]);
  const full=Array.from({length:40},(_,n)=>({...look,slug:'item-'+n}));
  expect(unpackLooks(packLooks(full))).toHaveLength(40);
  expect(mergeLooks(full,[look])).toEqual({next:full,count:0,full:1});
  expect(mergeLooks([look],[look]).count).toBe(0);
});
test.each(['#closet-v1=4.a.b','#closet-v1=0.a.a','#closet-v1=1.a.b.b','#closet-v1=1.a.//host','#closet-v1=1.a.b~','#closet-v1=0.a.b.c.d.e.f.g.h.i.j','#closet-v1=1.a.','https://other.com'])('reject malformed transfer %s',v=>{
  expect(unpackLooks(v)).toEqual([]);
});
test('personalised suggestions respect pins and stay within allowed options',()=>{
  const slots=[{label:'bag',options:[piece('bag','red'),piece('bag','blue','tote')]},
    {label:'watch',options:[piece('watch','white'),piece('watch','blue','blue-watch')]}];
  expect(personalPicks(slots,[0,0],i=>i===0,[{slug:'tote',name:'Blue Tote'}],[],[])).toEqual([0,1]);
  expect(personalPicks(slots,[0,0],()=>false,[],[],[look])).toEqual([1,0]);
  expect(personalPicks(slots,[1,0],()=>false,[],[],[])).toEqual([1,0]);
});
test('3D styles follow the chosen silhouette, accessory and trouser colours',()=>{
  expect(previewFor([piece('sari')],false)).toMatchObject({drape:true,pants:false});
  expect(previewFor([piece('ethnic','red'),piece('jutti','gold')],false)).toMatchObject({kurta:true,shoe:'#c9a357'});
  expect(previewFor([piece('shirt'),piece('jeans','navy'),piece('watch')],true)).toMatchObject({male:true,trouser:'#273956',watch:true});
  expect(previewFor([{...piece('dress'),name:'Mini dress'},piece('earrings'),piece('bag','black')],false))
    .toMatchObject({hem:0.61,earrings:true,bag:'#2a2928'});
  expect(previewFor([piece('top'),piece('jeans')],false)).toMatchObject({pants:true,trouser:'#354566'});
});
test('related shelves are bounded and keep their original categories',()=>{
  const db=new Database(':memory:');
  try{
    db.exec(`CREATE TABLE categories(id,name);
      INSERT INTO categories VALUES (1,'Home');
      CREATE TABLE products(id INTEGER PRIMARY KEY,slug TEXT UNIQUE,name,category_id DEFAULT 1,
        primary_image,gallery_images,status DEFAULT 'published',deleted_at,availability,india_active DEFAULT 1,global_active DEFAULT 0,
        india_affiliate_url DEFAULT 'https://shop.example/out',global_affiliate_url,us_affiliate_url,global_store_label,created_at,global_market_scope TEXT DEFAULT 'worldwide');
      INSERT INTO products(name,slug,primary_image) VALUES ('Blue planter','plant','/p.jpg'),('Toy print dress','dress','/d.jpg'),
        ('Shoe Espadrille','shoe','/shoe.jpg'),('Drill collar shirt','shirt','/s.jpg'),
        ('Steel planter','unsafe','/t.jpg'),('Red planter','sold','/sold.jpg'),('Planter','draft','/draft.jpg');
      UPDATE products SET india_affiliate_url='javascript:bad' WHERE slug='unsafe';
      UPDATE products SET availability='out_of_stock' WHERE slug='sold';
      UPDATE products SET status='draft' WHERE slug='draft';`);
    expect(roomPicks(db,'__proto__',true)).toBeNull();
    expect(roomPicks(db,'lawn-garden',true)?.items).toEqual([{name:'Blue planter',image:'/p.jpg',category:'Home',slug:'plant'}]);
    for(const slug of ['tools-home-improvement-industrial','toys-games'])expect(roomPicks(db,slug,true)?.items).toEqual([]);
    expect(roomPicks(db,'lawn-garden',false)?.items).toEqual([]);
    const correct='https://img.tatacliq.com/MP1234567_photo.jpg';
    db.prepare("UPDATE products SET slug=?,primary_image=?,gallery_images=? WHERE slug='plant'")
      .run('plant-mp1234567','https://img.tatacliq.com/MP7654321_photo.jpg',JSON.stringify([correct]));
    expect(roomPicks(db,'lawn-garden',true)?.items[0].image).toBe(correct);
    db.prepare("UPDATE products SET gallery_images='[]' WHERE slug='plant-mp1234567'").run();
    expect(roomPicks(db,'lawn-garden',true)?.items).toEqual([]);
  }finally{db.close();}
});
test('nine-piece outfits survive save, share and transfer, even with long slugs',()=>{
  const picks=Array.from({length:8},(_,i)=>'p'.repeat(219)+i);
  const nine={...look,picks};
  const params=new URL(outfitUrl(nine.slug,nine.mode,picks),'https://shop.example').searchParams;
  expect(parseLookPicks(params.get('picks')!)).toEqual(picks);
  expect(parseLookPicks([...picks,'too-many'].join(','))).toEqual([]);
  expect(mergeLooks([], [nine]).next).toEqual([nine]);
  const full=Array.from({length:40},(_,i)=>({...nine,slug:'s'.repeat(218)+i}));
  const rows=unpackLooks(packLooks(full));
  expect(rows).toHaveLength(40);
  expect(rows[39].picks).toEqual(picks);
});
