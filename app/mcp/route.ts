import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { authenticateCredential, sameOrigin } from '@/lib/auth';
import { contracts, toolNames } from '@/lib/contracts';
import { toolResult } from '@/lib/commerce';
import { AppError, errorDetails, rateLimit, readJson } from '@/lib/db';
import { assistantMcpUrl, publicMcpUrl } from '@/lib/personal-tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(request: Request) {
  try {
    if (!sameOrigin(request)) throw new AppError('ORIGIN', 'Origin is not allowed.', 403);
    const { user, personal } = await authenticateCredential(request, 'mcp');
    await rateLimit('mcp', user.id, 160, 60);
    const requestOrigin = new URL(request.url).origin;
    const site = new URL('/', publicMcpUrl() ?? requestOrigin);
    const assistant = assistantMcpUrl();
    const brand = assistant && new URL(assistant).origin === requestOrigin ? new URL('/', assistant) : site;
    const branding = brand.protocol === 'https:' ? {
      websiteUrl: brand.href,
      icons: [{ src: new URL('/connector-icon.png', brand).href, mimeType: 'image/png', sizes: ['192x192'] }],
    } : {};
    const account = { name: user.name, email: user.email };
    const server = new McpServer({ name: 'twiggy-genie', title: 'Twiggy Genie', version: '1.0.0', ...branding });
    for (const name of toolNames) {
      const { schema, description } = contracts[name];
      server.registerTool(name, {
        description: personal && name === 'place_order'
          ? 'Personal connectors cannot place orders. Direct the customer to the checkout_url returned by preview_order to sign in to Twiggy and approve that exact order. Track the order after the customer places it.'
          : personal && name === 'preview_order'
            ? 'Prepare a simulated order review. Show the linked Twiggy account, items, total and checkout_url. The customer signs in to Twiggy and places the order on that page.'
            : personal && name === 'view_cart'
              ? description + ' Also returns the linked Twiggy account name and email, including when the cart is empty.'
              : description,
        inputSchema: schema,
        outputSchema: z.object({ ok: z.boolean(), data: z.record(z.string(), z.unknown()).optional(), error: z.object({ code: z.string(), message: z.string(), status: z.number() }).optional() }),
      }, async (args: unknown) => {
        if (personal && name === 'place_order') {
          const result = { ok: false, error: { code: 'WEB_CHECKOUT_REQUIRED', status: 403,
            message: 'Place the exact order in Twiggy using the checkout link from preview_order. The linked customer must sign in and approve it there.' } };
          return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: result, isError: true };
        }
        const outcome = await toolResult(user.id, name, args);
        let link: Record<string, string> | undefined;
        if (personal && outcome.ok) {
          const data = outcome.data;
          if (name === 'preview_order' && 'confirmation_id' in data) {
            link = { checkout_url: new URL('#review-' + data.confirmation_id, site).href };
          } else if ((name === 'track_order' || name === 'cancel_order') && 'order_id' in data) {
            link = { tracking_url: new URL('#order-' + data.order_id, site).href };
          } else if (name === 'view_cart') {
            link = { orders_url: new URL('#orders', site).href };
          }
        }
        const result = outcome.ok && link ? { ...outcome, data: { ...outcome.data, ...link, account, simulation: true } } : outcome;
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
