import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('privileged analytics and bounded public diagnostics', () => {
  it('requires analytics permission before reading analytics or running snapshot maintenance', () => {
    const route = read('src/app/api/analytics/route.ts');
    expect(route).toContain('!user || (!user.permissions.analytics && !user.permissions.all)');
    expect(route.indexOf('!user.permissions.analytics')).toBeLessThan(route.indexOf('maybePurgeExpiredClickData(db)'));
  });

  it('keeps standard version diagnostics public but protects exhaustive checks', () => {
    const route = read('src/app/api/version/route.ts');
    expect(route).toContain("searchParams.get('full') === '1'");
    expect(route).toContain('if (full)');
    expect(route).toContain('!user || !user.permissions.all');
    expect(route).toContain('getAuthUser');
  });

  it('bounds read-only MCP payload size and JSON-RPC batch fanout', () => {
    const route = read('src/app/api/mcp/route.ts');
    expect(route).toContain('const MAX_BODY_BYTES = 64 * 1024');
    expect(route).toContain('const MAX_BATCH_ITEMS = 20');
    expect(route).toContain('Buffer.byteLength(rawBody,');
    expect(route).toContain('payload.length > MAX_BATCH_ITEMS');
  });
});
