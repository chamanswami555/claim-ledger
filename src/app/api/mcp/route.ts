import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "@/lib/mcp/server";
import { clientKey } from "@/lib/server/rateLimit";

export const maxDuration = 120;

/** Same deadline as the web route: it ends a run before the platform cuts the function. */
const DEADLINE_MS = process.env.VERCEL ? 110_000 : 300_000;

/**
 * MCP endpoint (Streamable HTTP, stateless). Each request gets its own server, so nothing is kept
 * between calls; a paused check travels in its signed resume token.
 */
export async function POST(request: Request): Promise<Response> {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
  const server = buildMcpServer({ ip: clientKey(request.headers), signal });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 1_600_000 });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    void server.close();
  }
}

function notAllowed(): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Use POST. This MCP server is stateless." }, id: null },
    { status: 405, headers: { allow: "POST" } },
  );
}

export const GET = notAllowed;
export const DELETE = notAllowed;
