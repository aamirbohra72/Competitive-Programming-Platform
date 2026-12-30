import { z } from 'zod';
import type { ResumeData, ResumeTailoringResult, TailoringChange, TailoringEvidence } from '../../types/resume';

const text = z.string();
const resumeDataSchema: z.ZodType<ResumeData> = z.object({
  fullName: text, headline: text, email: text,
  phone: text.optional(), location: text.optional(), linkedin: text.optional(),
  github: text.optional(), leetcode: text.optional(), portfolio: text.optional(),
  summary: text, skills: z.array(text), tools: z.array(text),
  experience: z.array(z.object({
    id: text, company: text, title: text, location: text.optional(),
    start: text, end: text, bullets: z.array(text),
  }).strict()),
  projects: z.array(z.object({
    id: text, name: text, link: text.optional(), tech: text.optional(), bullets: z.array(text),
  }).strict()),
  education: z.array(z.object({
    id: text, school: text, degree: text, year: text, details: text.optional(),
  }).strict()),
  achievements: z.array(z.object({
    id: text, title: text, year: text.optional(), description: text.optional(),
  }).strict()),
}).strict();

const index = z.number().int().nonnegative();
const evidenceSchema = z.discriminatedUnion('section', [
  z.object({ section: z.literal('summary') }).strict(),
  z.object({ section: z.literal('skills'), index }).strict(),
  z.object({ section: z.literal('tools'), index }).strict(),
  z.object({ section: z.literal('experience'), entryId: text.min(1), bulletIndex: index }).strict(),
  z.object({ section: z.literal('projects'), entryId: text.min(1), bulletIndex: index }).strict(),
]);
const detail = {
  id: text.min(1).max(100),
  reason: text.trim().min(1).max(3000),
  evidence: z.array(evidenceSchema).min(1).max(40),
};
const rewrite = { before: text.max(10_000), after: text.trim().min(1).max(10_000) };
const changeSchema = z.discriminatedUnion('kind', [
  z.object({ ...detail, kind: z.literal('summary'), ...rewrite }).strict(),
  z.object({ ...detail, kind: z.literal('skills'), before: z.array(text).max(40), after: z.array(text).max(40) }).strict(),
  z.object({ ...detail, kind: z.literal('tools'), before: z.array(text).max(40), after: z.array(text).max(40) }).strict(),
  z.object({ ...detail, kind: z.literal('experience'), entryId: text.min(1), bulletIndex: index, ...rewrite }).strict(),
  z.object({ ...detail, kind: z.literal('projects'), entryId: text.min(1), bulletIndex: index, ...rewrite }).strict(),
]);
const resultSchema = z.object({
  changes: z.array(changeSchema).max(40),
  matchedRequirements: z.array(z.object({
    requirement: text.trim().min(1).max(3000),
    evidence: z.array(evidenceSchema).min(1).max(40),
  }).strict()).max(40),
  missingRequirements: z.array(text.trim().min(1).max(3000)).max(40),
  warnings: z.array(text.trim().min(1).max(3000)).max(40),
}).strict();

const sessionSchema = z.object({
  original: resumeDataSchema,
  sourceRevision: text,
  jobDescription: text.trim().min(100).max(20_000),
  result: resultSchema,
  selectedIds: z.array(text).max(40),
  appliedIds: z.array(text).max(40),
  draft: resumeDataSchema.nullable(),
  manuallyEdited: z.boolean(),
}).strict();
const stateSchema = z.object({
  version: z.literal(1),
  jobDescription: text.max(20_000),
  activeView: z.enum(['original', 'tailored']),
  session: sessionSchema.nullable(),
}).strict();

export type TailoringState = z.infer<typeof stateSchema>;

export function emptyTailoringState(): TailoringState {
  return { version: 1, jobDescription: '', activeView: 'original', session: null };
}

export function resumeRevision(resume: ResumeData): string {
  return JSON.stringify(resumeDataSchema.parse(resume));
}

export function hasTailoringContent(resume: ResumeData): boolean {
  return Boolean(resume.summary.trim() || [...resume.experience, ...resume.projects]
    .some((entry) => entry.bullets.some((bullet) => bullet.trim())));
}

export function evidenceText(resume: ResumeData, evidence: TailoringEvidence): string | undefined {
  switch (evidence.section) {
    case 'summary': return resume.summary || undefined;
    case 'skills':
    case 'tools': return resume[evidence.section][evidence.index];
    case 'experience':
    case 'projects': return resume[evidence.section]
      .find((entry) => entry.id === evidence.entryId)?.bullets[evidence.bulletIndex];
  }
}

export function changeLabel(resume: ResumeData, change: TailoringChange): string {
  switch (change.kind) {
    case 'summary': return 'Professional summary';
    case 'skills': return 'Skills order';
    case 'tools': return 'Tools order';
    case 'experience': return `${resume.experience.find((entry) => entry.id === change.entryId)?.company ?? 'Experience'} - bullet ${change.bulletIndex + 1}`;
    case 'projects': return `${resume.projects.find((entry) => entry.id === change.entryId)?.name ?? 'Project'} - bullet ${change.bulletIndex + 1}`;
  }
}

export function validateTailoringResult(input: unknown, original: ResumeData): ResumeTailoringResult {
  const result = resultSchema.parse(input);
  const ids = new Set<string>();
  const targets = new Set<string>();
  const validateEvidence = (evidence: TailoringEvidence[]) => {
    if (evidence.some((reference) => !evidenceText(original, reference)?.trim())) {
      throw new Error('Suggestions reference missing resume evidence. Generate suggestions again.');
    }
  };
  for (const change of result.changes) {
    const target = 'entryId' in change
      ? `${change.kind}:${change.entryId}:${change.bulletIndex}` : change.kind;
    if (ids.has(change.id) || targets.has(target)) {
      throw new Error('Suggestions contain duplicate edits. Generate suggestions again.');
    }
    ids.add(change.id);
    targets.add(target);
    validateEvidence(change.evidence);
    const before = change.kind === 'summary' ? original.summary
      : change.kind === 'skills' || change.kind === 'tools' ? original[change.kind]
        : original[change.kind].find((entry) => entry.id === change.entryId)?.bullets[change.bulletIndex];
    if (JSON.stringify(before) !== JSON.stringify(change.before) ||
        JSON.stringify(change.before) === JSON.stringify(change.after)) {
      throw new Error('Suggestions no longer match the source resume. Generate suggestions again.');
    }
    if (change.kind === 'skills' || change.kind === 'tools') {
      if (JSON.stringify([...change.before].sort()) !== JSON.stringify([...change.after].sort())) {
        throw new Error('Suggestions may only reorder existing skills and tools.');
      }
    }
  }
  result.matchedRequirements.forEach((match) => validateEvidence(match.evidence));
  return result;
}

export function applyTailoringChanges(
  original: ResumeData, result: ResumeTailoringResult, selectedIds: string[],
): ResumeData {
  validateTailoringResult(result, original);
  if (new Set(selectedIds).size !== selectedIds.length ||
      selectedIds.some((id) => !result.changes.some((change) => change.id === id))) {
    throw new Error('An unknown edit was selected. Generate suggestions again.');
  }
  const draft: ResumeData = JSON.parse(JSON.stringify(original));
  for (const change of result.changes.filter((entry) => selectedIds.includes(entry.id))) {
    switch (change.kind) {
      case 'summary': draft.summary = change.after; break;
      case 'skills':
      case 'tools': draft[change.kind] = [...change.after]; break;
      case 'experience':
      case 'projects': {
        const entry = draft[change.kind].find((item) => item.id === change.entryId);
        if (!entry) throw new Error('The original resume has changed. Generate suggestions again.');
        entry.bullets[change.bulletIndex] = change.after;
        break;
      }
    }
  }
  return draft;
}

export function loadTailoringState(raw: string | null, original: ResumeData): TailoringState {
  if (!raw) return emptyTailoringState();
  const state = stateSchema.parse(JSON.parse(raw));
  if (state.session) {
    const session = state.session;
    if (session.sourceRevision !== resumeRevision(original) ||
        session.sourceRevision !== resumeRevision(session.original) ||
        session.jobDescription !== state.jobDescription.trim()) {
      throw new Error('Saved tailoring belongs to a different source resume or job description.');
    }
    applyTailoringChanges(session.original, session.result, session.selectedIds);
    const applied = applyTailoringChanges(session.original, session.result, session.appliedIds);
    if ((!session.draft && (session.manuallyEdited || session.appliedIds.length > 0)) ||
        (session.draft && !session.manuallyEdited && resumeRevision(session.draft) !== resumeRevision(applied))) {
      throw new Error('Saved tailored draft is inconsistent with its selected changes.');
    }
  }
  if (state.activeView === 'tailored' && !state.session?.draft) {
    throw new Error('The saved tailored draft could not be found.');
  }
  return state;
}
