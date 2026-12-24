import { GET } from '../../app/(public)/looks/maison-edit/route';
import { existsSync } from 'node:fs';

const url='https://alayainsider.com/looks/maison-edit';
function visit(nonce:string) {
  return GET(new Request(url,{headers:{
    'x-nonce':nonce,
    'content-security-policy':"script-src 'nonce-"+nonce+"'",
  }}));
}
describe('Maison Edit fitting room',()=>{
  it('uses a fresh page nonce and never caches the nonce-bearing document',async()=>{
    for(const nonce of ['a'.repeat(32),'B'.repeat(32)]){
      const response=await visit(nonce);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toContain('no-store');
      expect(response.headers.get('X-Robots-Tag')).toContain('noindex');
      expect(await response.text()).toContain('<script nonce="'+nonce+'">');
    }
  });
  it('rejects absent, malformed or mismatched nonce headers',async()=>{
    expect((await GET(new Request(url))).status).toBe(406);
    expect((await visit('bad"nonce')).status).toBe(406);
    expect((await GET(new Request(url,{headers:{'x-nonce':'a'.repeat(32),'content-security-policy':"script-src 'self'"}}))).status).toBe(406);
  });
  it('ships the complete sample wardrobe and keeps it separate from checkout',async()=>{
    const html=await (await visit('z'.repeat(32))).text();
    expect(html).toContain('Demo · Sample prices');
    expect(html).toContain('href="/looks"');
    expect(html).not.toMatch(/https?:\/\/|\/api\//);
    expect(html.match(/data:image\/png;base64,/g)).toHaveLength(8);
    for(const key of ['base','t2','t3','k2','k3','s2','s3','g2','g3','prod','room']){
      expect(existsSync('public/studio/maison/'+key+'.webp')).toBe(true);
    }
  });
});
