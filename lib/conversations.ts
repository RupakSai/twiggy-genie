import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError, db } from './db';
import { lockUser } from './commerce';

const summary = { id: true, title: true, createdAt: true, updatedAt: true } satisfies Prisma.ConversationSelect;
const messageFields = { id: true, role: true, text: true, status: true, activity: true, createdAt: true } satisfies Prisma.ChatMessageSelect;
const pageSize = 30;

export const conversationChange = z.discriminatedUnion('op', [
  z.object({ op: z.literal('rename'), title: z.string().trim().min(1).max(72) }).strict(),
  z.object({ op: z.literal('delete') }).strict(),
]);

export async function listConversations(userId: string, query: string, offset: number) {
  const rows = await db.conversation.findMany({
    where: { userId, ...(query && { OR: [
      { title: { contains: query, mode: 'insensitive' } },
      { messages: { some: { userId, text: { contains: query, mode: 'insensitive' } } } },
    ] }) },
    select: summary, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: offset, take: pageSize + 1,
  });
  return { conversations: rows.slice(0, pageSize), next: rows.length > pageSize ? offset + pageSize : null };
}

export async function readConversation(userId: string, id: string, before?: string) {
  const found = await db.conversation.findFirst({ where: { id, userId }, select: summary });
  if (!found) throw new AppError('CHAT_NOT_FOUND', 'Conversation was not found.', 404);
  const cursor = before ? await db.chatMessage.findFirst({
    where: { id: before, conversationId: id, userId }, select: { sequence: true },
  }) : null;
  if (before && !cursor) throw new AppError('CHAT_NOT_FOUND', 'Message was not found.', 404);
  const rows = await db.chatMessage.findMany({
    where: { userId, conversationId: id, ...(cursor && { sequence: { lt: cursor.sequence } }) },
    select: messageFields, orderBy: { sequence: 'desc' }, take: pageSize + 1,
  });
  const messages = rows.slice(0, pageSize).reverse();
  return { conversation: found, messages, before: rows.length > pageSize ? messages[0].id : null };
}

export async function changeConversation(userId: string, id: string, action: z.infer<typeof conversationChange>) {
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    if (user.chatUntil && user.chatUntil > new Date()) throw new AppError('CHAT_BUSY', 'Wait for the current reply to finish.', 409);
    const where = { id, userId };
    const result = action.op === 'delete' ? await tx.conversation.deleteMany({ where })
      : await tx.conversation.updateMany({ where, data: { title: action.title } });
    if (!result.count) throw new AppError('CHAT_NOT_FOUND', 'Conversation was not found.', 404);
    if (action.op === 'delete') {
      // The migration copied the legacy transcript into its own thread. Clear the retired copy on deletion.
      await tx.user.update({ where: { id: userId }, data: { conversation: [] } });
    }
    return { ok: true };
  });
}

function titleFrom(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= 62) return flat;
  const cut = flat.slice(0, 61);
  return (cut.lastIndexOf(' ') > 32 ? cut.slice(0, cut.lastIndexOf(' ')) : cut) + '…';
}

export async function reserveTurn(userId: string, lease: string, input: { message: string; conversationId?: string; requestId: string; startNew: boolean }) {
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    if (user.chatLease !== lease) throw new AppError('CHAT_BUSY', 'This chat is no longer active.', 409);
    const prior = await tx.chatMessage.findUnique({
      where: { userId_requestId: { userId, requestId: input.requestId } },
      select: { ...messageFields, conversation: { select: summary } },
    });
    if (prior) {
      if (input.conversationId && prior.conversation.id !== input.conversationId) {
        throw new AppError('CHAT_REQUEST', 'This request belongs to a different conversation.', 409);
      }
      return { prior } as const;
    }
    const thread = input.conversationId
      ? await tx.conversation.findFirst({ where: { id: input.conversationId, userId } })
      : input.startNew ? null : await tx.conversation.findFirst({ where: { userId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] });
    if (input.conversationId && !thread) throw new AppError('CHAT_NOT_FOUND', 'Conversation was not found.', 404);
    const selected = thread ?? await tx.conversation.create({ data: { userId, title: titleFrom(input.message) } });
    const history = (await tx.chatMessage.findMany({
      where: { userId, conversationId: selected.id, status: 'complete' },
      select: { role: true, text: true }, orderBy: { sequence: 'desc' }, take: 8,
    })).reverse();
    await tx.chatMessage.create({ data: { userId, conversationId: selected.id, role: 'user', text: input.message } });
    const reply = await tx.chatMessage.create({
      data: { userId, conversationId: selected.id, requestId: input.requestId, role: 'assistant', text: '', status: 'pending' },
      select: { id: true },
    });
    const entry = await tx.conversation.update({ where: { id: selected.id }, data: { updatedAt: new Date() }, select: summary });
    return { entry, history, context: selected.context, locationKey: selected.locationKey, replyId: reply.id } as const;
  });
}

export async function finishTurn(userId: string, lease: string, replyId: string, text: string, status: 'complete' | 'failed', activity: Prisma.InputJsonArray) {
  await db.chatMessage.updateMany({
    where: { id: replyId, userId, status: 'pending', user: { chatLease: lease } },
    data: { text, status, activity },
  });
}
