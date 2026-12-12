'use client';

import { useEffect } from 'react';

/**
 * WEBMCP — tools an in-browser agent can call on page load (2026-11-26).
 *
 * The audit found "no WebMCP tools registered on page load". This component
 * registers three against `navigator.modelContext`, each backed by an endpoint
 * the site already serves, so every tool answers with real catalogue data:
 *
 *   search_alaya_catalogue  -> /api/search/suggest  (the same ranking the
 *                              header dropdown uses, so an agent and a shopper
 *                              never see two different answers)
 *   find_alaya_products     -> /api/products?search=…&limit=…
 *   get_alaya_product       -> /api/products/<slug>
 *
 * Rules kept deliberately:
 *   - Feature detection only. A browser without WebMCP gets nothing: no
 *     polyfill, no global mutation, no error in the console.
 *   - Every registration is wrapped: a tool the host rejects must not cost the
 *     other two, and nothing here may break the page.
 *   - Tools are unregistered on unmount where the host offers it, and the abort
 *     signal the spec hands back is honoured.
 *   - Read-only. No tool can write to the catalogue, place an order or change
 *     anything; the site exposes no such thing to anonymous callers anyway.
 */

type ToolSchema = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input: Record<string, unknown>, options?: { signal?: AbortSignal }) => Promise<unknown>;
};

const SEARCH_TOOL: ToolSchema = {
  name: 'search_alaya_catalogue',
  description:
    'Search the Alaya Insider catalogue. Returns up to 8 ranked suggestions: products (with their page URL), brands, departments/categories, collections and journal articles. Use this first for anything a shopper types.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What the shopper typed or asked for, e.g. "muji aroma diffuser".' },
      limit: { type: 'number', description: 'Maximum rows to return (1-20). Defaults to 8.' },
    },
    required: ['query'],
  },
  execute: async (input, options) => {
    const query = String(input.query ?? '').trim();
    if (!query) return { suggestions: [], didYouMean: null };
    const limit = Math.min(Math.max(Number(input.limit) || 8, 1), 20);
    const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, {
      signal: options?.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Suggestion service answered ${response.status}`);
    const data = (await response.json()) as { suggestions?: unknown[]; didYouMean?: string | null };
    return {
      query,
      didYouMean: data.didYouMean ?? null,
      suggestions: (data.suggestions ?? []).slice(0, limit),
    };
  },
};

const FIND_PRODUCTS_TOOL: ToolSchema = {
  name: 'find_alaya_products',
  description:
    'List products in the Alaya Insider catalogue matching a term, with page URLs, brand, category and price when the catalogue carries one. Use after search_alaya_catalogue when the shopper wants a browsable list.',
  inputSchema: {
    type: 'object',
    properties: {
      search: { type: 'string', description: 'Free-text term. Omit to list the newest products.' },
      limit: { type: 'number', description: 'How many products (1-24). Defaults to 8.' },
    },
  },
  execute: async (input, options) => {
    const limit = Math.min(Math.max(Number(input.limit) || 8, 1), 24);
    const search = String(input.search ?? '').trim();
    const params = new URLSearchParams({ limit: String(limit) });
    if (search) params.set('search', search);
    const response = await fetch(`/api/products?${params.toString()}`, {
      signal: options?.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Product service answered ${response.status}`);
    const data = (await response.json()) as Record<string, unknown>;
    const products = Array.isArray(data.products) ? data.products : [];
    return { count: products.length, products };
  },
};

const GET_PRODUCT_TOOL: ToolSchema = {
  name: 'get_alaya_product',
  description:
    'Fetch one product by its slug (the last segment of a /product/… URL): name, brand, category, description, image and — when the catalogue carries one — its price and currency.',
  inputSchema: {
    type: 'object',
    properties: {
      slug: { type: 'string', description: 'Product slug, e.g. "muji-aroma-diffuser".' },
    },
    required: ['slug'],
  },
  execute: async (input, options) => {
    const slug = String(input.slug ?? '').trim();
    if (!slug) throw new Error('A product slug is required.');
    const response = await fetch(`/api/products/${encodeURIComponent(slug)}`, {
      signal: options?.signal,
      headers: { accept: 'application/json' },
    });
    if (response.status === 404) return { found: false, slug };
    if (!response.ok) throw new Error(`Product service answered ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  },
};

/** Exported for the guard test: the tool surface is data, not a side effect. */
export const WEBMCP_TOOLS: ToolSchema[] = [SEARCH_TOOL, FIND_PRODUCTS_TOOL, GET_PRODUCT_TOOL];

type ModelContext = {
  registerTool?: (tool: ToolSchema) => void | (() => void);
  unregisterTool?: (name: string) => void;
};

export default function AgentTools() {
  useEffect(() => {
    const modelContext = (navigator as unknown as { modelContext?: ModelContext }).modelContext;
    if (!modelContext || typeof modelContext.registerTool !== 'function') return;

    const registered: Array<() => void> = [];
    for (const tool of WEBMCP_TOOLS) {
      try {
        const undo = modelContext.registerTool(tool);
        if (typeof undo === 'function') registered.push(undo);
      } catch {
        // One rejected tool must not cost the others, and must never surface on
        // a storefront page.
      }
    }

    return () => {
      for (const undo of registered) {
        try {
          undo();
        } catch {
          /* the host already dropped it */
        }
      }
      for (const tool of WEBMCP_TOOLS) {
        if (typeof modelContext.unregisterTool !== 'function') continue;
        try {
          modelContext.unregisterTool(tool.name);
        } catch {
          /* older host */
        }
      }
    };
  }, []);

  return null;
}
