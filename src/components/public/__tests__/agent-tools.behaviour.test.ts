/**
 * @jest-environment jsdom
 */
/**
 * WEBMCP — does the page actually register tools on load? (2026-11-26 audit)
 *
 * The audit's finding was "no WebMCP tools registered on page load", so this
 * suite mounts the component in a DOM with a fake `navigator.modelContext` and
 * counts what it registers, with what, and what it cleans up. A structural
 * source check is not enough: the failure mode the audit describes is a page
 * that loads and registers nothing.
 */
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import AgentTools, { WEBMCP_TOOLS } from '@/components/public/AgentTools';

type Registered = { name: string; description: string; inputSchema: Record<string, unknown>; execute: unknown };
let registered: Registered[];
let undos: jest.Mock[];
let registerTool: jest.Mock;
let container: HTMLDivElement;
let root: Root;

function installModelContext() {
  registered = [];
  undos = [];
  registerTool = jest.fn((tool: Registered) => {
    registered.push(tool);
    const undo = jest.fn();
    undos.push(undo);
    return undo;
  });
  Object.defineProperty(navigator, 'modelContext', {
    configurable: true,
    value: { registerTool },
  });
}

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(createElement(AgentTools));
  });
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container?.remove();
  Object.defineProperty(navigator, 'modelContext', { configurable: true, value: undefined });
});

describe('WebMCP registration on page load', () => {
  it('registers every catalogue tool the moment it mounts', async () => {
    installModelContext();
    await mount();
    expect(registerTool).toHaveBeenCalledTimes(WEBMCP_TOOLS.length);
    expect(registered.map((t) => t.name)).toEqual([
      'search_alaya_catalogue',
      'find_alaya_products',
      'get_alaya_product',
    ]);
    for (const tool of registered) {
      expect(tool.description.length).toBeGreaterThan(30);
      expect(tool.inputSchema).toHaveProperty('type', 'object');
      expect(typeof tool.execute).toBe('function');
    }
  });

  it('unregisters everything on unmount', async () => {
    installModelContext();
    await mount();
    await act(async () => {
      root.unmount();
    });
    for (const undo of undos) expect(undo).toHaveBeenCalled();
    root = undefined as unknown as Root;
  });

  it('registers nothing and throws nothing in a browser without WebMCP', async () => {
    registerTool = undefined as unknown as jest.Mock;
    Object.defineProperty(navigator, 'modelContext', { configurable: true, value: undefined });
    await expect(mount()).resolves.toBeUndefined();
    expect(registerTool).toBeUndefined();
  });

  it('a host that rejects one tool does not cost the others', async () => {
    installModelContext();
    const rejecting = jest.fn((tool: Registered) => {
      if (tool.name === 'search_alaya_catalogue') throw new Error('rejected by host');
      return jest.fn();
    });
    Object.defineProperty(navigator, 'modelContext', { configurable: true, value: { registerTool: rejecting } });
    await mount();
    expect(rejecting).toHaveBeenCalledTimes(WEBMCP_TOOLS.length);
  });

  it('the search tool asks the site’s own endpoint', async () => {
    installModelContext();
    await mount();
    const search = registered.find((t) => t.name === 'search_alaya_catalogue') as unknown as {
      execute: (input: Record<string, unknown>, options?: { signal?: AbortSignal }) => Promise<any>;
    };
    const fetchMock = jest.fn((_url: string) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ suggestions: [{ type: 'product', label: 'Muji Aroma Diffuser' }], didYouMean: null }),
      } as unknown as Response),
    );
    (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;

    const result = await search.execute({ query: 'muji', limit: 5 });
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/search/suggest?q=muji');
    expect(result.suggestions).toHaveLength(1);
    expect(result.didYouMean).toBeNull();
  });
});
