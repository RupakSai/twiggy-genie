import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
const globalDb = globalThis as typeof globalThis & { twiggyDb?: PrismaClient };
export const db = globalDb.twiggyDb ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalDb.twiggyDb = db;

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}

export async function rateLimit(scope: string, identity: string, limit: number, seconds: number) {
  const now = Date.now();
  const slot = Math.floor(now / (seconds * 1000));
  const key = createHash('sha256').update(JSON.stringify([scope, identity, slot])).digest('hex');
  const expiresAt = new Date((slot + 1) * seconds * 1000);
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateWindow" ("key", "count", "expiresAt") VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET "count" = "RateWindow"."count" + 1 RETURNING "count"
  `;
  if (row.count > limit) throw new AppError('RATE_LIMIT', 'Too many requests. Try again shortly.', 429);
}

export async function readJson(request: Request, limit = 16_384): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new AppError('CONTENT_TYPE', 'Use application/json.', 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AppError('INVALID_JSON', 'A JSON body is required.');
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      throw new AppError('BODY_LIMIT', 'Request body is too large.', 413);
    }
    body += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(body + decoder.decode()); }
  catch { throw new AppError('INVALID_JSON', 'The JSON body is invalid.'); }
}

export function errorDetails(error: unknown) {
  if (error instanceof AppError) return { code: error.code, message: error.message, status: error.status };
  if (error instanceof Error && error.name === 'ZodError') {
    return { code: 'INVALID_INPUT', message: 'Check the request fields and try again.', status: 400 };
  }
  console.error('Twiggy internal error', error instanceof Error ? error.name : 'UnknownError');
  return { code: 'INTERNAL', message: 'Something went wrong. Try again.', status: 500 };
}
