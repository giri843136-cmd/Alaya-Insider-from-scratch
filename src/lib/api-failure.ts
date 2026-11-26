import { NextResponse } from 'next/server';

/**
 * PUBLIC API FAILURE SHAPE — 2026-11-26 audit, Part 10 (server failure).
 *
 * Measured: with the database unavailable, `GET /api/products` and
 * `GET /api/search?q=…` answered **500 with a completely empty body**. A client
 * that keys on JSON (the search box, the catalogue's "load more") got nothing to
 * show and nothing to say; the visitor saw whatever the frontend does with a
 * parse failure. These routes now answer 503 with the SAME shape a successful
 * empty response has, plus a sentence to display and a Retry-After hint.
 *
 * 503 (not 500) is deliberate: it is a temporary, retryable condition, which is
 * what a database outage is from the caller's point of view.
 */
export const SERVICE_UNAVAILABLE_MESSAGE =
  "We can't load this right now. Please try again in a moment.";

export function serviceUnavailable<T extends Record<string, unknown>>(shape: T) {
  return NextResponse.json(
    { ...shape, error: SERVICE_UNAVAILABLE_MESSAGE },
    { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } },
  );
}
