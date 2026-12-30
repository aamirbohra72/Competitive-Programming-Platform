import { createHash } from 'node:crypto';
import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './auth';
import { redisClient } from '../services/redisService';

const WINDOW_SECONDS = 60 * 60;
const SCRIPT = `
local u = redis.call('INCR', KEYS[1])
if u == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
local i = redis.call('INCR', KEYS[2])
if i == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end
return {u, i, redis.call('TTL', KEYS[1]), redis.call('TTL', KEYS[2])}
`;

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

type Limit = { name: string; perUser: number; perIp: number; unavailable: string; exceeded: string };

/** Hourly limit per user and per IP. Anonymous callers get the per-user limit for their IP. */
function hourlyRateLimit({ name, perUser, perIp, unavailable, exceeded }: Limit) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.ip) {
      res.status(400).json({ error: 'Could not identify the client.' });
      return;
    }
    if (!redisClient?.isReady) {
      res.status(503).json({ error: unavailable });
      return;
    }
    try {
      const caller = req.user?.userId ?? `anonymous:${req.ip}`;
      const result = await redisClient.eval(SCRIPT, {
        keys: [`${name}:limit:user:${digest(caller)}`, `${name}:limit:ip:${digest(req.ip)}`],
        arguments: [String(WINDOW_SECONDS)],
      });
      if (!Array.isArray(result) || result.length !== 4 || !result.every((value) => typeof value === 'number')) {
        throw new Error('Unexpected rate limiter response');
      }
      const [userCount, ipCount, userTtl, ipTtl] = result;
      if (userCount > perUser || ipCount > perIp) {
        const retryAfter = Math.max(1, userCount > perUser ? userTtl : 0, ipCount > perIp ? ipTtl : 0);
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({ error: exceeded });
        return;
      }
      next();
    } catch (error) {
      console.error(`[${name}] rate limiter unavailable:`, error);
      res.status(503).json({ error: unavailable });
    }
  };
}

export const companionRateLimit = hourlyRateLimit({
  name: 'companion',
  perUser: 20,
  perIp: 100,
  unavailable: 'AI chat is temporarily unavailable. You can still submit a TA request.',
  exceeded: 'AI chat limit reached. Try again later or submit a TA request.',
});

export const resumeAiRateLimit = hourlyRateLimit({
  name: 'resume-ai',
  perUser: 10,
  perIp: 50,
  unavailable: 'Resume AI is temporarily unavailable. Please try again later.',
  exceeded: 'Resume AI limit reached. Please try again later.',
});
