#!/usr/bin/env python3
"""Bounded, read-only crawl of Alaya's public HTML and sitemap. Python standard library plus pinned defusedxml for safe sitemap parsing.

Run: python3 scripts/seo/crawl.py --out seo-results [--delay 0.2] [--max-pages 1200]
Follows only same-origin public pages; no affiliate, admin, API, query, or image
fetches. Static source taxonomy paths are seeds, not a claim that they are live.
Respects robots.txt for the declared user agent. Run during a quiet period.
"""
import argparse, csv, hashlib, html, json, re, sys, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser
from sitemap_reader import read_sitemaps
from collections import Counter, deque
from html.parser import HTMLParser
from pathlib import Path

BASE = 'https://alayainsider.com'
AGENT = 'AlayaInsiderAudit/1.0'
UA = {'User-Agent': AGENT, 'Accept': 'text/html,application/xml;q=0.9,*/*;q=0.1'}
EXCLUDED = ('/admin', '/api', '/go', '/_next', '/uploads', '/images', '/favicon', '/search', '/saved', '/compare?')
ASSET = re.compile(r'\.(?:jpg|jpeg|png|webp|gif|svg|ico|css|js|xml|json|pdf|txt|woff2?|mp4|webmanifest)$', re.I)

def public_url(value, base=BASE):
    try:
        u = urllib.parse.urlsplit(urllib.parse.urljoin(base, value))
        if u.scheme != 'https' or u.netloc.lower() != 'alayainsider.com' or u.query: return None
        path = u.path or '/'
        if any(path == x or path.startswith(x + '/') for x in EXCLUDED) or ASSET.search(path): return None
        return BASE + path
    except ValueError: return None

def clean(s): return re.sub(r'\s+', ' ', html.unescape(s or '')).strip()

class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.title=''; self.desc=''; self.robots=[]; self.canonical=[]; self.headings=[]; self.links=[]; self.images=[]; self.ld=[]; self.errors=[]; self.text=[]; self._head=None; self._title=False; self._ignore=0; self._json=False; self._buf=''
    def handle_starttag(self, tag, attrs):
        a=dict(attrs); tag=tag.lower()
        if tag=='title': self._title=True
        if tag=='meta':
            name=(a.get('name') or '').lower()
            if name=='description': self.desc=a.get('content','')
            if name in ('robots','googlebot'): self.robots.append(a.get('content',''))
        if tag=='link' and 'canonical' in (a.get('rel') or '').lower().split(): self.canonical.append(a.get('href',''))
        if re.fullmatch('h[1-6]',tag): self._head=[tag,'']
        if tag=='a' and a.get('href'): self.links.append(a['href'])
        if tag=='img': self.images.append({'src':a.get('src',''), 'alt':a.get('alt'), 'width':a.get('width'), 'height':a.get('height'), 'sizes':a.get('sizes')})
        if tag in ('script','style','noscript'):
            self._ignore+=1
            if tag=='script' and (a.get('type') or '').lower()=='application/ld+json': self._json=True;self._buf=''
    def handle_endtag(self, tag):
        tag=tag.lower()
        if tag=='title': self._title=False
        if self._head and tag==self._head[0]: self.headings.append([self._head[0],clean(self._head[1])]);self._head=None
        if tag=='script' and self._json:
            try: self.ld.append(json.loads(self._buf))
            except (ValueError,TypeError) as e: self.errors.append(str(e)[:200])
            self._json=False
        if tag in ('script','style','noscript') and self._ignore: self._ignore-=1
    def handle_data(self, data):
        if self._title:self.title+=data
        if self._head:self._head[1]+=data
        if self._json:self._buf+=data
        if not self._ignore and not self._title:self.text.append(data)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl): return None
opener = urllib.request.build_opener(NoRedirect)

def request(url, limit=5_000_000):
    try: response=opener.open(urllib.request.Request(url,headers=UA),timeout=25)
    except urllib.error.HTTPError as e: response=e
    with response:
        body=response.read(limit + 1)
        return response.status, dict(response.headers.items()), body, len(body)>limit

def safe_redirect(url, robots):
    chain=[]; current=url
    for _ in range(6):
        status, headers, body, too_large=request(current)
        loc=headers.get('Location') or headers.get('location')
        chain.append({'url':current,'status':status,'location':loc or ''})
        if status not in (301,302,303,307,308) or not loc:return current,status,headers,body,too_large,chain
        nxt=public_url(loc,current)
        if not nxt or any(h['url']==nxt for h in chain):return current,status,headers,body,too_large,chain
        if not robots.can_fetch(AGENT,nxt):
            chain[-1]['blocked_by_robots'] = nxt
            return current,status,headers,body,too_large,chain
        current=nxt
    return current,status,headers,body,too_large,chain

def schema_types(obj):
    out=[]
    if isinstance(obj,dict):
        v=obj.get('@type');out.extend(v if isinstance(v,list) else [v] if isinstance(v,str) else [])
        for k,x in obj.items():
            if k!='@type':out.extend(schema_types(x))
    elif isinstance(obj,list):
        for x in obj:out.extend(schema_types(x))
    return out

def seed_queue(seeds):
    """Prioritize landing pages, then fairly sample each detail-page family.

    Lexicographic ordering previously consumed the entire 1,200-page budget
    on /brand before products or journal pages on a large catalogue. A stable
    hash spreads samples across different product-name prefixes; round-robin
    yields at least one of each available family even on a tiny budget.
    """
    landing, families = [], {}
    for url in sorted(seeds):
        segments = urllib.parse.urlsplit(url).path.strip('/').split('/')
        if len(segments) <= 1:
            landing.append(url)
        else:
            families.setdefault(segments[0], []).append(url)
    queues = [deque(sorted(families[name], key=lambda u: hashlib.sha256(u.encode()).digest()))
              for name in sorted(families)]
    result = deque(landing)
    while queues:
        remaining = []
        for group in queues:
            result.append(group.popleft())
            if group:
                remaining.append(group)
        queues = remaining
    return result


def main():
    p=argparse.ArgumentParser();p.add_argument('--out',default='seo-results');p.add_argument('--delay',type=float,default=.2);p.add_argument('--max-pages',type=int,default=1200);a=p.parse_args();out=Path(a.out);out.mkdir(parents=True,exist_ok=True)
    rp=urllib.robotparser.RobotFileParser();rp.set_url(BASE+'/robots.txt')
    try:
        status,_,body,_=request(BASE+'/robots.txt')
        if status!=200: raise RuntimeError('robots status '+str(status))
        rp.parse(body.decode('utf-8',errors='replace').splitlines())
    except Exception as e: print('Stopping: robots unavailable:',e,file=sys.stderr);sys.exit(2)
    # Validate and enumerate all maps before sampling pages. A 45,000-product
    # sitemap is substantially larger than an HTML page.
    entries, seenmaps, sitemap_errors = read_sitemaps(BASE, request)
    sitemap_urls = {normalized for item in entries
                    if (normalized := public_url(item['url'])) and normalized.rstrip('/') == item['url'].rstrip('/')}
    seeds = sitemap_urls | {BASE + '/'}
    with open('seeds/alaya-taxonomy-v1.csv',encoding='utf-8-sig',newline='') as f:
        seeds.update(BASE+r['suggested_url_path'] for r in csv.DictReader(f) if r.get('suggested_url_path','').startswith('/category/'))
    queue=seed_queue(seeds); seen=set();records=[];links=[]; started=time.time();blocked=[]
    while queue and len(seen)<a.max_pages:
        url=queue.popleft()
        if url in seen:continue
        seen.add(url)
        if not rp.can_fetch(AGENT,url):blocked.append(url);continue
        record={'url':url,'in_sitemap':url in sitemap_urls}
        try:
            final,status,headers,body,too_large,chain=safe_redirect(url,rp)
            record.update(status=status,final_url=final,redirect_chain=json.dumps(chain,ensure_ascii=False),content_type=headers.get('Content-Type',''),x_robots=headers.get('X-Robots-Tag',''),bytes=len(body),truncated=too_large)
            if status==200 and 'text/html' in record['content_type'].lower():
                doc=Parser();doc.feed(body.decode('utf-8',errors='replace')); words=clean(' '.join(doc.text))
                internal=set()
                for href in doc.links:
                    target=public_url(href,final)
                    if target:internal.add(target)
                links.extend((url,x) for x in sorted(internal));queue.extend(x for x in sorted(internal) if x not in seen)
                record.update(title=clean(doc.title),description=clean(doc.desc),canonical=' | '.join(doc.canonical),robots=' | '.join(doc.robots),h1=' | '.join(v for k,v in doc.headings if k=='h1'),h1_count=sum(k=='h1' for k,v in doc.headings),headings=json.dumps(doc.headings,ensure_ascii=False),text_words=len(words.split()),internal_links=len(internal),image_count=len(doc.images),images_missing_alt=sum(x['alt'] is None for x in doc.images),images_empty_alt=sum(x['alt']=='' for x in doc.images),images_missing_sizes=sum(not x['sizes'] for x in doc.images),ld_types=' | '.join(sorted(set(t for obj in doc.ld for t in schema_types(obj)))),ld_errors=' | '.join(doc.errors),replacement_chars=words.count('\ufffd'),title_replacement_chars=clean(doc.title).count('\ufffd'))
        except Exception as e:record['error']=f'{type(e).__name__}: {e}'
        records.append(record)
        if len(records)%50==0: print(f'Fetched {len(records)}; queued {len(queue)}',flush=True)
        time.sleep(a.delay)
    fields=['url','in_sitemap','status','final_url','redirect_chain','error','content_type','x_robots','bytes','truncated','title','description','canonical','robots','h1','h1_count','headings','text_words','internal_links','image_count','images_missing_alt','images_empty_alt','images_missing_sizes','ld_types','ld_errors','replacement_chars','title_replacement_chars']
    with (out/'pages.csv').open('w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore');w.writeheader();w.writerows(records)
    with (out/'internal-links.csv').open('w',encoding='utf-8',newline='') as f:
        w=csv.writer(f);w.writerow(['source','target']);w.writerows(links)
    summary={'user_agent':AGENT,'duration_seconds':round(time.time()-started,1),'sitemaps_seen':len(seenmaps),'sitemap_errors':sitemap_errors,'sitemap_urls':len(sitemap_urls),'seeds':len(seeds),'pages_attempted':len(records),'blocked_by_robots':len(blocked),'remaining_queued':len(set(queue)-seen),'limit':a.max_pages,'status_counts':dict(Counter(str(r.get('status','error')) for r in records)),'error_count':sum(bool(r.get('error')) for r in records),'truncated_count':sum(bool(r.get('truncated')) for r in records),'warning':'HTML text counts include shared navigation and are not editorial word counts. Images and external links are not fetched. Query URLs are excluded. Results are not a browser or full-site guarantee.'}
    (out/'summary.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n',encoding='utf-8');(out/'robots-blocked.txt').write_text('\n'.join(blocked),encoding='utf-8');print(json.dumps(summary,indent=2));
    if sitemap_errors:sys.exit(1)
if __name__=='__main__': main()
