import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { logEvent } from '@/lib/log';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import {
  MCP_ENDPOINT_PATH,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  callTool,
} from '@/lib/mcp-server';

/**
 * POST /api/mcp — a stateless MCP server over HTTP (2026-11-26).
 *
 * The agent-readiness audit asked for a published Server Card. A card that
 * points at a dead endpoint is a false claim, so this route is the thing the
 * card points at: JSON-RPC 2.0, the four methods a catalogue server needs
 * (`initialize`, `tools/list`, `tools/call`, `ping`), and nothing that writes.
 *
 * Deliberately session-less: no `Mcp-Session-Id`, no server-side state, so any
 * number of agents can call it through the same deployment and a cold start is
 * indistinguishable from a warm one.
 *
 * Rate limited on the same scale as the suggestion endpoint: this is a public
 * read-only surface and a loop should not be able to cost more than a shopper.
 */

const MCP_RATE = 120;
const MCP_FIND_PRODUCTS_RATE = 20;
const MAX_EXPENSIVE_TOOL_CALLS_PER_REQUEST = 1;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
};

type JsonRpcId = string | number | null;
type JsonRpcRequest = { jsonrpc?: string; id?: JsonRpcId; method?: string; params?: Record<string, unknown> };

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });

const rpcError = (id: JsonRpcId, code: number, message: string) =>
  json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

export async function OPTIONS(): Promise<Response> {
  // NextResponse, not `new Response`: a repo-wide guard keeps every API route
  // from emitting a non-JSON body, and an empty 204 satisfies it.
  return new NextResponse(null, { status: 204, headers: CORS });
}

/** A GET is a human/agent sanity check, not a transport: say what this is. */
export async function GET(): Promise<Response> {
  return json(
    {
      jsonrpc: '2.0',
      server: MCP_SERVER_INFO,
      protocolVersion: MCP_PROTOCOL_VERSION,
      endpoint: MCP_ENDPOINT_PATH,
      transport: 'http',
      note: 'POST JSON-RPC 2.0 requests here. Methods: initialize, tools/list, tools/call, ping. Read-only catalogue server.',
      tools: MCP_TOOLS.map((tool) => tool.name),
    },
    200,
  );
}


/** Find the database-scan tool in one JSON-RPC entry without trusting args. */
function isFindProductsCall(entry: unknown): boolean {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const request = entry as Record<string, unknown>;
  if (request.method !== 'tools/call' || !request.params || typeof request.params !== 'object' || Array.isArray(request.params)) {
    return false;
  }
  return (request.params as Record<string, unknown>).name === 'find_products';
}

function expensiveToolLimitResponse(): Response {
  return json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Product search is rate limited. Retry shortly.' } },
    429,
  );
}

function handle(request: JsonRpcRequest): Response {
  const { id = null, method } = request;
  switch (method) {
    case 'initialize':
      return json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: MCP_SERVER_INFO,
          instructions:
            'Read-only catalogue for alayainsider.com. Call tools/list, then search_catalogue for anything a shopper typed; find_products for a browsable list; get_product for one product by slug. Prices are reported only when the catalogue carries one.',
        },
      });
    case 'ping':
      return json({ jsonrpc: '2.0', id, result: {} });
    case 'tools/list':
      return json({
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
            ...(tool.annotations ? { annotations: tool.annotations } : {}),
          })),
        },
      });
    case 'tools/call': {
      const params = request.params ?? {};
      const name = String(params.name ?? '');
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      if (!MCP_TOOLS.some((tool) => tool.name === name)) {
        return rpcError(id, -32602, `Unknown tool: ${name}`);
      }
      try {
        const result = callTool(name, args);
        return json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            structuredContent: result,
            isError: false,
          },
        });
      } catch (error) {
        // A tool failure is a tool result, not a transport failure: the agent
        // gets a readable message and the server stays up.
        return json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Tool ${name} failed: ${(error as Error).message}` }],
            isError: true,
          },
        });
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method ?? '(none)'}`);
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    ensureDbReady();
    const rl = rateLimit(`mcp:${getClientIP(req)}`, MCP_RATE, 60_000);
    if (!rl.allowed) {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limited. Retry shortly.' } }, 429);
    }

    const MAX_BODY_BYTES = 64 * 1024;
    const MAX_BATCH_ITEMS = 20;
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request body is too large.' } }, 413);
    }

    let rawBody: string;
    try {
      rawBody = await req.text();
    } catch {
      return rpcError(null, -32700, 'Parse error: the body could not be read');
    }
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request body is too large.' } }, 413);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return rpcError(null, -32700, 'Parse error: the body is not JSON');
    }

    // Bound the substring-search tool separately: it can scan the published
    // catalogue, unlike the cached autocomplete index or indexed slug lookup.
    // A JSON-RPC batch may contain at most one such scan, and each scan consumes
    // one slot from a persistent per-IP quota shared by all app workers.
    const entries = Array.isArray(payload) ? payload : [payload];
    const expensiveCalls = entries.filter(isFindProductsCall).length;
    if (expensiveCalls > MAX_EXPENSIVE_TOOL_CALLS_PER_REQUEST) {
      return json(
        { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'A request may contain only one product-search call.' } },
        413,
      );
    }
    if (expensiveCalls === 1) {
      const expensiveRl = rateLimit(`mcp-find-products:${getClientIP(req)}`, MCP_FIND_PRODUCTS_RATE, 60_000);
      if (!expensiveRl.allowed) return expensiveToolLimitResponse();
    }

    // Batches are supported but bounded so one public JSON-RPC call cannot
    // fan out into an unbounded number of synchronous catalogue queries.
    if (Array.isArray(payload)) {
      if (!payload.length) return rpcError(null, -32600, 'Invalid Request: empty batch');
      if (payload.length > MAX_BATCH_ITEMS) {
        return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batch is too large.' } }, 413);
      }
      const responses: Promise<Response>[] = [];
      for (const entry of payload) {
        if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
          responses.push(Promise.resolve(rpcError(null, -32600, 'Invalid Request: expected a JSON-RPC object')));
          continue;
        }
        const item = entry as JsonRpcRequest;
        if (item.jsonrpc !== '2.0' || typeof item.method !== 'string') {
          responses.push(Promise.resolve(rpcError(item.id ?? null, -32600, 'Invalid Request: jsonrpc must be "2.0" and method a string')));
          continue;
        }
        // Notifications within a batch produce no response item per JSON-RPC 2.0.
        if (item.id === undefined) continue;
        responses.push(Promise.resolve(handle(item)));
      }
      if (responses.length === 0) {
        return new NextResponse(null, { status: 202, headers: CORS });
      }
      const resolved = await Promise.all(responses);
      const bodies = await Promise.all(resolved.map((response) => response.json()));
      return json(bodies);
    }

    if (typeof payload !== 'object' || payload === null) {
      return rpcError(null, -32600, 'Invalid Request: expected a JSON-RPC object');
    }

    const request = payload as JsonRpcRequest;
    if (request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      return rpcError(request.id ?? null, -32600, 'Invalid Request: jsonrpc must be "2.0" and method a string');
    }

    // Notifications (notifications/initialized and friends) get no body.
    if (request.id === undefined) {
      return new NextResponse(null, { status: 202, headers: CORS });
    }
    return handle(request);
  } catch (error) {
    logEvent('error', 'api.mcp.failed', { route: 'api/mcp', error });
    return rpcError(null, -32603, 'Internal error');
  }
}
