import sharp from 'sharp';
import type {NextRequest} from 'next/server';
import {GET} from '@/app/api/looks/fabric/route';
import {fetchRemoteImage} from '../image-intake';

const mockRead=jest.fn();
jest.mock('../init',()=>({ensureDbReady:jest.fn()}));
jest.mock('../db',()=>({__esModule:true,default:()=>({prepare:()=>({get:mockRead})})}));
jest.mock('../rate-limit',()=>({getClientIP:()=>'',rateLimit:()=>({allowed:true})}));
jest.mock('../image-intake',()=>({fetchRemoteImage:jest.fn()}));
jest.mock('../discovery/vector-index',()=>({readProductImage:jest.fn()}));
jest.mock('../supplier-photo-lookup',()=>({photoResolver:()=>(row:{primary_image:string})=>row.primary_image}));
const row={slug:'blue-dress',name:'Navy midi dress',primary_image:'https://img.tatacliq.com/images/i34/437Wx649H/MP000000032463137_437Wx649H_202609251016131.jpeg'};
function request(item:string){
  return GET({nextUrl:new URL('https://example.org/api/looks/fabric?item='+encodeURIComponent(item))} as NextRequest);
}
test('reject paths and unpublished items before requesting photos',async()=>{
  expect((await request('../file')).status).toBe(204);
  expect((await request('unknown')).status).toBe(204);
  expect(fetchRemoteImage).not.toHaveBeenCalled();
});
test('discard a changed listing, then serve only a swatch of the verified import',async()=>{
  const input=Buffer.alloc(256*256*3,255);
  for(let y=65;y<162;y++)for(let x=65;x<177;x++)input.set([39,57,86],(y*256+x)*3);
  const bytes=await sharp(input,{raw:{width:256,height:256,channels:3}}).png().toBuffer();
  jest.mocked(fetchRemoteImage).mockResolvedValue({ok:true,bytes,mime:'image/png'});
  mockRead.mockReturnValueOnce(row).mockReturnValueOnce(undefined).mockReturnValue(row);
  expect((await request(row.slug)).status).toBe(204);
  const response=await request(row.slug);
  expect(fetchRemoteImage).toHaveBeenCalledTimes(2);
  expect(mockRead).toHaveBeenCalledTimes(5);
  expect(response.status).toBe(200);
  expect((await response.arrayBuffer()).byteLength).toBe(3888);
  mockRead.mockReturnValue(undefined);
  expect((await request(row.slug)).status).toBe(204);
},20000);

test('only an approved unchanged supplier photo can be sampled by a browser',async()=>{
  const other={...row,slug:'new-dress',primary_image:row.primary_image.replace('2137','2138')};
  mockRead.mockReturnValue(other);
  jest.mocked(fetchRemoteImage).mockResolvedValue({ok:false,reason:'unavailable'});
  for(let i=0;i<2;i++){
    const response=await request(other.slug);
    expect(response.status).toBe(204);
    expect(response.headers.get('X-Atelier-Photo')).toBe(encodeURIComponent(other.primary_image));
  }
  mockRead.mockReturnValue(undefined);
  expect((await request(other.slug)).headers.has('X-Atelier-Photo')).toBe(false);
});
