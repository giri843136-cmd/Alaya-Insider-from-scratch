'use client';

import { createContext, useContext } from 'react';

interface AuthUser {
  id: string; email: string; username: string; first_name: string; last_name: string; role_name: string;
  permissions: Record<string, boolean>;
}

export const AuthContext = createContext<{ user: AuthUser | null; logout: () => void }>({ user: null, logout: () => {} });
export const useAuth = () => useContext(AuthContext);

// In-memory token fallback for environments where localStorage is restricted
// (e.g., cross-origin iframes in Arena/e2b preview).
let memoryToken: string | null = null;

/** Store the auth token — tries localStorage first, falls back to memory. */
export function storeAuthToken(token: string) {
  memoryToken = token;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem('auth_token', token);
    }
  } catch {
    // localStorage blocked (cross-origin iframe, incognito overflow, etc.)
    // Token is still in memoryToken — will work for this page session.
  }
}

/** Read the auth token — checks localStorage then memory fallback. */
export function getAuthToken(): string | null {
  try {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('auth_token');
      if (stored) {
        memoryToken = stored; // sync memory
        return stored;
      }
    }
  } catch {
    // localStorage blocked
  }
  return memoryToken;
}

/** Clear the auth token from all storage. */
export function clearAuthToken() {
  memoryToken = null;
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('auth_token');
    }
  } catch {
    // localStorage blocked
  }
}

// Helper to make authenticated fetch calls from admin pages.
// Reads token via getAuthToken (localStorage + memory fallback).
// Does NOT auto-logout on 401 — transient dev server errors should not
// wipe the session. Only the layout's initial mount check can force logout.
export async function adminFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  // Only set Content-Type for non-FormData bodies
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }
  return fetch(url, { ...options, headers });
}

/**
 * P2 (owner ruling 2026-09-22): THE write choke point for every admin
 * surface. "2xx must mean it happened": writeAdmin fetches, parses the body,
 * and THROWS on any non-2xx — a caller structurally cannot render success
 * text from a failed write, because execution never reaches the success
 * branch. (The defect class this kills: products-page bulk archive showed
 * "N products archived" without ever reading res.ok.)
 *
 * Throws AdminWriteError carrying { status, error } — the server's JSON error
 * message when available, a usable message when the failure body is plain
 * text or empty (the wrong-shape-500 class).
 */
export class AdminWriteError extends Error {
  status: number;
  error: string;
  /** Parsed JSON body of the failure (e.g. {field_errors} or {blockers}) when present. */
  data: any;
  constructor(status: number, error: string, data?: any) {
    super(error);
    this.name = 'AdminWriteError';
    this.status = status;
    this.error = error;
    this.data = data ?? null;
  }
}

export async function writeAdmin(url: string, options: RequestInit = {}): Promise<any> {
  const res = await adminFetch(url, options);
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null; // plain-text / HTML failure body — handled below
  }
  if (!res.ok) {
    // A handler may separate a short code (`error: 'conflict'`) from the
    // sentence a human should read (`message`). Prefer the sentence, fall back
    // to the code, and never surface a raw HTML body as if it were a message.
    const fromMessage = data && typeof data === 'object' && typeof data.message === 'string' && data.message.trim();
    const fromError = data && typeof data === 'object' && typeof data.error === 'string' && data.error.trim();
    const message = fromMessage || fromError || `Request failed (HTTP ${res.status})`;
    throw new AdminWriteError(res.status, String(message), data);
  }
  return data;
}

/**
 * P2 SECURITY (owner amendment 2026-09-22): sign-out is the control added
 * after the forgeable-token incident, so "logged out" must be VERIFIED, not
 * assumed from the fetch resolving. Sequence:
 *   1. POST /api/auth/logout (clears the cookie; server invalidation below).
 *   2. Re-request a GATED route with the OLD token. 401/403 = the session is
 *      dead — confirmed, not inferred. Any 2xx = the session is STILL ALIVE:
 *      the user is told, loudly, that sign-out did not complete.
 *   3. Local token is cleared in every case (a stuck UI is worse than a
 *      stale token), but only a dead session counts as signed out.
 */
export async function logoutAndInvalidateSession(): Promise<{ verified: boolean }> {
  const oldToken = getAuthToken();
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: oldToken ? { 'Authorization': `Bearer ${oldToken}` } : {},
    });
  } catch {
    // network failure — fall through to the verification probe, which decides
  }

  // Session-death probe: the gated build endpoint with the OLD token.
  let verified = false;
  try {
    const probe = await fetch('/api/admin/build', {
      headers: oldToken ? { 'Authorization': `Bearer ${oldToken}` } : {},
      cache: 'no-store',
    });
    verified = probe.status === 401 || probe.status === 403;
  } catch {
    // The probe itself failed (network): we cannot claim verification.
    verified = false;
  }

  clearAuthToken();
  return { verified };
}
