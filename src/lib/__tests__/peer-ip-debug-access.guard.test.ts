import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('peer-IP diagnostic route access', () => {
  it('requires DEBUG_IP, the existing CRON_SECRET header and non-build runtime', () => {
    const source = read('src/app/api/debug/peer-ip/route.ts');
    expect(source).toContain("process.env.DEBUG_IP !== '1'");
    expect(source).toContain("process.env.NEXT_PHASE === 'phase-production-build'");
    // Authorization is delegated to the shared constant-time helper.
    expect(source).toContain('verifyCronSecret(req.headers)');
    expect(source).toContain('!hasDebugAuthorization(req)');
    expect(source).toContain("status: 404");
  });

  it('returns 404 rather than exposing whether debug mode or the secret was missing', () => {
    const source = read('src/app/api/debug/peer-ip/route.ts');
    expect(source).toContain("NextResponse.json({ error: 'Not found' }, { status: 404 })");
    expect(source).not.toContain("NextResponse.json({ error: 'Unauthorized'");
    expect(source).not.toContain('process.env.CRON_SECRET,');
  });

  it('documents the secret-protected diagnostic curl and safe input handling', () => {
    const runbook = read('RUNBOOK.md');
    expect(runbook).toContain('read -rsp "CRON_SECRET: " CRON_SECRET');
    expect(runbook).toContain('curl -s --config - <<EOF');
    expect(runbook).toContain('X-Cron-Secret: ${CRON_SECRET}');
    expect(runbook).toContain("unset CRON_SECRET");
  });
});
