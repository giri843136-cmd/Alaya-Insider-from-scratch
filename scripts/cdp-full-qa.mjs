import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const require = createRequire(path.join(REPO, 'package.json'));
const Database = require('better-sqlite3');

const PORT = Number(process.env.QA_PORT || 3111);
const BASE = `http://localhost:${PORT}`;
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-full-browser-qa-'));
const DB_PATH = path.join(TMP_DIR, 'qa-full.db');
const ADMIN_PASS = 'AlayaPreviewPass123!';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.PUPPETEER_EXECUTABLE_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('No Chromium binary found (set CHROME_PATH if installed elsewhere)');

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else entry.resolve(msg.result);
        }
      } else {
        this.events.push(msg);
      }
    });
  }
  async connect() { await this.ready; }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function auditRoute(cdp, urlPath, viewport = { width: 1440, height: 900, mobile: false }, waitMs = 1500) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: viewport.mobile ? 2 : 1,
    mobile: Boolean(viewport.mobile),
  });
  const errors = [];
  const failedNet = [];
  const startEventIdx = cdp.events.length;

  await cdp.send('Page.navigate', { url: `${BASE}${urlPath}` });
  await new Promise((r) => setTimeout(r, waitMs));

  for (let i = startEventIdx; i < cdp.events.length; i++) {
    const ev = cdp.events[i];
    if (ev.method === 'Runtime.exceptionThrown') {
      errors.push(ev.params?.exceptionDetails?.text || 'Runtime exception');
    }
    if (ev.method === 'Network.responseReceived') {
      const st = ev.params?.response?.status;
      const u = ev.params?.response?.url || '';
      if (st >= 500 || (st === 404 && !u.includes('/secret-unpublished-draft-lamp'))) {
        failedNet.push({ status: st, url: u });
      }
    }
  }

  const evalRes = await cdp.send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const doc = document.documentElement;
      const text = (document.body?.innerText || '').trim();
      const imgs = [...document.querySelectorAll('img')];
      const brokenImgs = imgs.filter(img => {
        const s = getComputedStyle(img);
        return s.display !== 'none' && img.complete && img.naturalWidth === 0;
      }).map(i => i.getAttribute('src'));
      const missingAltImgs = imgs.filter(img => !img.hasAttribute('alt')).length;
      const mainCount = document.querySelectorAll('main').length;
      const h1Count = document.querySelectorAll('h1').length;
      const unlabelledButtons = [...document.querySelectorAll('button')].filter(b => {
        const s = getComputedStyle(b);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const name = (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').trim();
        return !name;
      }).length;
      const unlabelledInputs = [...document.querySelectorAll('input, select, textarea')].filter(el => {
        const type = (el.getAttribute('type') || '').toLowerCase();
        if (type === 'hidden' || el.getAttribute('aria-hidden') === 'true') return false;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const id = el.getAttribute('id');
        const hasLabel = Boolean(
          el.getAttribute('aria-label') ||
          el.getAttribute('aria-labelledby') ||
          el.getAttribute('title') ||
          (id && document.querySelector('label[for="' + id + '"]')) ||
          el.closest('label')
        );
        return !hasLabel;
      }).map(el => el.tagName.toLowerCase() + (el.getAttribute('placeholder') ? '[' + el.getAttribute('placeholder') + ']' : ''));
      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null;
      const robotsMeta = document.querySelector('meta[name="robots"]')?.getAttribute('content') || null;
      const jsonLdScripts = [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => {
        try { return JSON.parse(s.textContent || 'null'); } catch { return { parseError: true }; }
      });
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        url: window.location.pathname,
        title: document.title,
        textLen: text.length,
        hasNaN: /\\bNaN%/.test(text),
        overflow: doc.scrollWidth > window.innerWidth,
        scrollWidth: doc.scrollWidth,
        innerWidth: window.innerWidth,
        imgCount: imgs.length,
        brokenImgs,
        a11y: { mainCount, h1Count, missingAltImgs, unlabelledButtons, unlabelledInputs },
        seo: { canonical, robotsMeta, jsonLdCount: jsonLdScripts.length, jsonLdValid: jsonLdScripts.every(j => j && !j.parseError) },
        ttfbMs: nav ? Math.round(nav.responseStart) : null,
        fcpMs: window.__qaPerf?.fcp ?? null,
        lcpMs: window.__qaPerf?.lcp ?? null,
        cls: window.__qaPerf?.cls ?? null,
      };
    })()`,
  });

  return {
    path: urlPath,
    viewport: `${viewport.width}x${viewport.height}`,
    errors,
    failedNet,
    ...evalRes.result.value,
  };
}

async function setInput(cdp, selector, value) {
  return cdp.send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = Object.getPrototypeOf(el);
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      desc.set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`,
  });
}

async function run() {
  const server = spawn(process.execPath, [path.join(REPO, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(PORT)], {
    cwd: REPO,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DATABASE_PATH: DB_PATH,
      AUTH_SECRET: 'qa-browser-secret-0123456789abcdef',
      ADMIN_SEED_PASSWORD: ADMIN_PASS,
      IMPORT_MEM_BUDGET_MIB: '1024',
      NEXT_PUBLIC_SITE_URL: BASE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let chromeProc;
  const chromeUserDir = path.join(TMP_DIR, 'chrome-profile');
  fs.mkdirSync(chromeUserDir, { recursive: true });

  try {
    await waitForHttp(`${BASE}/api/version`, 25000);
    execFileSync(process.execPath, [path.join(REPO, 'testing', 'seed-synthetic-preview.mjs')], {
      cwd: REPO,
      env: { ...process.env, DATABASE_PATH: DB_PATH },
      encoding: 'utf8',
    });

    const cdpPort = 9245;
    chromeProc = spawn(CHROME, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${chromeUserDir}`,
      'about:blank',
    ], { stdio: 'ignore' });

    const targetsRes = await waitForHttp(`http://127.0.0.1:${cdpPort}/json/list`, 15000);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        window.__qaPerf = { lcp: 0, cls: 0, fcp: 0 };
        try {
          new PerformanceObserver((list) => {
            const entries = list.getEntries();
            const last = entries[entries.length - 1];
            if (last) window.__qaPerf.lcp = Math.round(last.startTime);
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) {
              if (!e.hadRecentInput) window.__qaPerf.cls = +(window.__qaPerf.cls + e.value).toFixed(4);
            }
          }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) {
              if (e.name === 'first-contentful-paint') window.__qaPerf.fcp = Math.round(e.startTime);
            }
          }).observe({ type: 'paint', buffered: true });
        } catch {}
      `,
    });

    // 1. Public Journey + Legal/Remaining Routes
    const publicRoutes = [];
    for (const r of [
      '/',
      '/products',
      '/categories',
      '/category/electronics',
      '/search?q=Kettle',
      '/product/nordic-form-pour-over-kettle',
      '/product/multi-retailer-mechanical-keyboard',
      '/product/broken-destination-qa-fixture',
      '/collections',
      '/collections/studio-desk-essentials',
      '/brands',
      '/brand/nordic-form',
      '/compare',
      '/compare/global-desk-audio-vs-india-lighting',
      '/discover',
      '/journal',
      '/about',
      '/contact',
      '/privacy-policy',
      '/terms',
      '/affiliate-disclosure',
      '/cookie-policy',
      '/saved',
    ]) {
      publicRoutes.push(await auditRoute(cdp, r));
    }

    // ALY-014 & ALY-016 verification: empty active collection must NOT appear, populated collection DOES appear,
    // and homepage product rails must not duplicate product hrefs across bands.
    const homeHtml = await (await fetch(`${BASE}/`)).text();
    const collectionsHtml = await (await fetch(`${BASE}/collections`)).text();
    const emptyColRes = await fetch(`${BASE}/collections/empty-qa-archive`);
    const collectionsCheck = {
      populatedOnCollections: collectionsHtml.includes('Studio Desk Essentials'),
      emptyHiddenOnCollections: !collectionsHtml.includes('Empty QA Archive'),
      emptyHiddenOnHome: !homeHtml.includes('Empty QA Archive'),
      emptyCollectionDirectStatus: emptyColRes.status,
    };

    // 2. Click-to-Affiliate Journey & Exact 1-Click DB Verification
    const db = new Database(DB_PATH);
    const beforeClicks = (db.prepare(`SELECT click_count FROM products WHERE id = 'qa-prod-both'`).get()).click_count;
    await auditRoute(cdp, '/product/nordic-form-pour-over-kettle');
    const pdpLinks = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `([...document.querySelectorAll('a[id^="buy-"]')].map(a => ({ id: a.id, store: a.getAttribute('data-store'), href: a.getAttribute('href') })))`,
    });
    const goGlobalRes = await fetch(`${BASE}/go/qa-kettle-go`, { redirect: 'manual' });
    const goBadRes = await fetch(`${BASE}/go/secret-unpublished-draft-lamp`, { redirect: 'manual' });
    const clickPostRes = await fetch(`${BASE}/api/clicks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ product_id: 'qa-prod-both', destination_type: 'global', source_page: '/product/nordic-form-pour-over-kettle' }),
    });
    const afterClicks = (db.prepare(`SELECT click_count FROM products WHERE id = 'qa-prod-both'`).get()).click_count;
    const sitemapText = await (await fetch(`${BASE}/sitemap.xml`)).text();
    const robotsText = await (await fetch(`${BASE}/robots.txt`)).text();

    // 3. Unauthorized Admin & Invalid Login Verification
    const unauthAdminApi = await fetch(`${BASE}/api/admin/products`);
    await auditRoute(cdp, '/admin/login');
    await setInput(cdp, 'input[type="text"], input[type="email"]', 'Alayainsider@gmail.com');
    await setInput(cdp, 'input[type="password"]', 'WrongPassword999!');
    await cdp.send('Runtime.evaluate', { expression: `document.querySelector('button[type="submit"]').click()` });
    await new Promise((r) => setTimeout(r, 900));
    const badLoginText = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(document.querySelector('form p.text-red-600')?.textContent || document.body.innerText.slice(0, 300))`,
    });

    // 4. Valid Admin Login & Admin CLS Verification across 1440px, 1024px, 768px, 390px, 375px
    await setInput(cdp, 'input[type="password"]', ADMIN_PASS);
    await cdp.send('Runtime.evaluate', { expression: `document.querySelector('button[type="submit"]').click()` });
    await new Promise((r) => setTimeout(r, 2000));
    const loginTokenCheck = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ loggedIn: Boolean(localStorage.getItem('auth_token')), path: window.location.pathname })`,
    });

    const adminClsChecks = [];
    for (const ar of ['/admin', '/admin/products', '/admin/affiliate-links', '/admin/settings', '/admin/media', '/admin/automations']) {
      adminClsChecks.push(await auditRoute(cdp, ar, { width: 1440, height: 900, mobile: false }, 1800));
    }
    const adminMobileWidths = [];
    for (const vp of [
      { width: 375, height: 812, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 768, height: 1024, mobile: true },
      { width: 1024, height: 768, mobile: false },
    ]) {
      adminMobileWidths.push(await auditRoute(cdp, '/admin/products', vp, 1200));
      adminMobileWidths.push(await auditRoute(cdp, '/admin/affiliate-links', vp, 1200));
    }

    // 5. Real Admin Product Edit -> Validation Error -> Blocked Publish -> Fill SEO -> Publish
    await auditRoute(cdp, '/admin/products/qa-prod-unpub', { width: 1440, height: 900, mobile: false }, 1500);
    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const nameInput = document.querySelector('#product-name');
        if (!nameInput) return false;
        const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nameInput), 'value');
        desc.set.call(nameInput, '');
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        const saveBtn = [...document.querySelectorAll('button')].find(b => /Save Draft/i.test(b.textContent || ''));
        if (saveBtn) saveBtn.click();
        return true;
      })()`,
    });
    await new Promise((r) => setTimeout(r, 900));
    const validationErrToast = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.body.innerText`,
    });

    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const nameInput = document.querySelector('#product-name');
        if (!nameInput) return false;
        const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nameInput), 'value');
        desc.set.call(nameInput, 'Verified Published Studio Lamp');
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
    });
    await new Promise((r) => setTimeout(r, 200));
    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const pubBtn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Publish');
        if (pubBtn) pubBtn.click();
        return Boolean(pubBtn);
      })()`,
    });
    await new Promise((r) => setTimeout(r, 400));
    const blockedPublishText = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.body.innerText`,
    });
    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const closeBtn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Close');
        if (closeBtn) closeBtn.click();
        const seoTab = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'SEO');
        if (seoTab) seoTab.click();
        return Boolean(seoTab);
      })()`,
    });
    await new Promise((r) => setTimeout(r, 300));
    await setInput(cdp, '#product-seo-title', 'Verified Published Studio Lamp — Atelier Audio');
    await setInput(cdp, '#product-seo-description', 'Verified studio desk lamp fixture with brass shade and balanced desktop lighting.');
    await new Promise((r) => setTimeout(r, 200));
    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const pubBtn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Publish');
        if (pubBtn) pubBtn.click();
        return Boolean(pubBtn);
      })()`,
    });
    await new Promise((r) => setTimeout(r, 500));
    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const confirmBtn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Publish Product');
        if (confirmBtn) confirmBtn.click();
        return Boolean(confirmBtn);
      })()`,
    });
    await new Promise((r) => setTimeout(r, 1500));
    const publishedDbRow = db.prepare(`SELECT status, name FROM products WHERE id = 'qa-prod-unpub'`).get();
    const publishedPublicRes = await fetch(`${BASE}/product/secret-unpublished-draft-lamp`);
    const publishedPublicHtml = await publishedPublicRes.text();

    // 6. Keyboard Tab Navigation check on /products
    await auditRoute(cdp, '/products');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const focusedTag = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ tag: document.activeElement?.tagName, text: (document.activeElement?.textContent || '').trim().slice(0, 40) })`,
    });

    db.close();
    cdp.close();

    console.log(JSON.stringify({
      publicRoutesSummary: publicRoutes.map(r => ({
        path: r.path,
        overflow: r.overflow,
        brokenImgs: r.brokenImgs.length,
        errors: r.errors.length,
        failedNet: r.failedNet,
        cls: r.cls,
        lcpMs: r.lcpMs,
        ttfbMs: r.ttfbMs,
        seo: r.seo,
        a11y: r.a11y,
      })),
      collectionsCheck,
      affiliateFlow: {
        pdpLinks: pdpLinks.result.value,
        goGlobalStatus: goGlobalRes.status,
        goGlobalLocation: goGlobalRes.headers.get('location'),
        goDraftStatus: goBadRes.status,
        goDraftLocation: goBadRes.headers.get('location'),
        clickApiStatus: clickPostRes.status,
        clicksBeforeGoAndBeacon: beforeClicks,
        clicksAfterGoAndBeacon: afterClicks,
        sitemapHasDraft: sitemapText.includes('secret-unpublished-draft-lamp'),
        sitemapHasGlobal: sitemapText.includes('atelier-reference-desk-speaker'),
        robotsDisallowsAdmin: robotsText.includes('Disallow: /admin/'),
      },
      securityAndLogin: {
        unauthAdminApiStatus: unauthAdminApi.status,
        badLoginRefused: /invalid|incorrect|failed|error/i.test(badLoginText.result.value),
        loginResult: loginTokenCheck.result.value,
      },
      adminClsDesktop: adminClsChecks.map(r => ({
        path: r.path,
        cls: r.cls,
        lcpMs: r.lcpMs,
        overflow: r.overflow,
        errors: r.errors.length,
        failedNet: r.failedNet,
        a11y: r.a11y,
      })),
      adminResponsiveWidths: adminMobileWidths.map(r => ({
        path: r.path,
        viewport: r.viewport,
        overflow: r.overflow,
        scrollWidth: r.scrollWidth,
        innerWidth: r.innerWidth,
        cls: r.cls,
      })),
      adminEditAndPublish: {
        validationErrShown: /required|name/i.test(validationErrToast.result.value),
        publishBlockedUntilSeoFilled: /Cannot Publish Yet/i.test(blockedPublishText.result.value),
        dbAfterPublish: publishedDbRow,
        publicStatusAfterPublish: publishedPublicRes.status,
        publicContainsNewName: publishedPublicHtml.includes('Verified Published Studio Lamp'),
      },
      keyboardTabFocus: focusedTag.result.value,
    }, null, 2));
  } finally {
    if (chromeProc) { try { chromeProc.kill(); } catch {} }
    try { server.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
