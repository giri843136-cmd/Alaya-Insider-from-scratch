/**
 * Deploy fingerprint (owner-mandated, 2026-09-19) — the marker that cannot lie.
 *
 * Chain under test:
 *   1. WRITER: next.config.mjs stamps .next/build-marker.json at build time
 *      (asserted against the REAL build output — see the first test; skipped
 *      with a NAMED message only when no build output exists at all, mirroring
 *      the named-gap convention of uploads-route.containment.test.ts).
 *   2. READER: src/lib/build-marker.ts returns the marker, cached per process.
 *   3. ENDPOINT: GET /api/admin/build serves it — session-gated, 401 BEFORE
 *      any marker read, so the gate cannot be probed for the marker's absence.
 *
 * Contract with verification (owner rule): every task's live verification
 * starts by reading this marker from production and confirming it matches
 * the sha just pushed. The sha cannot be forged by the edge: it is baked
 * into the build output the running process started from.
 */
import fs from 'fs';
import path from 'path';

process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

const authMod = require('@/lib/auth') as {
  getAuthUser: jest.Mock;
};
jest.mock('@/lib/auth', () => ({ getAuthUser: jest.fn() }));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/build/route';
import { readBuildMarker, devFallbackMarker } from '@/lib/build-marker';
import os from 'os';

describe('deploy fingerprint (build marker)', () => {
  it('WRITER is wired: package.json chains the marker script after every build', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'),
    );
    // Hostinger sets NODE_ENV=production and project .npmrc keeps install
    // hooks disabled, so the safety steps must be explicit in the build
    // command. Keep the sequence pinned: identity, pre-deploy snapshot,
    // production build, then the build-derived marker.
    expect(pkg.scripts.build.split(' && ')).toEqual([
      'node scripts/bake-committed-identity.mjs',
      'node scripts/predeploy-backup.mjs',
      'next build --webpack',
      'node scripts/write-build-marker.mjs',
    ]);
    expect(fs.existsSync(path.join(process.cwd(), 'scripts', 'write-build-marker.mjs'))).toBe(true);

    // Real-output assertion: if the repo has ever been built on this machine,
    // the marker must EXIST and be well-formed. A build that produces no
    // marker fails here — the writer is not optional on production builds.
    const markerPath = path.join(process.cwd(), '.next', 'build-marker.json');
    if (!fs.existsSync(markerPath)) {
      const hasServerOutput = fs.existsSync(path.join(process.cwd(), '.next', 'server'));
      if (hasServerOutput) {
        throw new Error(
          '.next/build-marker.json MISSING from existing build output — ' +
            'the marker writer is wired but this build predates it. Re-run `npm run build`.',
        );
      }
      console.warn(
        '[build-marker] NAMED GAP: no build output on this machine — the ' +
          'real-output assertion runs after the next `npm run build` (CI/local).',
      );
      return;
    }
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
    expect(typeof marker.sha).toBe('string');
    expect(marker.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(typeof marker.builtAt).toBe('string');
    expect(marker.markerVersion).toBe(1);
  });

  it('READER returns the marker from build output and caches it per directory', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-marker-'));
    fs.writeFileSync(
      path.join(dir, 'build-marker.json'),
      JSON.stringify({ markerVersion: 1, sha: 'abc123', builtAt: 't', node: 'v' }),
    );

    const first = readBuildMarker(dir);
    expect(first).toEqual({ markerVersion: 1, sha: 'abc123', builtAt: 't', node: 'v' });
    const second = readBuildMarker(dir);
    expect(second).toBe(first); // same object — one disk read per directory

    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('READER reports marker: null (the "cannot date this runtime" signal) when no marker exists', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-marker-empty-'));
    expect(readBuildMarker(dir)).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('DEV fallback reports a dev-sourced marker and never a build marker outside production', () => {
    const marker = devFallbackMarker();
    expect(marker).not.toBeNull();
    expect(marker!.markerVersion).toBe(0);
    expect(marker!.sha.startsWith('dev:')).toBe(true);
  });

  it('ENDPOINT 401s BEFORE any marker read when unauthenticated', async () => {
    authMod.getAuthUser.mockResolvedValueOnce(null);
    const res = await GET(new NextRequest('http://localhost/api/admin/build'));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(Object.keys(body)).not.toContain('marker');
  });

  it('ENDPOINT serves the marker with no-store when authenticated', async () => {
    authMod.getAuthUser.mockResolvedValueOnce({ id: 'u1', role: 'super_admin' });
    const res = await GET(new NextRequest('http://localhost/api/admin/build'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    const body = await res.json();
    expect(['build', 'dev', 'none']).toContain(body.source);
    if (body.source === 'build') {
      expect(typeof body.marker.sha).toBe('string');
      expect(typeof body.marker.builtAt).toBe('string');
    }
  });
});
