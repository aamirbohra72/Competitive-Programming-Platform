import assert from 'node:assert/strict';
import { createEmptyResume, type ResumeTailoringResult } from '../../web/src/types/resume';
import {
  applyTailoringChanges, emptyTailoringState, loadTailoringState, resumeRevision,
  validateTailoringResult, type TailoringState,
} from '../../web/src/components/resume/resumeTailoringState';

const original = {
  ...createEmptyResume(),
  fullName: 'Example Candidate',
  email: 'candidate@example.test',
  summary: 'Built accessible React interfaces.',
  skills: ['React', 'TypeScript', 'React'],
  experience: [{
    id: 'exp-1', company: 'Example', title: 'Engineer', start: '2022', end: '2024',
    bullets: ['Implemented accessible React interfaces.', 'Reviewed TypeScript code.'],
  }],
};
const result: ResumeTailoringResult = {
  changes: [
    { id: 'summary', kind: 'summary', before: original.summary, after: 'Developed accessible interfaces with React.',
      reason: 'Highlight the supported frontend experience.', evidence: [{ section: 'summary' }] },
    { id: 'bullet', kind: 'experience', entryId: 'exp-1', bulletIndex: 0,
      before: original.experience[0].bullets[0], after: 'Developed accessible user interfaces using React.',
      reason: 'Make the relevant work clearer.', evidence: [{ section: 'experience', entryId: 'exp-1', bulletIndex: 0 }] },
    { id: 'skills', kind: 'skills', before: original.skills, after: ['TypeScript', 'React', 'React'],
      reason: 'Prioritize TypeScript.', evidence: [{ section: 'skills', index: 1 }] },
  ],
  matchedRequirements: [{ requirement: 'React', evidence: [{ section: 'skills', index: 0 }] }],
  missingRequirements: ['No Kubernetes evidence in this resume.'],
  warnings: [],
};
const sourceSnapshot = JSON.stringify(original);
const draft = applyTailoringChanges(original, result, ['summary']);
assert.equal(draft.summary, result.changes[0].after);
assert.deepEqual(draft.experience, original.experience);
assert.equal(JSON.stringify(original), sourceSnapshot);
assert.deepEqual(applyTailoringChanges(original, result, []), original);
assert.deepEqual(applyTailoringChanges(original, result, ['skills']).skills, ['TypeScript', 'React', 'React']);
assert.throws(() => applyTailoringChanges(original, result, ['unknown']), /unknown edit/i);
assert.throws(() => applyTailoringChanges(original, result, ['summary', 'summary']), /unknown edit/i);
assert.throws(() => validateTailoringResult({ ...result, changes: [...result.changes, result.changes[0]] }, original), /duplicate/i);
assert.throws(() => validateTailoringResult({
  ...result, changes: [{ ...result.changes[0], before: 'Stale content' }],
}, original), /no longer match/i);
assert.throws(() => validateTailoringResult({
  ...result, changes: [{ ...result.changes[1], entryId: 'missing' }],
}, original), /no longer match/i);
assert.throws(() => validateTailoringResult({
  ...result, changes: [{ ...result.changes[2], after: ['React', 'Kubernetes', 'React'] }],
}, original), /only reorder/i);
assert.throws(() => validateTailoringResult({
  ...result, changes: [{ ...result.changes[2], after: ['React', 'TypeScript'] }],
}, original), /only reorder/i);
assert.throws(() => validateTailoringResult({
  ...result, changes: [{ ...result.changes[0], evidence: [{ section: 'skills', index: 50 }] }],
}, original), /missing resume evidence/i);
assert.throws(() => validateTailoringResult({
  ...result, changes: [{ ...result.changes[0], kind: 'email' }],
}, original));

const state: TailoringState = {
  version: 1, activeView: 'tailored', jobDescription: 'Frontend role. '.repeat(10),
  session: {
    original, sourceRevision: resumeRevision(original), jobDescription: 'Frontend role. '.repeat(10).trim(),
    result, selectedIds: ['summary'], appliedIds: ['summary'], draft, manuallyEdited: false,
  },
};
assert.deepEqual(loadTailoringState(JSON.stringify(state), original).session?.draft, draft);
const manual = { ...state, session: { ...state.session!, draft: { ...draft, summary: 'My manual revision.' }, manuallyEdited: true } };
assert.equal(loadTailoringState(JSON.stringify(manual), original).session?.draft?.summary, 'My manual revision.');
assert.deepEqual(loadTailoringState(null, original), emptyTailoringState());
assert.throws(() => loadTailoringState('{invalid', original));
assert.throws(() => loadTailoringState(JSON.stringify(state), { ...original, summary: 'Changed source.' }), /different source/i);
assert.throws(() => loadTailoringState(JSON.stringify({ ...state, jobDescription: 'Different role. '.repeat(10) }), original), /different source/i);
assert.throws(() => loadTailoringState(JSON.stringify({
  ...state, session: { ...state.session, draft: null },
}), original), /inconsistent/i);
assert.throws(() => loadTailoringState(JSON.stringify({
  ...manual, session: { ...manual.session, manuallyEdited: false },
}), original), /inconsistent/i);
const { summary, ...otherFields } = original;
const reorderedOriginal = { summary, ...otherFields };
assert.equal(resumeRevision(reorderedOriginal), resumeRevision(original));
console.log('PASS: selective edits, immutable original, guarded targets/evidence/permutations, reload/manual edits, stale/corrupt state.');
