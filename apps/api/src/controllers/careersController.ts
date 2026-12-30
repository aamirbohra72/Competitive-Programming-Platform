import { Response } from 'express';
import { createRequire } from 'node:module';
import { AuthRequest } from '../middleware/auth';
import { getCareersHub, invalidateCareersHub, normalizeCareerProfile } from '../services/careersJobsService';
import { extractResumeFromText, suggestResumeImprovements, type ResumeData } from '../services/resumeLlmService';
import { tailorResumeToJobDescription } from '../services/resumeTailoringService';
import { AppError } from '../lib/errors';

export const careersController = {
  async getHub(req: AuthRequest, res: Response): Promise<void> {
    const refresh = String(req.query.refresh || '') === '1';
    const rawLocations = req.query.preferredLocations;
    const preferredLocations = typeof rawLocations === 'string'
      ? rawLocations.split('|').map((location) => location.trim()).filter(Boolean)
      : Array.isArray(rawLocations)
        ? rawLocations.map(String).map((location) => location.trim()).filter(Boolean)
        : undefined;
    const profile = normalizeCareerProfile({
      name: typeof req.query.name === 'string' ? req.query.name : undefined,
      role: typeof req.query.role === 'string' ? req.query.role : undefined,
      experience: typeof req.query.experience === 'string' ? req.query.experience : undefined,
      intent: typeof req.query.intent === 'string' ? req.query.intent : undefined,
      remoteOk: typeof req.query.remoteOk === 'string' ? req.query.remoteOk !== 'false' : undefined,
      preferredLocations,
    });
    const pack = await getCareersHub({ refresh, profile });
    res.json(pack);
  },

  async refreshHub(req: AuthRequest, res: Response): Promise<void> {
    const profile = normalizeCareerProfile(req.body ?? {});
    await invalidateCareersHub(profile);
    const pack = await getCareersHub({ refresh: true, profile });
    res.json(pack);
  },

  async suggestResume(req: AuthRequest, res: Response): Promise<void> {
    const body = (req.body ?? {}) as ResumeData;
    const suggestions = await suggestResumeImprovements(body);
    res.json(suggestions);
  },

  async tailorResume(req: AuthRequest, res: Response): Promise<void> {
    try {
      const result = await tailorResumeToJobDescription(req.body);
      res.json(result);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'TAILOR_INVALID_INPUT') {
        throw new AppError('TAILOR_INVALID_INPUT', 400, 'Provide a valid resume and a job description of 100 to 20,000 characters.');
      }
      if (code === 'GROQ_API_KEY_MISSING') {
        throw new AppError('TAILOR_AI_NOT_CONFIGURED', 503, 'Resume tailoring is unavailable because the AI provider is not configured.');
      }
      if (code === 'TAILOR_RATE_LIMITED') {
        throw new AppError('TAILOR_PROVIDER_RATE_LIMITED', 503, 'Resume tailoring is temporarily rate-limited. Please wait and try again.');
      }
      if (code === 'TAILOR_PROVIDER_UNAVAILABLE') {
        throw new AppError('TAILOR_PROVIDER_UNAVAILABLE', 503, 'Resume tailoring is temporarily unavailable. Please try again later.');
      }
      if (code === 'TAILOR_PROVIDER_AUTH') {
        throw new AppError('TAILOR_PROVIDER_AUTH', 503, 'The AI provider rejected its credentials. Check the API server configuration.');
      }
      if (code === 'TAILOR_PROVIDER_INPUT_TOO_LARGE') {
        throw new AppError('TAILOR_PROVIDER_INPUT_TOO_LARGE', 400, 'The resume and job description are too long for the AI model. Shorten them and try again.');
      }
      if (code === 'TAILOR_PROVIDER_TLS') {
        throw new AppError('TAILOR_PROVIDER_TLS', 503, 'The API cannot verify the AI provider certificate. On Windows, restart with npm run dev:windows-ca.');
      }
      if (code === 'TAILOR_PROVIDER_TIMEOUT') {
        throw new AppError('TAILOR_PROVIDER_TIMEOUT', 503, 'The AI provider timed out. Please try again.');
      }
      if (code === 'TAILOR_MODEL_INVALID') {
        throw new AppError('TAILOR_MODEL_INVALID', 502, 'The AI provider returned an invalid tailoring result. Please retry.');
      }
      throw new AppError('TAILOR_FAILED', 502, 'Resume tailoring failed. Please retry.');
    }
  },

  async importResume(req: AuthRequest, res: Response): Promise<void> {
    if (!req.file) {
      throw new AppError('RESUME_FILE_REQUIRED', 400, 'Choose a PDF resume to import.');
    }
    if (req.file.mimetype !== 'application/pdf' || req.file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new AppError('INVALID_RESUME_PDF', 415, 'Upload a valid PDF file.');
    }

    let result: { text: string };
    try {
      const pdfParse = createRequire(__filename)('pdf-parse') as (buffer: Buffer) => Promise<{ text: string }>;
      result = await pdfParse(req.file.buffer);
    } catch (error) {
      console.error('[careers] resume PDF parsing failed:', error);
      throw new AppError('RESUME_PDF_PARSE_FAILED', 422, 'Could not read this PDF. Try a text-based PDF instead of a scanned image.');
    }
    const text = (result.text ?? '').trim();
    if (text.length < 40) {
      throw new AppError('RESUME_TEXT_TOO_SHORT', 422, 'Could not extract enough text. Scanned PDFs need OCR before import.');
    }

    try {
      const resume = await extractResumeFromText(text);
      res.json({ resume });
    } catch (error) {
      if (error instanceof Error && error.message === 'GROQ_API_KEY_MISSING') {
        throw new AppError('GROQ_API_KEY_MISSING', 503, 'Resume import is unavailable because the AI service is not configured.');
      }
      if (error instanceof Error && error.message === 'RESUME_TEXT_TOO_SHORT') {
        throw new AppError('RESUME_TEXT_TOO_SHORT', 422, 'Could not extract enough text. Scanned PDFs need OCR before import.');
      }
      if (error instanceof Error && error.message === 'RESUME_IMPORT_INVALID') {
        throw new AppError('RESUME_IMPORT_INVALID', 502, 'The resume could not be structured. Try a text-based PDF or edit it manually.');
      }
      if (error instanceof Error && /Groq TLS certificate is not trusted/i.test(error.message)) {
        throw new AppError('GROQ_TLS_UNTRUSTED', 503, 'Groq TLS certificate is not trusted. Restart the dev server with npm run dev:windows-ca.');
      }
      if (error instanceof Error && /rate limit|\b429\b/i.test(error.message)) {
        throw new AppError('GROQ_RATE_LIMITED', 503, 'Resume extraction is temporarily rate-limited. Wait a moment and retry.');
      }
      if (error instanceof Error && error.message === 'Empty chat response from Groq') {
        throw new AppError('GROQ_EMPTY_RESPONSE', 502, 'The AI provider returned an empty resume extraction. Please retry.');
      }
      if (error instanceof Error && /Groq .*request failed|fetch failed|network/i.test(error.message)) {
        throw new AppError('GROQ_UNAVAILABLE', 503, 'Groq is temporarily unreachable. Check the API connection and retry.');
      }
      console.error('[careers] resume extraction provider failed:', error);
      throw new AppError('RESUME_IMPORT_FAILED', 502, 'Resume extraction failed. Check the AI provider configuration and try again.');
    }
  },
};
