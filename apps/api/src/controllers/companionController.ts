import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { chatWithCompanion, parseCompanionRequest, coordinateLocalRequest, classifyCompanionMessage, planRequest, type CompanionChatResult } from '../services/companionService';
import { AppError, requireUserId } from '../lib/errors';
import { readCompanionImage } from '../services/companionImageService';
import { deleteMemory, latestSession, loadHistory, saveExchange } from '../services/companionMemory';
import { companionStatus, recordMetrics } from '../services/companionOps';

/** Memory is best effort: a storage failure must not block support answers. */
async function withMemory<T>(operation: () => Promise<T>): Promise<T | undefined> {
  try {
    return await operation();
  } catch (error) {
    console.error('[companion] memory unavailable:', error instanceof Error ? error.name : 'unknown error');
    return undefined;
  }
}

async function remember(userId: string, sessionId: string | undefined, message: string, result: CompanionChatResult, requestedAt: number) {
  const { meta, ...response } = result;
  const savedSession = await withMemory(() =>
    saveExchange(userId, sessionId, message, result.reply, Boolean(meta?.inContext), requestedAt));
  return { ...response, sessionId: savedSession };
}

export const companionController = {
  async chat(req: AuthRequest, res: Response): Promise<void> {
    const started = Date.now();
    const input = parseCompanionRequest(req.body);
    const route = classifyCompanionMessage(input.message);
    const specialists = planRequest(input.message).specialists;
    // Headers are sent with the first event, so earlier failures still return a normal JSON error.
    const wantsStream = Boolean(req.get('accept')?.includes('text/event-stream'));
    let firstTokenMs: number | undefined;
    const emit = (event: 'token' | 'done' | 'error', data: unknown) => {
      if (res.destroyed) return;
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        });
      }
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const onToken = wantsStream ? (text: string) => {
      firstTokenMs ??= Date.now() - started;
      emit('token', { text });
    } : undefined;
    try {
      const userId = requireUserId(req.user?.userId);
      const sessionId = input.sessionId;
      const history = sessionId ? await withMemory(() => loadHistory(userId, sessionId)) : undefined;
      const result = await chatWithCompanion(input, userId, undefined, history, onToken);
      const response = await remember(userId, sessionId, input.message, result, started);
      const { retrieved, topScore, llmCalled = false, degraded } = result.meta ?? {};
      console.info(JSON.stringify({ event: 'companion.request', modality: 'text', route, specialists, escalated: result.escalateToTa, llmCalled, retrieved, topScore, degraded, historyTurns: history?.length ?? 0, firstTokenMs, outcome: 'success', durationMs: Date.now() - started }));
      void recordMetrics({
        requests: 1,
        durationMsTotal: Date.now() - started,
        escalated: result.escalateToTa ? 1 : 0,
        llmCalls: llmCalled ? 1 : 0,
        ...(degraded ? { [`degraded_${degraded}`]: 1 } : {}),
      });
      if (!wantsStream) {
        res.json(response);
        return;
      }
      emit('done', response);
      res.end();
    } catch (error) {
      void recordMetrics({ requests: 1, errors: 1 });
      console.info(JSON.stringify({ event: 'companion.request', modality: 'text', route, specialists, outcome: 'error', durationMs: Date.now() - started }));
      if (!res.headersSent) throw error;
      console.error('[companion] stream failed:', error instanceof Error ? error.message : 'unknown error');
      emit('error', { error: 'The answer was interrupted. Please try again.' });
      res.end();
    }
  },
  async image(req: AuthRequest, res: Response): Promise<void> {
    const started = Date.now();
    const userId = requireUserId(req.user?.userId);
    const input = parseCompanionRequest(req.body);
    if (!req.file) throw new AppError('COMPANION_IMAGE_REQUIRED', 400, 'Choose a screenshot to upload.');
    try {
      const text = await readCompanionImage(req.file.buffer);
      const result = coordinateLocalRequest(input.message, text, true);
      const response = await remember(userId, input.sessionId, input.message, result, started);
      console.info(JSON.stringify({ event: 'companion.request', modality: 'image', escalated: result.escalateToTa, outcome: 'success', durationMs: Date.now() - started }));
      void recordMetrics({ requests: 1, images: 1, escalated: result.escalateToTa ? 1 : 0 });
      res.json(response);
    } catch (error) {
      console.info(JSON.stringify({ event: 'companion.request', modality: 'image', outcome: 'error', durationMs: Date.now() - started }));
      throw error;
    }
  },
  async status(_req: AuthRequest, res: Response): Promise<void> {
    res.json(await companionStatus());
  },
  async history(req: AuthRequest, res: Response): Promise<void> {
    res.json(await latestSession(requireUserId(req.user?.userId)));
  },
  async forget(req: AuthRequest, res: Response): Promise<void> {
    await deleteMemory(requireUserId(req.user?.userId));
    res.json({ deleted: true });
  },
};
