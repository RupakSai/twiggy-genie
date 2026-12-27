import { z } from 'zod';
import { digest, newToken } from './auth';
import { lockUser } from './commerce';
import { AppError, db } from './db';

const fields = { id: true, name: true, createdAt: true, expiresAt: true, lastUsedAt: true } as const;
const lifetime = 30 * 24 * 60 * 60 * 1000;

export const tokenAction = z.discriminatedUnion('op', [
  z.object({ op: z.literal('create'), name: z.string().trim().min(1).max(60), replaceId: z.uuid().optional() }).strict(),
  z.object({ op: z.literal('revoke'), id: z.uuid() }).strict(),
]);

export function listPersonalTokens(userId: string) {
  return db.personalMcpToken.findMany({ where: { userId }, select: fields, orderBy: { createdAt: 'desc' } });
}

export async function changePersonalToken(userId: string, input: z.infer<typeof tokenAction>, lifetimeMs = lifetime) {
  return db.$transaction(async tx => {
    await lockUser(tx, userId);
    const removeId = input.op === 'revoke' ? input.id : input.replaceId;
    if (removeId) {
      const result = await tx.personalMcpToken.deleteMany({ where: { id: removeId, userId } });
      if (!result.count) throw new AppError('TOKEN_NOT_FOUND', 'Access token was not found.', 404);
    }
    if (input.op === 'revoke') return { ok: true };
    const now = new Date();
    await tx.personalMcpToken.deleteMany({ where: { userId, expiresAt: { lte: now } } });
    if (await tx.personalMcpToken.count({ where: { userId } }) >= 10) {
      throw new AppError('TOKEN_LIMIT', 'Revoke a token before creating another.', 409);
    }
    const token = newToken();
    const credential = await tx.personalMcpToken.create({
      data: { userId, digest: digest(token), name: input.name, expiresAt: new Date(now.getTime() + lifetimeMs) },
      select: fields,
    });
    return { token, credential };
  });
}

export function publicMcpUrl(origin = process.env.APP_ORIGIN) {
  const configured = URL.parse(origin ?? '');
  if (!configured || configured.protocol !== 'https:' || configured.username || configured.password) return null;
  return new URL('/mcp', configured.origin).href;
}

export function assistantMcpUrl() {
  return publicMcpUrl(process.env.ASSISTANT_ORIGIN ?? '');
}
