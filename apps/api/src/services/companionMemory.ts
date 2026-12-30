import { prisma } from '@codeforces/db';
import { containsSensitiveData } from './companionService';
import { redisClient } from './redisService';

export const RETENTION_DAYS = 30;
const HISTORY_TURNS = 6;
const REDACTED = '[Message not saved: it appeared to contain personal, credential or payment details.]';

export type HistoryTurn = { role: 'user' | 'assistant'; content: string };

const cutoff = () => new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

/** Returns recent model-safe turns, only for a session owned by this user. */
export async function loadHistory(userId: string, sessionId: string): Promise<HistoryTurn[]> {
  const rows = await prisma.companionMessage.findMany({
    where: { sessionId, inContext: true, createdAt: { gt: cutoff() }, session: { userId } },
    orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
    take: HISTORY_TURNS,
  });
  return rows.reverse().map((row) => ({
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content.slice(0, 500),
  }));
}

const deletedKey = (userId: string) => `companion:memory:deleted:${userId}`;

// Prisma's 2 s default wait is too short when a new connection to a remote database is needed.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 15_000 };

/** Serialises saving and deleting for one user until the transaction ends. */
const lockUser = (tx: Pick<typeof prisma, '$executeRaw'>, userId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;

/** Returns undefined, saving nothing, if the user deleted their history after the request started. */
export async function saveExchange(
  userId: string,
  sessionId: string | undefined,
  message: string,
  reply: string,
  inContext: boolean,
  requestedAt = Date.now(),
): Promise<string | undefined> {
  const sensitive = containsSensitiveData(message);
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const deletedAt = redisClient?.isReady ? await redisClient.get(deletedKey(userId)) : null;
    if (deletedAt && Number(deletedAt) >= requestedAt) return undefined;

    const existing = sessionId
      ? await tx.companionSession.findFirst({ where: { id: sessionId, userId }, select: { id: true } })
      : null;
    const id = existing?.id ?? (await tx.companionSession.create({ data: { userId } })).id;
    const now = Date.now();
    await tx.companionMessage.createMany({
      data: [
        { sessionId: id, role: 'user', content: sensitive ? REDACTED : message, inContext: inContext && !sensitive, createdAt: new Date(now) },
        { sessionId: id, role: 'assistant', content: reply, inContext: inContext && !sensitive, createdAt: new Date(now + 1) },
      ],
    });
    await tx.companionSession.update({ where: { id }, data: { updatedAt: new Date(now) } });
    return id;
  }, TRANSACTION_OPTIONS);
}

export async function latestSession(userId: string) {
  const session = await prisma.companionSession.findFirst({
    where: { userId, updatedAt: { gt: cutoff() } },
    orderBy: { updatedAt: 'desc' },
    include: {
      messages: {
        where: { createdAt: { gt: cutoff() } },
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: { id: true, role: true, content: true, createdAt: true },
      },
    },
  });
  return { sessionId: session?.id ?? null, messages: session?.messages.reverse() ?? [] };
}

export async function deleteMemory(userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    // Outlives any in-flight answer, which is bounded by the LLM and OCR timeouts.
    if (redisClient?.isReady) await redisClient.set(deletedKey(userId), String(Date.now()), { EX: 600 });
    await tx.companionSession.deleteMany({ where: { userId } });
  }, TRANSACTION_OPTIONS);
}

export async function purgeExpiredMemory(): Promise<void> {
  await prisma.companionMessage.deleteMany({ where: { createdAt: { lte: cutoff() } } });
  await prisma.companionSession.deleteMany({ where: { updatedAt: { lte: cutoff() } } });
}
