import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { User } from '@prisma/client';
import { AppError, db } from './db';
import { paise, type Profile } from './contracts';

export const cookieName = 'twiggy_session';
const derive = promisify(scrypt);
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const newToken = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 64) as Buffer;
  return salt + ':' + key.toString('hex');
}

export async function verifyPassword(password: string, stored?: string | null) {
  const fallback = '0'.repeat(32) + ':' + '0'.repeat(128);
  const expected = stored ?? fallback;
  const computed = await passwordHash(password, expected.split(':')[0]);
  return timingSafeEqual(Buffer.from(computed), Buffer.from(expected)) && !!stored;
}

export async function issueSession(userId: string, purpose: 'web' | 'mcp', seconds: number) {
  const token = newToken();
  await db.session.create({ data: { userId, purpose, digest: digest(token), expiresAt: new Date(Date.now() + seconds * 1000) } });
  return token;
}

export function cookieToken(request: Request) {
  return request.headers.get('cookie')?.split(';').map(entry => entry.trim())
    .find(entry => entry.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

export async function authenticate(request: Request, purpose: 'web' | 'mcp') {
  return (await authenticateCredential(request, purpose)).user;
}

export async function authenticateCredential(request: Request, purpose: 'web' | 'mcp') {
  const token = purpose === 'web' ? cookieToken(request) : request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (token && tokenPattern.test(token)) {
    const hash = digest(token);
    const now = new Date();
    const session = await db.session.findUnique({ where: { digest: hash }, include: { user: true } });
    if (session?.purpose === purpose && session.expiresAt > now) return { user: session.user, personal: false };
    if (purpose === 'mcp' && !session) {
      const personal = await db.personalMcpToken.findUnique({ where: { digest: hash }, include: { user: true } });
      if (personal && personal.expiresAt > now) {
        const threshold = new Date(now.getTime() - 5 * 60_000);
        if (!personal.lastUsedAt || personal.lastUsedAt < threshold) {
          const touched = await db.personalMcpToken.updateMany({
            where: { id: personal.id, expiresAt: { gt: now }, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: threshold } }] },
            data: { lastUsedAt: now },
          });
          if (!touched.count && !(await db.personalMcpToken.findFirst({ where: { id: personal.id, expiresAt: { gt: new Date() } }, select: { id: true } }))) {
            throw new AppError('UNAUTHORIZED', 'A valid MCP bearer token is required.', 401);
          }
        }
        return { user: personal.user, personal: true };
      }
    }
  }
  throw new AppError('UNAUTHORIZED', purpose === 'web' ? 'Sign in to continue.' : 'A valid MCP bearer token is required.', 401);
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  // Next's dev server can normalize localhost to the machine host in request.url.
  const host = request.headers.get('host') ?? url.host;
  return !origin || origin === url.origin || origin === `${url.protocol}//${host}` ||
    (!!process.env.APP_ORIGIN && origin === process.env.APP_ORIGIN);
}

export function remoteKey(request: Request) {
  // Trust Vercel's overwritten forwarding header only on Vercel.
  return process.env.VERCEL === '1'
    ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    : 'local';
}

export function publicProfile(user: User) {
  const { id, name, city, address, lat, lng, diet, vegMode, allergens, budget, email, activeAddressId } = user;
  return { id, name, city, address, lat, lng, diet, vegMode, allergens, email, activeAddressId, budget: budget === null ? null : budget / 100 };
}

export async function updateProfile(user: User, input: Profile) {
  return db.user.update({
    where: { id: user.id },
    data: {
      name: input.name, diet: input.diet, allergens: input.allergens, city: input.city,
      budget: input.budget == null ? null : paise(input.budget), cartRevision: { increment: 1 },
    },
  });
}
