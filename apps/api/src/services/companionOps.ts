import { prisma } from '@codeforces/db';
import { redisClient } from './redisService';

const COOLDOWN_MS = 60_000;
const FAILURE_THRESHOLD = 3;
const METRIC_TTL_SECONDS = 30 * 24 * 60 * 60;

export const companionModel = () => process.env.GROQ_CHAT_MODEL?.trim() || 'openai/gpt-oss-20b';
export const llmTimeoutMs = () => Number(process.env.COMPANION_LLM_TIMEOUT_MS) || 15_000;
const dailyLlmLimit = () => Number(process.env.COMPANION_DAILY_LLM_LIMIT ?? 500);

const today = () => new Date().toISOString().slice(0, 10);
const budgetKey = () => `companion:llm:${today()}`;
const metricsKey = () => `companion:metrics:${today()}`;

function alert(reason: string, detail: Record<string, unknown> = {}): void {
  console.warn(JSON.stringify({ event: 'companion.alert', reason, ...detail }));
}

let failures = 0;
let openUntil = 0;

export const isLlmCircuitOpen = () => Date.now() < openUntil;

export function recordLlmSuccess(): void {
  failures = 0;
  openUntil = 0;
}

export function recordLlmFailure(error: unknown): void {
  const status = (error as { status?: number } | null)?.status;
  // A rejected key or missing model will not fix itself between requests.
  const permanent = status === 401 || status === 403 || status === 404;
  failures = permanent ? FAILURE_THRESHOLD : failures + 1;
  if (failures < FAILURE_THRESHOLD) return;
  if (!isLlmCircuitOpen()) alert('llm_circuit_open', { status, failures });
  openUntil = Date.now() + COOLDOWN_MS;
}

/** Caps model calls per day across all users. Fails closed so a Redis outage cannot cause spend. */
export async function reserveLlmCall(): Promise<boolean> {
  if (!redisClient?.isReady) return false;
  try {
    const key = budgetKey();
    const count = await redisClient.incr(key);
    if (count === 1) await redisClient.expire(key, 2 * 24 * 60 * 60);
    if (count === dailyLlmLimit() + 1) alert('llm_daily_limit_reached', { limit: dailyLlmLimit() });
    return count <= dailyLlmLimit();
  } catch {
    return false;
  }
}

/** Daily aggregate counters only: no message content or user identifiers. */
export async function recordMetrics(counters: Record<string, number>): Promise<void> {
  if (!redisClient?.isReady) return;
  try {
    const key = metricsKey();
    const batch = redisClient.multi();
    for (const [field, value] of Object.entries(counters)) {
      if (value) batch.hIncrBy(key, field, Math.round(value));
    }
    batch.expire(key, METRIC_TTL_SECONDS);
    await batch.exec();
  } catch (error) {
    console.error('[companion] metrics unavailable:', error instanceof Error ? error.name : 'unknown error');
  }
}

export type LlmHealth = {
  model: string;
  key: 'ok' | 'missing' | 'rejected' | 'unreachable';
  modelAvailable: boolean;
};

/** Lists models, which validates the key without spending tokens. */
export async function checkCompanionLlm(): Promise<LlmHealth> {
  const model = companionModel();
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return { model, key: 'missing', modelAvailable: false };
  try {
    const response = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 || response.status === 403) return { model, key: 'rejected', modelAvailable: false };
    if (!response.ok) return { model, key: 'unreachable', modelAvailable: false };
    const body = await response.json() as { data?: Array<{ id: string }> };
    return { model, key: 'ok', modelAvailable: Boolean(body.data?.some((entry) => entry.id === model)) };
  } catch {
    return { model, key: 'unreachable', modelAvailable: false };
  }
}

export async function companionStatus() {
  const redis = Boolean(redisClient?.isReady);
  const [llm, knowledgeChunks, metrics, calls] = await Promise.all([
    checkCompanionLlm(),
    prisma.companionChunk.count().catch(() => null),
    redis ? redisClient!.hGetAll(metricsKey()) : Promise.resolve({}),
    redis ? redisClient!.get(budgetKey()) : Promise.resolve(null),
  ]);
  return {
    healthy: redis && llm.modelAvailable && Boolean(knowledgeChunks) && !isLlmCircuitOpen(),
    redis,
    knowledgeChunks,
    llm: {
      ...llm,
      circuit: isLlmCircuitOpen() ? 'open' : 'closed',
      callsToday: Math.min(Number(calls ?? 0), dailyLlmLimit()),
      dailyLimit: dailyLlmLimit(),
    },
    today: Object.fromEntries(Object.entries(metrics).map(([field, value]) => [field, Number(value)])),
  };
}
