import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { authenticate, sameOrigin } from '@/lib/auth';
import { contracts, toolNames } from '@/lib/contracts';
import { toolResult } from '@/lib/commerce';
import { AppError, errorDetails, rateLimit, readJson } from '@/lib/db';
import { publicMcpUrl } from '@/lib/personal-tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const mcpUrl = publicMcpUrl();
const branding = mcpUrl ? {
  websiteUrl: new URL('/', mcpUrl).href,
  icons: [{ src: new URL('/connector-icon.png', mcpUrl).href, mimeType: 'image/png', sizes: ['192x192'] }],
} : {};

async function handle(request: Request) {
  try {
    if (!sameOrigin(request)) throw new AppError('ORIGIN', 'Origin is not allowed.', 403);
    const user = await authenticate(request, 'mcp');
    await rateLimit('mcp', user.id, 160, 60);
    const server = new McpServer({ name: 'twiggy-genie', title: 'Twiggy Genie', version: '1.0.0', ...branding });
    for (const name of toolNames) {
      const { schema, description } = contracts[name];
      server.registerTool(name, {
        description, inputSchema: schema,
        outputSchema: z.object({ ok: z.boolean(), data: z.record(z.string(), z.unknown()).optional(), error: z.object({ code: z.string(), message: z.string(), status: z.number() }).optional() }),
      }, async (args: unknown) => {
        const result = await toolResult(user.id, name, args);
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: result, isError: !result.ok };
      });
    }
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    if (request.method === 'POST') {
      const parsedBody = await readJson(request);
      await server.connect(transport);
      try { return await transport.handleRequest(request, { parsedBody }); }
      finally { await server.close(); }
    }
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  } catch (error) {
    const { status, message } = errorDetails(error);
    return Response.json({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }, {
      status, headers: status === 401 ? { 'WWW-Authenticate': 'Bearer realm="Twiggy MCP"' } : {},
    });
  }
}
export const POST = handle;
export const GET = handle;
export const DELETE = handle;
