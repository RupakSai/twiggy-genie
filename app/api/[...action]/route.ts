import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { timingSafeEqual } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import { authenticate, cookieName, cookieToken, digest, issueSession, passwordHash, publicProfile, remoteKey, sameOrigin, updateProfile, verifyPassword } from '@/lib/auth';
import { contracts, coordinatePair, deliveryAddress, evalProfile, login, paise, profile, register, savedAddressInput, toolNames, vegModes } from '@/lib/contracts';
import { foodMemory } from '@/lib/food-memory';
import { chat } from '@/lib/agent';
import { changeConversation, conversationChange, listConversations, readConversation } from '@/lib/conversations';
import { assistantMcpUrl, changePersonalToken, listPersonalTokens, publicMcpUrl, tokenAction } from '@/lib/personal-tokens';
import { pinForAddress } from '@/lib/location';
import { changeAddress, listAddresses } from '@/lib/addresses';
import { addressLookup, geocoder, lookupAddress } from '@/lib/geocoding';
import { search, menu, orderStatus, readOrderReview, runTool } from '@/lib/commerce';
import { AppError, db, errorDetails, rateLimit, readJson } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Context = { params: Promise<{ action: string[] }> };
const sessionAge = 7 * 24 * 3600;
const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, path: '/', secure: process.env.NODE_ENV === 'production' };
const addressMutation = z.discriminatedUnion('op', [
  z.object({ op: z.literal('save'), id: z.uuid().optional(), input: savedAddressInput, activate: z.boolean().default(true) }).strict(),
  z.object({ op: z.enum(['select', 'default', 'delete']), id: z.uuid() }).strict(),
]);
const chatInput = z.object({
  message: z.string().trim().min(1).max(1200),
  conversationId: z.uuid().optional(),
  requestId: z.uuid().optional(),
  confirmation_id: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
  high_value_acknowledged: z.boolean().optional(),
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function errorResponse(error: unknown) {
  const { code, message, status } = errorDetails(error);
  return json({ error: { code, message } }, status);
}

export async function GET(request: Request, context: Context) {
  try {
    const action = (await context.params).action.join('/');
    if (action === 'guest/config') return json({ geocoding: geocoder() });
    const user = await authenticate(request, 'web');
    if (action === 'profile') {
      return json({ profile: publicProfile(user), geocoding: geocoder() });
    }
    if (action === 'assistants') {
      await rateLimit('account-read', user.id, 120, 60);
      return json({ tokens: await listPersonalTokens(user.id), publicUrl: publicMcpUrl(), assistantUrl: assistantMcpUrl() });
    }
    if (action === 'conversations' || action.startsWith('conversations/')) {
      await rateLimit('account-read', user.id, 120, 60);
      const params = new URL(request.url).searchParams;
      if (action === 'conversations') {
        const query = z.string().trim().max(100).parse(params.get('q') ?? '');
        const offset = z.coerce.number().int().min(0).max(30000).parse(params.get('offset') ?? '0');
        return json(await listConversations(user.id, query, offset));
      }
      const id = z.uuid().parse(action.slice('conversations/'.length));
      const before = z.uuid().optional().parse(params.get('before') ?? undefined);
      return json(await readConversation(user.id, id, before));
    }
    if (action === 'food-memory') return json(await foodMemory(user));
    if (action.startsWith('order-status/')) {
      await rateLimit('order-progress', user.id, 240, 60);
      const [, id, mode] = action.split('/');
      const orderId = z.uuid().parse(id);
      if (mode === 'events') {
        const read = () => runTool(user.id, 'track_order', { order_id: orderId });
        const initial = await read();
        if (!('status' in initial)) throw new AppError('ORDER_NOT_FOUND', 'No matching order was found.', 404);
        const abort = new AbortController();
        const signal = AbortSignal.any([request.signal, abort.signal]);
        const encoder = new TextEncoder();
        const body = new ReadableStream({
          async start(controller) {
            try {
              let current = initial;
              const deadline = Date.now() + 40_000;
              while (!signal.aborted) {
                controller.enqueue(encoder.encode('data: ' + JSON.stringify(current) + '\n\n'));
                if (current.status === 'DELIVERED' || current.status === 'CANCELLED' || Date.now() >= deadline) break;
                await wait(5000, undefined, { signal });
                const next = await read();
                if (!('status' in next)) break;
                current = next;
              }
            } catch { /* EventSource reconnects after a broken stream. */ }
            finally { if (!signal.aborted) controller.close(); }
          },
          cancel() { abort.abort(); },
        });
        return new Response(body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform' } });
      }
      return json(await runTool(user.id, 'track_order', { order_id: orderId }));
    }
    if (action === 'addresses') return json({ addresses: await listAddresses(user.id) });
    if (action === 'orders') {
      const offset = z.coerce.number().int().min(0).max(20000).parse(new URL(request.url).searchParams.get('offset') ?? 0);
      const orders = await db.order.findMany({
        where: { userId: user.id }, orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        skip: offset, take: 21, select: { id: true, placedAt: true, total: true, cancelledAt: true, eta: true, snapshot: true },
      });
      const history = orders.slice(0, 20).map(({ id, placedAt, total, cancelledAt, eta, snapshot }) => {
        const contents = z.object({ items: z.array(z.object({ restaurant_name: z.string().optional() })).optional() }).safeParse(snapshot);
        const restaurants = Array.from(new Set(contents.data?.items?.flatMap(item => item.restaurant_name ? [item.restaurant_name] : []) ?? []));
        return { id, placedAt, total, status: cancelledAt ? 'CANCELLED' : orderStatus(placedAt, eta), restaurants };
      });
      return json({ orders: history, hasMore: orders.length > 20 });
    }
    throw new AppError('NOT_FOUND', 'Endpoint not found.', 404);
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const [section, operation, ...extra] = (await context.params).action;
    if (!sameOrigin(request)) throw new AppError('ORIGIN', 'Origin is not allowed.', 403);
    if (extra.length) throw new AppError('NOT_FOUND', 'Endpoint not found.', 404);
    if (section === 'guest') {
      if (operation === 'lookup') {
        await rateLimit('guest-geocoding', remoteKey(request), 8, 60);
        if (geocoder()) await rateLimit('geocoding-service', 'global', 1, 2);
        return json(await lookupAddress(addressLookup.parse(await readJson(request))));
      }
      if (operation === 'search' || operation === 'menu') {
        await rateLimit('guest-catalogue', remoteKey(request), 90, 60);
        const { location, filters } = z.object({
          location: z.object({ city: evalProfile.shape.city, lat: coordinatePair.shape.lat.nullable(), lng: coordinatePair.shape.lng.nullable() })
            .strict().refine(value => (value.lat == null) === (value.lng == null), 'Provide both coordinates or neither.'),
          filters: z.unknown(),
        }).strict().parse(await readJson(request));
        const guest = { city: location.city, lat: location.lat ?? null, lng: location.lng ?? null, diet: 'nonveg', vegMode: 'off', allergens: [] };
        if (operation === 'menu') return json(await menu(guest, contracts.get_menu.schema.parse(filters)));
        return json(await search(guest, { ...contracts.search_restaurants.schema.parse(filters), city: guest.city }));
      }
      throw new AppError('NOT_FOUND', 'Endpoint not found.', 404);
    }
    if (section === 'eval' && operation === 'token') {
      const assessment = process.env.EVAL_TOKEN_MODE === 'assessment';
      const secret = process.env.EVAL_TOKEN_SECRET;
      const provided = request.headers.get('x-eval-secret') ?? '';
      const productionDisabled = process.env.NODE_ENV === 'production' && (!secret || secret.length < 24);
      const invalidSecret = secret && !timingSafeEqual(Buffer.from(digest(secret)), Buffer.from(digest(provided)));
      if (!assessment && (productionDisabled || invalidSecret)) {
        throw new AppError('EVAL_DISABLED', 'Evaluation token issuance is restricted.', 403);
      }
      await rateLimit('eval-token', remoteKey(request), 60, 3600);
      const input = evalProfile.parse(await readJson(request));
      const user = await db.user.create({ data: {
        ...input, name: 'Evaluator', budget: input.budget === undefined ? null : paise(input.budget),
      } });
      return json({ token: await issueSession(user.id, 'mcp', 3600) });
    }
    if (section === 'auth' && (operation === 'register' || operation === 'login')) {
      await rateLimit('auth-ip', remoteKey(request), process.env.NODE_ENV === 'production' ? 36 : 100, 600);
      const body = await readJson(request);
      const isRegistration = operation === 'register';
      const input = isRegistration ? register.parse(body) : login.parse(body);
      await rateLimit('auth-email', input.email, 8, 600);
      let user;
      if (isRegistration) {
        const details = register.parse(body);
        try {
          user = await db.user.create({ data: { email: details.email, name: details.name, city: details.city, diet: 'nonveg', allergens: [], password: await passwordHash(details.password) } });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new AppError('EMAIL_UNAVAILABLE', 'Registration failed. Try signing in or use a different email.', 409);
          }
          throw error;
        }
      } else {
        user = await db.user.findUnique({ where: { email: input.email } });
        if (!(await verifyPassword(input.password, user?.password)) || !user) {
          throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect.', 401);
        }
      }
      const response = json({ profile: publicProfile(user) }, isRegistration ? 201 : 200);
      response.cookies.set(cookieName, await issueSession(user.id, 'web', sessionAge), { ...cookieOptions, maxAge: sessionAge });
      return response;
    }
    if (section === 'auth' && operation === 'logout') {
      const token = cookieToken(request);
      if (token) await db.session.deleteMany({ where: { digest: digest(token), purpose: 'web' } });
      const response = json({ ok: true });
      response.cookies.set(cookieName, '', { ...cookieOptions, maxAge: 0 });
      return response;
    }
    const user = await authenticate(request, 'web');
    await rateLimit('web-api', user.id, 180, 60);
    if (section === 'food-memory' && !operation) {
      await rateLimit('profile-write', user.id, 15, 60);
      const input = z.discriminatedUnion('action', [
        z.object({ action: z.literal('clear') }).strict(),
        z.object({ action: z.literal('toggle'), enabled: z.boolean() }).strict(),
      ]).parse(await readJson(request));
      const updated = await db.user.update({ where: { id: user.id }, data: input.action === 'clear'
        ? { foodMemorySince: new Date() } : { personalizeFood: input.enabled } });
      return json(await foodMemory(updated));
    }
    if (section === 'preferences' && !operation) {
      await rateLimit('profile-write', user.id, 15, 60);
      const { vegMode } = z.object({ vegMode: z.enum(vegModes) }).strict().parse(await readJson(request));
      const updated = await db.user.update({ where: { id: user.id }, data: { vegMode, cartRevision: { increment: 1 } } });
      return json({ profile: publicProfile(updated) });
    }
    if (section === 'addresses' && !operation) {
      await rateLimit('address-write', user.id, 30, 60);
      return json(await changeAddress(user.id, addressMutation.parse(await readJson(request))));
    }
    if (section === 'location' && !operation) {
      await rateLimit('address-write', user.id, 30, 60);
      const input = deliveryAddress.parse(await readJson(request));
      const pin = pinForAddress(user, input);
      const current = (await listAddresses(user.id)).find(address => address.id === user.activeAddressId);
      return json(await changeAddress(user.id, { op: 'save', id: current?.id, activate: true, input: savedAddressInput.parse({
        label: current?.label ?? 'Other', street: input.address, city: input.city, ...pin,
        pinSource: pin.lat === null ? 'approximate' : 'manual', confirmed_pin: input.confirmed_pin,
      }) }));
    }
    if (section === 'location' && operation === 'lookup') {
      const input = addressLookup.parse(await readJson(request));
      await rateLimit('geocoding-account', user.id, 10, 60);
      if (geocoder()) await rateLimit('geocoding-service', 'global', 1, 2);
      return json(await lookupAddress(input));
    }
    if (section === 'profile' && !operation) {
      await rateLimit('profile-write', user.id, 15, 60);
      const input = profile.parse(await readJson(request));
      if (input.address !== undefined || input.lat !== undefined || input.lng !== undefined) {
        const city = input.city ?? user.city;
        const street = input.address ?? user.address;
        const pin = pinForAddress(user, { ...input, city });
        const current = (await listAddresses(user.id)).find(address => address.id === user.activeAddressId);
        if (!street || (city !== user.city && !input.address)) {
          throw new AppError('DELIVERY_ADDRESS', 'Provide a delivery address for the selected city.', 422);
        }
        const details = { name: input.name, diet: input.diet, allergens: input.allergens, budget: input.budget == null ? null : paise(input.budget) };
        if (current && input.address === undefined) {
          const { label, house, street, locality, city, postalCode, landmark } = current;
          return json(await changeAddress(user.id, { op: 'save', id: current.id, activate: true, input: savedAddressInput.parse({
            label, house, street, locality, city, postalCode, landmark, ...pin, pinSource: pin.lat === null ? 'approximate' : 'manual',
          }) }, details));
        }
        return json(await changeAddress(user.id, { op: 'save', id: current?.id, activate: true, input: savedAddressInput.parse({
          label: current?.label ?? 'Other', street, city, ...pin, pinSource: pin.lat === null ? 'approximate' : 'manual',
        }) }, details));
      }
      if (user.activeAddressId && input.city && input.city !== user.city) {
        throw new AppError('DELIVERY_ADDRESS', 'Choose a saved address in the selected city.', 422);
      }
      return json({ profile: publicProfile(await updateProfile(user, input)) });
    }
    if (section === 'auth' && operation === 'mcp-token') {
      await rateLimit('mcp-token', user.id, 5, 3600);
      const credential = await changePersonalToken(user.id, { op: 'create', name: 'Legacy MCP token' }, 60 * 60_000);
      return json({ token: credential.token, expires_in: 3600 });
    }
    if (section === 'assistants' && !operation) {
      const action = tokenAction.parse(await readJson(request));
      if (action.op === 'create') await rateLimit('mcp-token', user.id, 5, 3600);
      return json(await changePersonalToken(user.id, action));
    }
    if (section === 'conversations' && operation) {
      await rateLimit('conversation-write', user.id, 20, 60);
      return json(await changeConversation(user.id, z.uuid().parse(operation), conversationChange.parse(await readJson(request))));
    }
    if (section === 'tools') {
      const name = toolNames.find(tool => tool === operation);
      if (!name) throw new AppError('NOT_FOUND', 'Tool not found.', 404);
      if (name === 'place_order') throw new AppError('APPROVAL_REQUIRED', 'Review and approve the preview through checkout.', 403);
      return json(await runTool(user.id, name, await readJson(request)));
    }
    if (section === 'checkout' && !operation) {
      return json(await runTool(user.id, 'place_order', await readJson(request)));
    }
    if (section === 'checkout' && operation === 'review' && !extra.length) {
      return json(await readOrderReview(user.id, await readJson(request)));
    }
    if (section === 'chat' && !operation) {
      await rateLimit('chat', user.id, 25, 60);
      const input = chatInput.parse(await readJson(request));
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          let closed = false;
          const send = (event: unknown) => {
            if (closed || request.signal.aborted) return;
            try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); }
            catch { closed = true; }
          };
          void chat(user.id, input, send, request.signal).catch(error => {
            const { code, message } = errorDetails(error);
            send({ type: 'error', code, message });
          }).finally(() => {
            if (!closed) {
              try { controller.close(); } catch { /* Client disconnected. */ }
            }
          });
        },
      });
      return new Response(stream, {
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' },
      });
    }
    throw new AppError('NOT_FOUND', 'Endpoint not found.', 404);
  } catch (error) { return errorResponse(error); }
}
