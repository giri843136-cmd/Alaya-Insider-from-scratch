import { NextResponse } from 'next/server';
import { SITE_URL } from '@/lib/structured-data';
import { MCP_ENDPOINT_PATH, MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, MCP_TOOLS } from '@/lib/mcp-server';

/**
 * GET /.well-known/mcp/server-card.json — SEP-1649 MCP Server Card.
 *
 * The agent-readiness audit reported a 404 here. The card is generated from the
 * same constants the server itself uses (`src/lib/mcp-server.ts`), so the card
 * can never describe a tool the endpoint does not serve: the tool list, the
 * version and the protocol version all come from one place.
 *
 * Field shape follows SEP-1649: `$schema` and `version` identify the CARD
 * format, `serverInfo.version` is the server software version, `transport`
 * names the endpoint, `capabilities` says what it supports, and `tools` lists
 * them statically because this catalogue's tool set is fixed at build time.
 *
 * CORS and caching are the ones the proposal asks for: the card is public,
 * cacheable for an hour, and readable by any origin.
 */

const CARD = {
  $schema: 'https://modelcontextprotocol.io/schemas/server-card/v1.0',
  version: '1.0',
  protocolVersion: MCP_PROTOCOL_VERSION,
  serverInfo: MCP_SERVER_INFO,
  description:
    'Read-only catalogue server for alayainsider.com: search published products, brands, departments, collections and journal articles, and fetch product details. No writes, no private records, no authentication.',
  iconUrl: `${SITE_URL}/favicon.ico`,
  documentationUrl: `${SITE_URL}/about`,
  transport: {
    type: 'streamable-http',
    endpoint: MCP_ENDPOINT_PATH,
    url: `${SITE_URL}${MCP_ENDPOINT_PATH}`,
  },
  capabilities: {
    tools: { listChanged: false },
  },
  authentication: {
    required: false,
    schemes: [],
  },
  tools: MCP_TOOLS.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(tool.annotations ? { annotations: tool.annotations } : {}),
  })),
  instructions:
    'POST JSON-RPC 2.0 to the endpoint. Call initialize, then tools/list, then tools/call. All tools are read-only and safe to call repeatedly.',
};

export function GET(): Response {
  return NextResponse.json(CARD, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
