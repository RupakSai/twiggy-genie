import { z } from 'zod';
import { db } from './db';
import { orderStatus } from './commerce';
import { indiaDay } from './india-time';

export type HistoryFilter = 'all' | 'active' | 'delivered' | 'cancelled';
const line = z.object({ id: z.string(), name: z.string(), quantity: z.number().int().min(1).max(20),
  restaurant_name: z.string().optional(), restaurant_id: z.string().optional() });
const snapshot = z.object({ items: z.array(line) });
export type HistoryOrder = { id: string; placedAt: string; total: number; status: string; items: z.infer<typeof line>[] };

export async function orderHistory(userId: string, options: { filter?: HistoryFilter; limit?: number; id?: string; yesterday?: boolean } = {}): Promise<HistoryOrder[]> {
  const now = new Date();
  const yesterday = indiaDay(new Date(now.getTime() - 86_400_000));
  const limit = options.limit ?? 6;
  const result: HistoryOrder[] = [];
  let cursor: string | undefined;
  do {
    const records = await db.order.findMany({ where: { userId, ...(options.id && { id: options.id }),
      ...(options.filter === 'cancelled' ? { cancelledAt: { not: null } } : options.filter && options.filter !== 'all' ? { cancelledAt: null } : {}),
    }, orderBy: [{ placedAt: 'desc' }, { id: 'desc' }], take: 40, ...(cursor && { cursor: { id: cursor }, skip: 1 }) });
    for (const record of records) {
      const status = record.cancelledAt ? 'CANCELLED' : orderStatus(record.placedAt, record.eta, now);
      if (options.filter === 'delivered' && status !== 'DELIVERED' || options.filter === 'active' && status === 'DELIVERED'
        || options.yesterday && indiaDay(record.placedAt) !== yesterday) continue;
      result.push({ id: record.id, placedAt: record.placedAt.toISOString(), total: record.total / 100, status,
        items: snapshot.safeParse(record.snapshot).data?.items ?? [] });
      if (result.length === limit) return result;
    }
    cursor = records.length === 40 ? records.at(-1)?.id : undefined;
  } while (cursor);
  return result;
}

export function historyIntent(message: string) {
  const reorder = /\b(?:re[ -]?order|repeat|same as yesterday)\b/i.test(message);
  if (reorder) return null;
  const singular = /\b(?:last|latest|most recent|previous) order\b/i.test(message) && !/\b(?:similar|based on|like my)\b/i.test(message);
  const list = /\b(?:order history|(?:previous|past|recent|all|delivered|cancelled|canceled|active|completed|old) orders|my orders|orders (?:did i|have i))\b/i.test(message);
  if (!list && !singular) return null;
  const filter: HistoryFilter = /\bcancell?ed\b/i.test(message) ? 'cancelled' : /\b(?:delivered|completed)\b/i.test(message) ? 'delivered' :
    /\bactive\b/i.test(message) ? 'active' : 'all';
  return { filter, limit: singular ? 1 : 6 };
}
