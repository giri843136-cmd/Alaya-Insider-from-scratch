/**
 * AGENT READINESS — 2026-11-26 audit.
 *
 * Five findings, four of them code:
 *   1. Organization node had no telephone and no address;
 *   2. no sameAs profiles;
 *   3. prices not reachable/marked up;
 *   4. no WebMCP tools;
 *   5. /.well-known/mcp/server-card.json was 404.
 *
 * The rule these tests protect is the one the repo already lived by: NOTHING IS
 * INVENTED. A field is emitted only when the site's own settings hold a real
 * value, and the Server Card may only describe a server that actually answers.
 *
 * Item 3 is covered by product-schema.test.ts (Offer only from a stored price).
 * Items 1, 2, 4 and 5 are covered here, end to end where possible: the card and
 * the MCP endpoint are called through their real route handlers.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.DATABASE_PATH = path.join(os.tmpdir(), `alaya-agent-ready-${process.pid}-${Date.now()}.db`);

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const emptyIdentity = () => ({
  name: 'Alaya Insider',
  url: 'https://alayainsider.com',
  email: '',
  description: 'd',
  sameAs: [] as string[],
  telephone: '',
  address: null,
});

describe('1 + 2 — the business node', () => {
  it('carries telephone and a PostalAddress when the settings hold them', async () => {
    const { organizationNode } = await import('@/lib/structured-data');
    const identity = {
      ...emptyIdentity(),
      email: 'hello@alayainsider.com',
      telephone: '+91 80 1234 5678',
      address: {
        streetAddress: '12 Example Road',
        addressLocality: 'Bengaluru',
        addressRegion: 'Karnataka',
        postalCode: '560001',
        addressCountry: 'IN',
      },
      sameAs: ['https://instagram.com/alayainsider'],
    };
    const node = organizationNode(identity);
    expect(node['@type']).toBe('Organization');
    expect(node.telephone).toBe('+91 80 1234 5678');
    expect(node.address).toEqual({
      '@type': 'PostalAddress',
      streetAddress: '12 Example Road',
      addressLocality: 'Bengaluru',
      addressRegion: 'Karnataka',
      postalCode: '560001',
      addressCountry: 'IN',
    });
    expect(node.sameAs).toEqual(['https://instagram.com/alayainsider']);
    expect(node.contactPoint.telephone).toBe('+91 80 1234 5678');
    expect(node.contactPoint.email).toBe('hello@alayainsider.com');
  });

  it('omits both, and sameAs, while the settings are empty — never a placeholder', async () => {
    const { organizationNode } = await import('@/lib/structured-data');
    const node = organizationNode(emptyIdentity());
    expect(node.telephone).toBeUndefined();
    expect(node.address).toBeUndefined();
    expect(node.sameAs).toBeUndefined();
    expect(JSON.stringify(node)).not.toMatch(/telephone|PostalAddress|sameAs/);
  });

  it('reads the values out of site_settings, the same rows the admin panel edits', async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    const dbModule = await import('@/lib/db');
    const db = dbModule.default() as any;
    // seedSettings only runs on a virgin database; write the rows directly.
    const put = (key: string, value: string) =>
      db
        .prepare('INSERT INTO site_settings (key, value, group_name) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = ?')
        .run(key, value, 'business', value);
    put('contact_phone', '+91 80 1234 5678');
    put('business_city', 'Bengaluru');
    put('business_country', 'IN');
    put('social_instagram', '@alayainsider');
    put('social_linkedin', 'https://www.linkedin.com/company/alaya-insider');

    const { getSiteIdentity } = await import('@/lib/structured-data');
    const identity = getSiteIdentity();
    expect(identity.telephone).toBe('+91 80 1234 5678');
    expect(identity.address).toEqual({ addressLocality: 'Bengaluru', addressCountry: 'IN' });
    expect(identity.sameAs).toEqual([
      'https://instagram.com/alayainsider',
      'https://www.linkedin.com/company/alaya-insider',
    ]);
  });

  it('the settings keys exist by default so the admin panel can fill them in', async () => {
    const schema = fs.readFileSync(path.join(process.cwd(), 'src/lib/schema.ts'), 'utf8');
    for (const key of ['contact_phone', 'business_street', 'business_city', 'business_region', 'business_postal_code', 'business_country']) {
      expect(schema).toContain(`'${key}'`);
    }
    const admin = fs.readFileSync(path.join(process.cwd(), 'src/app/admin/settings/page.tsx'), 'utf8');
    expect(admin).toContain('Business details (structured data)');
    expect(admin).toContain("key: 'contact_phone'");
    expect(admin).toContain('social_linkedin');
  });
});

describe('1 — city-level default and the migration that delivers it', () => {
  it('a live database gains the new keys on boot without losing edited values', async () => {
    // The trap this pins: seedSettings() used to bail out when ANY settings row
    // existed, so a production database seeded months ago could never gain the
    // business-detail keys — the owner would type a city into the admin panel
    // that had no field for it. The inserts are per-key and OR IGNORE now.
    const schema = await import('@/lib/schema');
    const dbModule = await import('@/lib/db');
    const db = dbModule.default() as any;

    // Simulate that older database: the plus-one keys are absent, and an edited
    // value exists that must survive.
    db.prepare("DELETE FROM site_settings WHERE key LIKE 'business_%' OR key IN ('contact_phone','social_linkedin','social_facebook')").run();
    db.prepare("INSERT INTO site_settings (key, value, group_name) VALUES ('site_name', 'Edited By Owner', 'general')").run();

    schema.seedSettings();

    const value = (key: string) => {
      const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key) as { value?: string } | undefined;
      return row?.value;
    };
    expect(value('business_city')).toBe('Bengaluru');
    expect(value('business_region')).toBe('Karnataka');
    expect(value('business_country')).toBe('IN');
    expect(value('contact_phone')).toBe('');
    expect(value('social_linkedin')).toBe('');
    // The owner's edit is untouched, and a second boot changes nothing.
    expect(value('site_name')).toBe('Edited By Owner');
    schema.seedSettings();
    expect(value('business_city')).toBe('Bengaluru');
  });

  it('publishes the city level only — no street, no postal code, no phone', async () => {
    const { getSiteIdentity } = await import('@/lib/structured-data');
    const identity = getSiteIdentity();
    expect(identity.address).toEqual({ addressLocality: 'Bengaluru', addressRegion: 'Karnataka', addressCountry: 'IN' });
    expect(identity.telephone).toBe('');
    // Owner decision 2026-11-26: a street address is not published.
    expect(JSON.stringify(identity.address)).not.toMatch(/streetAddress|postalCode/);
  });
});

describe('4 — WebMCP tools', () => {
  it('the tool surface is data, and every tool has a name, description, schema and executor', async () => {
    const { WEBMCP_TOOLS } = await import('@/components/public/AgentTools');
    expect(WEBMCP_TOOLS.length).toBeGreaterThanOrEqual(3);
    for (const tool of WEBMCP_TOOLS) {
      expect(typeof tool.name).toBe('string');
      expect(tool.name).toMatch(/^[a-z][a-z0-9_]+$/);
      expect(tool.description.length).toBeGreaterThan(30);
      expect(tool.inputSchema).toHaveProperty('type', 'object');
      expect(typeof tool.execute).toBe('function');
    }
    expect(WEBMCP_TOOLS.map((t) => t.name)).toEqual(
      expect.arrayContaining(['search_alaya_catalogue', 'find_alaya_products', 'get_alaya_product']),
    );
  });

  // The mount behaviour lives in a jsdom suite of its own — see
  // src/components/public/__tests__/agent-tools.behaviour.test.ts.

  it('never touches navigator.modelContext when the browser has no WebMCP', () => {
    // Source-level guarantee, cheap to read: the registration is behind a
    // typeof check, and every call is wrapped.
    const source = fs.readFileSync(path.join(process.cwd(), 'src/components/public/AgentTools.tsx'), 'utf8');
    expect(source).toContain("typeof modelContext.registerTool !== 'function'");
    expect(source).toContain('try {');
    expect(source).toMatch(/return \(\) => \{/);
  });

  it('the header search form is annotated for agents that do not run scripts', () => {
    const header = fs.readFileSync(path.join(process.cwd(), 'src/components/public/Header.tsx'), 'utf8');
    expect(header).toContain('toolname:');
    expect(header).toContain('tooldescription:');
  });

  it('is mounted once, from the root layout', () => {
    const layout = fs.readFileSync(path.join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(layout).toContain('<AgentTools />');
  });
});

describe('5 — the MCP Server Card and the server it describes', () => {
  const post = async (body: unknown) => {
    const { POST } = await import('@/app/api/mcp/route');
    const { NextRequest } = await import('next/server');
    const request = new NextRequest('https://alayainsider.com/api/mcp', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
    });
    const response = await POST(request);
    return response;
  };

  let tools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    const response = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    tools = (await response.json()).result.tools;
  });

  it('the card returns 200 with the SEP-1649 field set', async () => {
    const { GET } = await import('@/app/.well-known/mcp/server-card.json/route');
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    const card = await response.json();
    expect(card.$schema).toContain('server-card');
    expect(card.version).toBe('1.0');
    expect(card.protocolVersion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(card.serverInfo.name).toBe('alaya-insider-catalogue');
    expect(card.serverInfo.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(card.transport).toMatchObject({ type: 'streamable-http', endpoint: '/api/mcp' });
    expect(card.transport.url).toBe('https://alayainsider.com/api/mcp');
    expect(card.capabilities.tools).toBeDefined();
    expect(card.authentication).toEqual({ required: false, schemes: [] });
    expect(Array.isArray(card.tools)).toBe(true);
  });

  it('the card lists exactly the tools the server serves — no aspirational entries', async () => {
    const { GET } = await import('@/app/.well-known/mcp/server-card.json/route');
    const card = await GET().json();
    expect(card.tools.map((t: { name: string }) => t.name).sort()).toEqual(tools.map((t) => t.name).sort());
  });

  it('initialize answers with the same identity the card advertises', async () => {
    const { GET } = await import('@/app/.well-known/mcp/server-card.json/route');
    const card = await GET().json();
    const init = await (await post({ jsonrpc: '2.0', id: 1, method: 'initialize' })).json();
    expect(init.result.serverInfo).toEqual(card.serverInfo);
    expect(init.result.protocolVersion).toBe(card.protocolVersion);
    expect(init.result.capabilities.tools).toBeDefined();
  });

  it('tools/call returns real catalogue data, not an echo', async () => {
    const response = await post({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'list_departments', arguments: {} },
    });
    const body = await response.json();
    expect(body.result.isError).toBe(false);
    expect(Array.isArray(body.result.structuredContent.departments)).toBe(true);
    expect(body.result.structuredContent.count).toBeGreaterThan(0);
  });

  it('a product that does not exist is an empty result, not an invented one', async () => {
    const response = await post({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'get_product', arguments: { slug: 'no-such-product' } },
    });
    const body = await response.json();
    expect(body.result.structuredContent).toEqual({ found: false, slug: 'no-such-product' });
  });

  it('speaks JSON-RPC properly: unknown method, bad body, notifications', async () => {
    const unknown = await (await post({ jsonrpc: '2.0', id: 3, method: 'nope/nope' })).json();
    expect(unknown.error.code).toBe(-32601);

    const { POST } = await import('@/app/api/mcp/route');
    const { NextRequest } = await import('next/server');
    const bad = await POST(
      new NextRequest('https://alayainsider.com/api/mcp', { method: 'POST', body: 'not json{', headers: { 'content-type': 'application/json' } }),
    );
    expect(bad.status).toBe(200);
    expect((await bad.json()).error.code).toBe(-32700);

    const notification = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(notification.status).toBe(202);
  });
});

describe('Content Signals — robots.txt contract', () => {
  it('publishes the intended search, AI-input and training-use signals', async () => {
    const { GET } = await import('@/app/robots.txt/route');
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');

    const body = await response.text();
    expect(body).toContain('User-Agent: *');
    expect(body).toContain('Allow: /');
    expect(body).toContain('Disallow: /admin/');
    expect(body).toContain('Disallow: /api/');
    expect(body).toContain('Disallow: /go/');
    expect(body).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=no');
    expect(body).toContain('/llms.txt');
  });
});
