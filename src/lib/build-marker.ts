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
 * x-app-rev source (owner redesign, 2026-09-21): the SHORT sha of the
 * commit this build was produced from, derived from the build marker —
 * never hand-edited. Returns null when no well-formed marker exists;
 * callers then emit NO header rather than a falsified value (the absence
 * is the "cannot date this runtime" signal).
 */
export function readAppRev(): string | null {
  const marker = readBuildMarker();
  if (!marker) return null;
  return /^[0-9a-f]{40}$/.test(marker.sha) ? marker.sha.slice(0, 7) : null;
}
