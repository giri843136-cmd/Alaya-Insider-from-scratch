/**
 * Deploy fingerprint — READER side (the writer is next.config.mjs).
 *
 * next.config.mjs stamps .next/build-marker.json once per `next build`
 * (server webpack done hook). This module reads it at request time with a
 * require cache so the answer reflects what was on disk when the route was
 * first hit, and never throws: a missing marker (dev boot, odd deploy mode,
 * stale runtime serving an old build) reports marker: null, which is itself
 * the "cannot date this runtime" signal the owner asked for.
 *
 * The only consumer is GET /api/admin/build (session-gated); the marker is
 * public-knowledge content (commit sha + build time) but is served behind
 * the admin gate to keep it out of the anonymous surface.
 *
 * CANNOT-LIE properties (owner-mandated, 2026-09-19):
 *  - sourced from a file generated at BUILD time, not from headers
 *    (the hcdn edge rewrites cache headers, so no header can date a build);
 *  - the value is baked into the output directory of the build itself, so it
 *    can only be read by a runtime that started from that exact build output;
 *  - every task's verification starts by comparing this marker against the
 *    sha just pushed.
 */

import fs from 'fs';
import path from 'path';

export interface BuildMarker {
  markerVersion: number;
  /** Full 40-hex commit sha — the writer refuses to stamp anything else. */
  sha: string;
  builtAt: string;
  node: string;
}

const cache = new Map<string, BuildMarker | null>();

/**
 * Read (once per process per directory) the marker for the build this
 * runtime serves. Returns null when no marker exists — `next dev` (handled
 * by the dev fallback below) or a runtime started from a build output that
 * predates the marker writer, which is precisely the "old build" case.
 * `dir` exists for tests; production always uses the default (.next).
 */
export function readBuildMarker(dir: string = path.join(process.cwd(), '.next')): BuildMarker | null {
  if (!cache.has(dir)) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, 'build-marker.json'), 'utf8')) as BuildMarker;
      if (raw && typeof raw.sha === 'string' && typeof raw.builtAt === 'string') {
        cache.set(dir, raw);
      } else {
        cache.set(dir, null);
      }
    } catch {
      // Marker missing or unreadable: report null loudly at the endpoint.
      cache.set(dir, null);
    }
  }
  return cache.get(dir) ?? null;
}

/**
 * `next dev` fallback: there is no .next/build-marker.json in dev, so the
 * endpoint reports the running source revision instead of a null marker.
 * In production a null marker means "cannot date this runtime" and callers
 * must treat that as the failure signal it is.
 */export function devFallbackMarker(): BuildMarker | null {
  if (process.env.NODE_ENV === 'production') return null;
  try {
    const sha = fs
      .readFileSync(path.join(process.cwd(), '.git', 'HEAD'), 'utf8')
      .trim();
    return {
      markerVersion: 0,
      sha: sha.startsWith('ref:')
        ? `dev:${sha.split('ref:').pop()!.trim()}:${Date.now()}`
        : `dev:${sha}:${Date.now()}`,
      builtAt: new Date().toISOString(),
      node: process.version,
    };
  } catch {
    return null;
  }
}

/**
 * x-app-rev, PRIMARY source (owner redesign, 2026-09-21): the SHORT sha of
 * the commit this build was produced from, derived from the build marker —
 * never hand-edited.
 *
 * FALLBACK (owner ruling, 2026-09-21): when the host's build pipeline
 * cannot chain the marker writer (bare `next build`), resolve the revision
 * at RUNTIME from the deployed tree's own git HEAD, cached once per
 * process, emitting NO header when there is no repository — the correct
 * marker-less behaviour, so the design degrades safely and survives any
 * future pipeline change. Precedence: build marker (the cannot-lie source
 * — it is baked into the exact build output the runtime started from)
 * over git-HEAD (the live tree — could differ from the build if the tree
 * advanced between build and start, which is precisely why it ranks
 * second).
 *
 * Returns null when neither source yields a well-formed sha; callers then
 * emit NO header rather than a falsified value (the absence is the
 * "cannot date this runtime" signal).
 */
const headRevCache = new Map<string, string | null>();

function resolveHeadSha(dir: string): string | null {
  try {
    const head = fs.readFileSync(path.join(dir, '.git', 'HEAD'), 'utf8').trim();
    const refMatch = /^ref:\s+(refs\/(heads|remotes)\/.+)$/.exec(head);
    if (!refMatch) {
      // Detached HEAD: the file holds a sha directly.
      return /^[0-9a-f]{40}$/.test(head) ? head : null;
    }
    const refName = refMatch[1];
    // Loose ref first...
    try {
      const sha = fs.readFileSync(path.join(dir, '.git', refName), 'utf8').trim();
      if (/^[0-9a-f]{40}$/.test(sha)) return sha;
    } catch {
      // ...then packed-refs (hPanel deploy trees typically carry packed refs).
    }
    const packed = fs.readFileSync(path.join(dir, '.git', 'packed-refs'), 'utf8');
    for (const line of packed.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('^')) continue;
      const sp = trimmed.indexOf(' ');
      if (sp === -1) continue;
      if (trimmed.slice(sp + 1) === refName) {
        const sha = trimmed.slice(0, sp);
        return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
      }
    }
    return null;
  } catch {
    return null; // no repository in the deployed tree — emit no header
  }
}

export function runtimeHeadRev(dir: string = process.cwd()): string | null {
  if (!headRevCache.has(dir)) {
    headRevCache.set(dir, resolveHeadSha(dir));
  }
  return headRevCache.get(dir) ?? null;
}

export function readAppRev(repoRoot: string = process.cwd()): string | null {
  const marker = readBuildMarker(path.join(repoRoot, '.next'));
  if (marker && /^[0-9a-f]{40}$/.test(marker.sha)) return marker.sha.slice(0, 7);
  const head = runtimeHeadRev(repoRoot);
  return head ? head.slice(0, 7) : null;
}
