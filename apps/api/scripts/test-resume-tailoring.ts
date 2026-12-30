import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { generateToken } from '@codeforces/auth';
import { errorHandler } from '../src/middleware/errorHandler';
import { careersRoutes } from '../src/routes/careers';
import { connectRedis, disconnectRedis } from '../src/services/redisService';
import { tailorResumeToJobDescription } from '../src/services/resumeTailoringService';

const jobDescription = 'Seeking a backend engineer to build reliable APIs, design data services, and improve production observability. '.repeat(2).trim();
const resume = {
  fullName: 'Mina Private',
  headline: 'Backend Engineer',
  email: 'mina.private@example.test',
  phone: '+1 (415) 555-0132',
  location: 'Kolkata',
  linkedin: 'https://linkedin.example/mina',
  github: '',
  leetcode: '',
  portfolio: '',
  summary: 'Mina Private built backend services in Kolkata. Contact mina.private@example.test or +1 (415) 555-0132; https://linkedin.example/mina',
  skills: ['Node.js', 'TypeScript'],
  tools: ['PostgreSQL'],
  experience: [{
    id: 'exp-1',
    company: 'Example Co',
    title: 'Engineer',
    location: 'Kolkata',
    start: '2022',
    end: '2025',
    bullets: ['Built REST APIs.'],
  }],
  projects: [],
  achievements: [],
  education: [],
};

function providerReply(payload: unknown): Response {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(payload) } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

async function main(): Promise<void> {
  process.env.GROQ_API_KEY = 'test-key';
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  let capturedBody = '';
  let nextResponse: Response | (() => Promise<Response>) = providerReply({
    changes: [],
    matchedRequirements: [],
    missingRequirements: [],
    warnings: [],
  });
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('https://api.groq.com/')) return originalFetch(input, init);
    fetchCount += 1;
    capturedBody = String(init?.body ?? '');
    return typeof nextResponse === 'function' ? nextResponse() : nextResponse;
  };

  try {
    const missingResumeCalls = fetchCount;
    await assert.rejects(
      tailorResumeToJobDescription({ jobDescription }),
      /TAILOR_INVALID_INPUT/,
    );
    assert.equal(fetchCount, missingResumeCalls);

    nextResponse = providerReply({ changes: [], matchedRequirements: [], missingRequirements: [], warnings: [] });
    const importedEightBulletResume = {
      ...resume,
      experience: [{
        ...resume.experience[0],
        bullets: Array.from({ length: 8 }, (_, index) => `Imported bullet ${index + 1}.`),
      }],
      projects: [{
        id: 'proj-eight',
        name: 'Imported project',
        bullets: Array.from({ length: 8 }, (_, index) => `Project bullet ${index + 1}.`),
      }],
    };
    const eightBulletResult = await tailorResumeToJobDescription({
      resume: importedEightBulletResume,
      jobDescription,
    });
    assert.deepEqual(eightBulletResult.changes, [], '8-bullet PDF imports are valid inputs');

    for (const length of [100, 20_000]) {
      nextResponse = providerReply({ changes: [], matchedRequirements: [], missingRequirements: [], warnings: [] });
      const result = await tailorResumeToJobDescription({ resume, jobDescription: 'x'.repeat(length) });
      assert.deepEqual(result.changes, []);
    }

    for (const length of [99, 20_001]) {
      const before = fetchCount;
      await assert.rejects(
        tailorResumeToJobDescription({ resume, jobDescription: 'x'.repeat(length) }),
        /TAILOR_INVALID_INPUT/,
      );
      assert.equal(fetchCount, before, `JD length ${length} must fail before provider use`);
    }

    const tooLarge = {
      ...resume,
      experience: Array.from({ length: 12 }, (_, entryIndex) => ({
        ...resume.experience[0],
        id: `exp-${entryIndex}`,
        bullets: Array.from({ length: 8 }, (_, bulletIndex) => `exp-${entryIndex}-${bulletIndex} ${'x'.repeat(1200)}`),
      })),
      projects: Array.from({ length: 12 }, (_, entryIndex) => ({
        id: `proj-${entryIndex}`,
        name: 'Large project',
        bullets: Array.from({ length: 8 }, (_, bulletIndex) => `proj-${entryIndex}-${bulletIndex} ${'y'.repeat(1200)}`),
      })),
    };
    const beforeOversize = fetchCount;
    await assert.rejects(
      tailorResumeToJobDescription({ resume: tooLarge, jobDescription }),
      /TAILOR_INVALID_INPUT/,
    );
    assert.equal(fetchCount, beforeOversize, 'oversized resume must fail before provider use');

    nextResponse = providerReply({
      changes: [{
        kind: 'experience',
        entryId: 'missing-entry',
        bulletIndex: 0,
        before: 'Built REST APIs.',
        after: 'Built highly available REST APIs.',
        reason: 'Aligns to the job description.',
        evidence: [{ section: 'experience', entryId: 'missing-entry', bulletIndex: 0 }],
      }],
      matchedRequirements: [],
      missingRequirements: [],
      warnings: [],
    });
    await assert.rejects(
      tailorResumeToJobDescription({ resume, jobDescription }),
      /TAILOR_MODEL_INVALID/,
    );

    nextResponse = providerReply({
      changes: [{
        kind: 'experience',
        entryId: 'exp-1',
        bulletIndex: 0,
        before: 'Built REST APIs.',
        after: 'Designed and built REST APIs.',
        reason: 'Emphasizes API delivery.',
        evidence: [{ section: 'experience', entryId: 'exp-1', bulletIndex: 0 }],
      }],
      matchedRequirements: [],
      missingRequirements: [],
      warnings: [],
    });
    const redactedResumeResult = await tailorResumeToJobDescription({ resume, jobDescription });
    const providerRequest = JSON.parse(capturedBody) as {
      response_format?: { type: string };
      messages: Array<{ content: string }>;
    };
    assert.deepEqual(providerRequest.response_format, { type: 'json_object' });
    assert.match(providerRequest.messages[0].content, /"kind":"experience"/);
    assert.match(providerRequest.messages[0].content, /"kind":"skills"/);
    assert.match(providerRequest.messages[0].content, /zero-based/i);
    assert.match(providerRequest.messages[0].content, /omit unchanged/i);
    nextResponse = providerReply({
      changes: [
        {
          kind: 'skills', before: resume.skills, after: resume.skills,
          reason: 'Existing order already fits.', evidence: [{ section: 'skills', index: 0 }],
        },
        {
          kind: 'experience', entryId: 'exp-1', bulletIndex: 0,
          before: 'Built REST APIs.', after: 'Designed and built REST APIs.',
          reason: 'Emphasizes API delivery.',
          evidence: [{ section: 'experience', entryId: 'exp-1', bulletIndex: 0 }],
        },
      ],
      matchedRequirements: [], missingRequirements: [], warnings: [],
    });
    const unchangedResult = await tailorResumeToJobDescription({ resume, jobDescription });
    assert.equal(unchangedResult.changes.length, 1, 'a harmless unchanged item must not reject valid edits');
    assert.equal(unchangedResult.changes[0].kind, 'experience');
    assert.ok(unchangedResult.warnings.includes('Unchanged suggestions were omitted.'));
    assert.equal(redactedResumeResult.changes.length, 1, 'unredacted bullets remain editable');
    assert.equal(redactedResumeResult.changes[0].after, 'Designed and built REST APIs.');
    assert.doesNotMatch(JSON.stringify(redactedResumeResult), /\[redacted\]/i);
    assert.match(capturedBody, /Do not edit these targets because their source content was redacted: summary/i);
    for (const privateText of [
      'Mina Private',
      'mina.private@example.test',
      '+1 (415) 555-0132',
      'Kolkata',
      'https://linkedin.example/mina',
    ]) {
      assert.equal(capturedBody.includes(privateText), false, `provider payload exposed ${privateText}`);
    }

    nextResponse = providerReply({
      changes: [{
        kind: 'summary',
        before: '[redacted] built backend services in [redacted]. Contact [redacted] or [redacted]; [redacted]',
        after: 'Experienced backend engineer.',
        reason: 'Aligns to the job description.',
        evidence: [{ section: 'experience', entryId: 'exp-1', bulletIndex: 0 }],
      }],
      matchedRequirements: [],
      missingRequirements: [],
      warnings: [],
    });
    await assert.rejects(
      tailorResumeToJobDescription({ resume, jobDescription }),
      /TAILOR_MODEL_INVALID/,
      'redacted targets must fail closed instead of returning placeholder text',
    );

    nextResponse = new Response(JSON.stringify({ error: { message: '429 rate limit: private provider detail' } }), { status: 429 });
    const providerFailureBefore = fetchCount;
    await assert.rejects(
      tailorResumeToJobDescription({ resume, jobDescription }),
      /TAILOR_RATE_LIMITED/,
    );
    assert.equal(fetchCount, providerFailureBefore + 1, 'provider failure must not trigger a retry');

    let jsonAttempts = 0;
    nextResponse = async () => {
      jsonAttempts += 1;
      if (jsonAttempts === 1) {
        return new Response(JSON.stringify({
          error: { code: 'json_validate_failed', message: 'Failed to generate JSON.' },
        }), { status: 400 });
      }
      return providerReply({ changes: [], matchedRequirements: [], missingRequirements: [], warnings: [] });
    };
    const recovered = await tailorResumeToJobDescription({ resume, jobDescription });
    assert.deepEqual(recovered.changes, []);
    assert.equal(jsonAttempts, 2, 'JSON generation failure retries once without JSON mode');
    assert.equal((JSON.parse(capturedBody) as { response_format?: unknown }).response_format, undefined);

    jsonAttempts = 0;
    nextResponse = async () => {
      jsonAttempts += 1;
      return jsonAttempts === 1
        ? new Response(JSON.stringify({ error: { code: 'json_validate_failed', message: 'Failed to generate JSON.' } }), { status: 400 })
        : providerReply({ changes: [{ kind: 'email', before: 'old', after: 'new' }], matchedRequirements: [], missingRequirements: [], warnings: [] });
    };
    await assert.rejects(tailorResumeToJobDescription({ resume, jobDescription }), /TAILOR_MODEL_INVALID/);
    assert.equal(jsonAttempts, 2, 'invalid fallback output must be rejected without additional retries');

    nextResponse = new Response(JSON.stringify({
      error: { code: 'invalid_api_key', message: 'invalid credential; sensitive provider detail' },
    }), { status: 401 });
    const credentialAttempts = fetchCount;
    await assert.rejects(tailorResumeToJobDescription({ resume, jobDescription }), /TAILOR_PROVIDER_AUTH/);
    assert.equal(fetchCount, credentialAttempts + 1, 'authentication failures must not be retried');

    nextResponse = new Response(JSON.stringify({
      error: { code: 'context_length_exceeded', message: 'context too long' },
    }), { status: 400 });
    await assert.rejects(tailorResumeToJobDescription({ resume, jobDescription }), /TAILOR_PROVIDER_INPUT_TOO_LARGE/);

    nextResponse = async () => { throw new Error('test network down'); };
    await assert.rejects(tailorResumeToJobDescription({ resume, jobDescription }), /TAILOR_PROVIDER_UNAVAILABLE/);

    nextResponse = new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), { status: 200 });
    await assert.rejects(
      tailorResumeToJobDescription({ resume, jobDescription }),
      /TAILOR_MODEL_INVALID/,
    );

    nextResponse = providerReply({
      changes: [{
        kind: 'experience',
        entryId: 'exp-1',
        bulletIndex: 0,
        before: 'Built REST APIs.',
        after: 'Designed and built REST APIs.',
        reason: 'Emphasizes API delivery.',
        evidence: [{ section: 'experience', entryId: 'exp-1', bulletIndex: 0 }],
        unexpected: 'not allowed',
      }],
      matchedRequirements: [],
      missingRequirements: [],
      warnings: [],
    });
    const app = express();
    app.set('trust proxy', 1);
    app.use(express.json());
    app.use('/api/careers', careersRoutes);
    app.use(errorHandler);
    // The tailor route is rate limited through Redis; a fresh caller keeps reruns within quota.
    await connectRedis();
    const clientIp = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    try {
      const address = server.address();
      assert(address && typeof address !== 'string');
      const token = generateToken({ userId: randomUUID(), email: 'test@example.test', role: 'STUDENT' } as never);
      nextResponse = providerReply({ changes: [], matchedRequirements: [], missingRequirements: [], warnings: [] });
      const routeResponse = await fetch(`http://127.0.0.1:${address.port}/api/careers/resume/tailor`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Forwarded-For': clientIp },
        body: JSON.stringify({ resume, jobDescription }),
      });
      assert.equal(routeResponse.status, 200);
      assert.deepEqual(await routeResponse.json(), {
        changes: [],
        matchedRequirements: [],
        missingRequirements: [],
        warnings: [],
      });

      const unauthenticated = await fetch(`http://127.0.0.1:${address.port}/api/careers/resume/tailor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resume, jobDescription }),
      });
      assert.equal(unauthenticated.status, 401);

      nextResponse = new Response(JSON.stringify({ error: { message: '429 rate limit: private provider detail' } }), { status: 429 });
      const rateLimited = await fetch(`http://127.0.0.1:${address.port}/api/careers/resume/tailor`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resume, jobDescription }),
      });
      assert.equal(rateLimited.status, 503);
      assert.doesNotMatch(await rateLimited.text(), /private provider detail/);

      nextResponse = new Response(JSON.stringify({
        error: { code: 'invalid_api_key', message: 'sensitive provider detail' },
      }), { status: 401 });
      const badCredentials = await fetch(`http://127.0.0.1:${address.port}/api/careers/resume/tailor`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resume, jobDescription }),
      });
      assert.equal(badCredentials.status, 503);
      const authBody = await badCredentials.json() as { code?: string; error?: string };
      assert.equal(authBody.code, 'TAILOR_PROVIDER_AUTH');
      assert.match(authBody.error ?? '', /credentials/i);
      assert.doesNotMatch(JSON.stringify(authBody), /sensitive provider detail/);

      nextResponse = providerReply({
        changes: [{
          kind: 'experience',
          entryId: 'exp-1',
          bulletIndex: 0,
          before: 'Built REST APIs.',
          after: 'Designed and built REST APIs.',
          reason: 'Emphasizes API delivery.',
          evidence: [{ section: 'experience', entryId: 'exp-1', bulletIndex: 0 }],
          unexpected: 'not allowed',
        }],
        matchedRequirements: [],
        missingRequirements: [],
        warnings: [],
      });
      const invalidModel = await fetch(`http://127.0.0.1:${address.port}/api/careers/resume/tailor`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resume, jobDescription }),
      });
      assert.equal(invalidModel.status, 502);
      const routeBody = await invalidModel.json() as { error?: string };
      assert.match(routeBody.error ?? '', /invalid tailoring result/i);
      assert.doesNotMatch(JSON.stringify(routeBody), /private provider detail|Mina Private|Built REST APIs/);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await disconnectRedis();
    }

    nextResponse = providerReply({ changes: [], matchedRequirements: [], missingRequirements: [], warnings: [] });
    const emptyResult = await tailorResumeToJobDescription({ resume, jobDescription });
    assert.deepEqual(emptyResult, {
      changes: [],
      matchedRequirements: [],
      missingRequirements: [],
      warnings: [],
    });

    console.log('resume tailoring checks passed');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
