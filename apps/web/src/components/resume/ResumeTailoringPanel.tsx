'use client';

import { useEffect, useId, useState } from 'react';
import type { ResumeData } from '@/types/resume';
import {
  changeLabel, evidenceText, hasTailoringContent, type TailoringState,
} from './resumeTailoringState';
import styles from './resume.module.css';

type Props = {
  state: TailoringState;
  original: ResumeData;
  signedIn: boolean;
  generating: boolean;
  busy: boolean;
  storageBlocked: boolean;
  onJobDescription: (value: string) => void;
  onGenerate: () => void;
  onSelect: (id: string, selected: boolean) => void;
  onApply: () => void;
  onDiscard: () => void;
  onView: (view: 'original' | 'tailored') => void;
  onResetStorage: () => void;
};

export function ResumeTailoringPanel({
  state, original, signedIn, generating, busy, storageBlocked,
  onJobDescription, onGenerate, onSelect, onApply, onDiscard, onView, onResetStorage,
}: Props) {
  const [consent, setConsent] = useState(false);
  const id = useId();
  const length = state.jobDescription.trim().length;
  const session = state.session;
  const hasContent = hasTailoringContent(original);
  useEffect(() => setConsent(false), [state.jobDescription]);

  return (
    <section className={`${styles.tailoring} ${styles.noPrint}`} aria-label="Job description resume tailoring">
      <details open>
        <summary className={styles.tailoringHeading}>Tailor to Job Description</summary>
        <p className={styles.tailoringHelp}>
          Bring your relevant experience forward. Review every suggestion for accuracy;
          missing qualifications will not be added to your resume.
        </p>
        <label className={styles.label} htmlFor={`${id}-jd`}>Paste the job description</label>
        <textarea
          id={`${id}-jd`}
          className={`${styles.textarea} ${styles.tailoringJd}`}
          value={state.jobDescription}
          maxLength={20_000}
          onChange={(event) => onJobDescription(event.target.value)}
          aria-describedby={`${id}-limits`}
          placeholder="Paste the role, responsibilities, and required qualifications..."
        />
        <p id={`${id}-limits`} className={styles.tailoringHelp}>
          {length.toLocaleString()} / 20,000 characters (minimum 100). Source: your original resume.
          {!hasContent && ' Add a summary or an experience/project bullet first.'}
        </p>
        <label className={styles.tailoringCheck}>
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>
            I agree to send the JD and professional resume content to the configured AI provider (Groq).
            Contact fields are excluded; remove private information from pasted text and resume descriptions.
          </span>
        </label>
        <div className={styles.tailoringActions}>
          <button type="button" className={styles.btnPrimary} onClick={onGenerate}
            disabled={!signedIn || !consent || length < 100 || length > 20_000 || !hasContent || generating || busy || storageBlocked}>
            {generating ? 'Generating suggestions...' : 'Generate tailored suggestions'}
          </button>
          <span className={styles.tailoringHelp} role="status" aria-live="polite">
            {!signedIn ? 'Sign in to generate suggestions.' : generating ? 'Your original and saved draft are unchanged while AI works.' : ''}
          </span>
        </div>
        {storageBlocked && (
          <div className={`${styles.alert} ${styles.alertWarn}`} role="alert">
            Local tailoring storage needs attention. Your original resume is unchanged.
            <button type="button" className={styles.btnGhost} onClick={onResetStorage}>Reset local tailoring data</button>
          </div>
        )}
        {session && (
          <div className={styles.tailoringResults}>
            <h3 className={styles.sectionTitle}>Review suggested edits</h3>
            <p className={styles.tailoringHelp}>
              Nothing is selected automatically. AI can make mistakes; evidence references are not factual verification.
            </p>
            {session.result.warnings.length > 0 && (
              <ul className={styles.tailoringGaps}>{session.result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
            )}
            {session.result.matchedRequirements.length > 0 && (
              <details className={styles.tailoringEvidence}>
                <summary>Requirements supported by your resume ({session.result.matchedRequirements.length})</summary>
                <ul>
                  {session.result.matchedRequirements.map((match, index) => (
                    <li key={index}>
                      <strong>{match.requirement}</strong>
                      <ul>{match.evidence.map((reference, referenceIndex) => (
                        <li key={referenceIndex}>{evidenceText(session.original, reference)}</li>
                      ))}</ul>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {session.result.missingRequirements.length > 0 && (
              <div className={styles.tailoringGaps}>
                <h4>Gaps - not added to your resume</h4>
                <ul>{session.result.missingRequirements.map((gap, index) => <li key={index}>{gap}</li>)}</ul>
              </div>
            )}
            {(['summary', 'skills', 'tools', 'experience', 'projects'] as const).map((kind) => {
              const changes = session.result.changes.filter((change) => change.kind === kind);
              if (!changes.length) return null;
              return (
                <fieldset key={kind} className={styles.tailoringGroup}>
                  <legend>{kind === 'summary' ? 'Summary' : `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`}</legend>
                  {changes.map((change) => (
                    <article key={change.id} className={styles.tailoringChange}>
                      <label className={styles.tailoringCheck}>
                        <input type="checkbox" checked={session.selectedIds.includes(change.id)}
                          disabled={generating || busy}
                          onChange={(event) => onSelect(change.id, event.target.checked)} />
                        <strong>{changeLabel(session.original, change)}</strong>
                      </label>
                      <div className={styles.tailoringDiff}>
                        <div><span className={styles.label}>Original</span><p>{Array.isArray(change.before) ? change.before.join(', ') : change.before}</p></div>
                        <div><span className={styles.label}>Suggested</span><p>{Array.isArray(change.after) ? change.after.join(', ') : change.after}</p></div>
                      </div>
                      <p className={styles.tailoringHelp}>{change.reason}</p>
                      <details className={styles.tailoringEvidence}>
                        <summary>Source evidence</summary>
                        <ul>{change.evidence.map((reference, index) => <li key={index}>{evidenceText(session.original, reference)}</li>)}</ul>
                      </details>
                    </article>
                  ))}
                </fieldset>
              );
            })}
            {session.result.changes.length === 0 && <p role="status">No supported changes found. Your original resume is unchanged.</p>}
            <div className={styles.tailoringActions}>
              <button type="button" className={styles.btnPrimary} onClick={onApply}
                disabled={session.selectedIds.length === 0 || busy || generating || storageBlocked}>
                Apply selected changes ({session.selectedIds.length})
              </button>
              <button type="button" className={styles.btnGhost} onClick={onDiscard}>Discard tailoring session</button>
            </div>
          </div>
        )}
      </details>
      {session?.draft && (
        <div className={styles.tailoringViews} aria-label="Resume version">
          <button type="button" className={styles.btnGhost} aria-pressed={state.activeView === 'original'} onClick={() => onView('original')}>Original</button>
          <button type="button" className={styles.btnGhost} aria-pressed={state.activeView === 'tailored'} onClick={() => onView('tailored')}>Tailored</button>
          <span className={styles.tailoringHelp}>
            Editing and downloading: <strong>{state.activeView === 'tailored' ? 'Tailored draft' : 'Original resume'}</strong>.
            {state.activeView === 'tailored' && ' Switch to Original to import a PDF or get generic suggestions.'}
          </span>
        </div>
      )}
      <p className={styles.tailoringHelp}>Original and latest draft are saved only in this browser, not synced to your account. Shared-device users can access browser storage.</p>
    </section>
  );
}
