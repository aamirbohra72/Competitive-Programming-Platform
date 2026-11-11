'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Award, Bell, BookOpen, CalendarDays, Check, CheckCircle2, ChevronRight, ClipboardList, Clock3, Copy, ExternalLink, FileText, Flame, GraduationCap, Linkedin, RefreshCw, Save, Share2, Target, Trophy, X } from 'lucide-react';
import { z } from 'zod';
import { DashboardShell } from '@/components/DashboardShell';
import { api } from '@/lib/api';
import { getToken, getUser } from '@/lib/auth';
import type { LeaderboardOverviewResponse } from '@/lib/leaderboard-overview';
import { completeLearningItem, fetchCourseProgress, fetchLearningSummary, submitFdeAssessmentAnswer } from '@/lib/learningProgress';
import { FDE_ASSESSMENTS, FDE_COURSE_ID, FDE_COURSE_TITLE, FDE_LESSON_COUNT, FDE_MODULES, FDE_PROGRESS_TOTAL, FDE_TOTAL_WEEKS } from '@/data/fde-bootcamp';
import styles from './course.module.css';

type View = 'classes' | 'notes' | 'assignment';
type FdeModuleCohortStats = {
  moduleId: string;
  solved: number;
  assigned: number;
  psp: number;
  rank: number;
  cohortSize: number;
};
const draftSchema = z.record(z.object({ text: z.string().max(30000), checked: z.array(z.number().int().min(0).max(2)) }));
type Drafts = z.infer<typeof draftSchema>;
const views: Array<{ id: View; title: string; icon: typeof BookOpen }> = [
  { id: 'classes', title: 'Core curriculum', icon: GraduationCap },
  { id: 'notes', title: 'Learning notes', icon: BookOpen },
  { id: 'assignment', title: 'Assignments', icon: ClipboardList },
];
const validItems = new Set([
  ...FDE_MODULES.flatMap((module) => module.lessons.flatMap((lesson) => [`${lesson.id}:notes`, `${lesson.id}:assignment`])),
  ...Object.entries(FDE_ASSESSMENTS).flatMap(([moduleId, questions]) => questions.map((question) => `fde-assessment-v2:${moduleId}:${question.id}`)),
]);

function assessmentItemId(moduleId: string, questionId: string) {
  return `fde-assessment-v2:${moduleId}:${questionId}`;
}

function getDailyResetLabel() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const minutesLeft = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 60000));
  return `${Math.floor(minutesLeft / 60)}h ${minutesLeft % 60}m left`;
}

function FdeCourseWorkspace() {
  const router = useRouter();
  const query = useSearchParams();
  const selectedModule = FDE_MODULES.find((module) => module.id === query.get('module')) ?? FDE_MODULES[0];
  const selectedLesson = selectedModule.lessons.find((lesson) => lesson.id === query.get('lesson')) ?? selectedModule.lessons[0];
  const view: View = query.get('view') === 'notes' ? 'notes' : query.get('view') === 'assignment' ? 'assignment' : 'classes';
  const moduleIndex = FDE_MODULES.indexOf(selectedModule);
  const lessonIndex = selectedModule.lessons.indexOf(selectedLesson);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Drafts>({});
  const [storageKey, setStorageKey] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardOverviewResponse | null>(null);
  const [fdeCohortStats, setFdeCohortStats] = useState<FdeModuleCohortStats | null>(null);
  const [cohortLoading, setCohortLoading] = useState(false);
  const [cohortError, setCohortError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareText, setShareText] = useState('');
  const [copied, setCopied] = useState(false);
  const [headerPanel, setHeaderPanel] = useState<'goals' | 'profile' | 'notifications' | null>(null);
  const [notificationTab, setNotificationTab] = useState<'all' | 'unread'>('all');
  const [readNotifications, setReadNotifications] = useState<Set<string>>(new Set());
  const [streak, setStreak] = useState({ currentStreak: 0, longestStreak: 0 });
  const [todayCompletions, setTodayCompletions] = useState(0);
  const [dailyResetLabel, setDailyResetLabel] = useState('');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizScores, setQuizScores] = useState<Record<string, number>>({});
  const [quizResults, setQuizResults] = useState<Record<string, { correct: boolean; correctAnswerIndex: number }>>({});
  const draft = drafts[selectedLesson.id] ?? { text: '', checked: [] };
  const moduleReadCount = selectedModule.lessons.filter((lesson) => completed.has(`${lesson.id}:notes`)).length;
  const moduleAssignmentCount = selectedModule.lessons.filter((lesson) => completed.has(`${lesson.id}:assignment`)).length;
  const percent = Math.round(completed.size / FDE_PROGRESS_TOTAL * 100);
  const practice = leaderboardData?.me?.practiceByDifficulty.total;
  const psp = practice && practice.total > 0 ? Math.round((practice.solved / practice.total) * 100) : null;
  const moduleQuestions = FDE_ASSESSMENTS[selectedModule.id] ?? [];
  const activeCohortStats = fdeCohortStats?.moduleId === selectedModule.id ? fdeCohortStats : null;
  const moduleCorrect = activeCohortStats?.solved ?? moduleQuestions.filter((question) => quizScores[assessmentItemId(selectedModule.id, question.id)] === 100).length;
  const modulePsp = activeCohortStats?.psp ?? (moduleQuestions.length > 0 ? Math.round((moduleCorrect / moduleQuestions.length) * 100) : null);
  const rankDisplay = activeCohortStats ? `#${activeCohortStats.rank}` : signedIn ? cohortLoading ? 'Loading...' : 'Unavailable' : 'Sign in to rank';
  const certificateStatus = percent >= 80 ? 'Eligible' : percent > 0 ? 'In progress' : 'Not started';
  const performanceText = `I’m making progress in the ${FDE_COURSE_TITLE}!\n\nCourse progress: ${percent}%\n${selectedModule.title} PSP: ${modulePsp ?? 0}% (${moduleCorrect}/${moduleQuestions.length} solved)\nFDE module rank: ${rankDisplay}${activeCohortStats ? ` of ${activeCohortStats.cohortSize}` : ''}\n\nBuilding practical skills in Python, cloud, RAG, and production AI.`;
  const courseNotifications = [
    ...(!signedIn ? [{ id: 'sign-in', title: 'Sync your course progress', message: 'Sign in to save learning activity and streaks to your account.', href: '/sign-in?redirect_url=%2Flearn%2Ffde-bootcamp', action: 'Sign in' }] : []),
    ...(signedIn && todayCompletions === 0 ? [{ id: 'daily-goal', title: 'Your daily goal is ready', message: 'Complete one learning item today to keep your course activity moving.', href: `/learn/fde-bootcamp?module=${selectedModule.id}&lesson=${selectedLesson.id}&view=notes`, action: 'Continue learning' }] : []),
    ...(percent >= 80 ? [{ id: 'certificate', title: 'Certificate available', message: `You have completed ${percent}% of FDE Bootcamp and can claim your certificate.`, href: '/certificates', action: 'View certificate' }] : []),
  ];
  const unreadNotificationCount = courseNotifications.filter((item) => !readNotifications.has(item.id)).length;
  const visibleNotifications = notificationTab === 'unread' ? courseNotifications.filter((item) => !readNotifications.has(item.id)) : courseNotifications;

  const navigate = (moduleId: string, lessonId: string, nextView: View) => {
    setError(''); setNotice('');
    router.push(`/learn/fde-bootcamp?module=${moduleId}&lesson=${lessonId}&view=${nextView}`, { scroll: false });
  };

  const refreshProgress = async () => {
    if (!getToken()) return;
    setLoading(true);
    setError('');
    try {
      const [progress, summary] = await Promise.all([fetchCourseProgress(FDE_COURSE_ID), fetchLearningSummary()]);
      setCompleted(new Set(progress?.items?.filter((item) => item.completed && validItems.has(item.itemId)).map((item) => item.itemId) ?? []));
      setQuizScores(Object.fromEntries(progress?.items?.filter((item) => item.itemId.startsWith('fde-assessment-v2:')).map((item) => [item.itemId, item.score ?? 0]) ?? []));
      setTodayCompletions(progress?.items?.filter((item) => item.completed && item.completedAt && new Date(item.completedAt).toDateString() === new Date().toDateString()).length ?? 0);
      if (summary) setStreak({ currentStreak: summary.streak.currentStreak, longestStreak: summary.streak.longestStreak });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load course progress.'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const key = `fde-bootcamp-drafts:${getUser()?.id ?? 'guest'}`;
    setStorageKey(key);
    setSignedIn(Boolean(getToken()));
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = draftSchema.safeParse(JSON.parse(stored));
        if (parsed.success) setDrafts(parsed.data);
      }
    } catch { setError('Saved assignment drafts could not be read on this device.'); }
    void refreshProgress();
    if (getToken()) {
      void api.get<LeaderboardOverviewResponse>(`/leaderboard/overview?year=${new Date().getFullYear()}`)
        .then(setLeaderboardData)
        .catch(() => setLeaderboardData(null));
    }
  }, []);

  useEffect(() => {
    if (!signedIn) {
      setFdeCohortStats(null);
      return;
    }
    let cancelled = false;
    setCohortLoading(true);
    setCohortError('');
    void (async () => {
      try {
        await api.post<{ enrolled: boolean }>('/progress/fde/enroll', {});
        const stats = await api.get<FdeModuleCohortStats>(`/progress/fde/module/${encodeURIComponent(selectedModule.id)}`);
        if (!cancelled) setFdeCohortStats(stats);
      } catch (cause) {
        if (!cancelled) setCohortError(cause instanceof Error ? cause.message : 'Could not load FDE module rank.');
      } finally {
        if (!cancelled) setCohortLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedModule.id, signedIn]);

  useEffect(() => {
    const updateResetLabel = () => setDailyResetLabel(getDailyResetLabel());
    updateResetLabel();
    const timer = window.setInterval(updateResetLabel, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!headerPanel) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHeaderPanel(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [headerPanel]);

  const toggleHeaderPanel = (panel: 'goals' | 'profile' | 'notifications') => {
    setHeaderPanel((current) => current === panel ? null : panel);
  };

  const markNotificationRead = (id: string) => {
    setReadNotifications((current) => new Set(current).add(id));
  };

  const openPerformanceShare = () => {
    setShareText(performanceText);
    setCopied(false);
    setShareOpen(true);
  };

  const copyShareText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
    } catch {
      setNotice('Clipboard access is unavailable. Select and copy the post text.');
    }
  };

  const shareOnLinkedIn = () => {
    const shareUrl = new URL('https://www.linkedin.com/sharing/share-offsite/');
    shareUrl.searchParams.set('url', window.location.href);
    window.open(shareUrl.toString(), '_blank', 'noopener,noreferrer');
  };

  const updateDraft = (changes: Partial<Drafts[string]>) => {
    setDrafts((current) => ({ ...current, [selectedLesson.id]: { ...draft, ...changes } }));
    setNotice('Unsaved changes');
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(drafts));
      setNotice('Draft saved on this device');
    } catch { setError('Could not save the draft. Browser storage may be full or disabled.'); }
  };

  const markComplete = async (itemType: 'notes' | 'assignment') => {
    if (!getToken()) { setError('Sign in to save completion to your account.'); return; }
    if (itemType === 'assignment' && (draft.checked.length !== selectedLesson.assignment.tasks.length || draft.text.trim().length < 80)) {
      setError('Complete every checklist item and add at least 80 characters of solution evidence.'); return;
    }
    setSaving(true); setError('');
    try {
      const result = await completeLearningItem({
        courseId: FDE_COURSE_ID, courseKind: 'catalog', title: FDE_COURSE_TITLE,
        itemId: `${selectedLesson.id}:${itemType}`, itemType: itemType === 'notes' ? 'tutorial' : 'assignment',
        itemTitle: `${selectedLesson.title} - ${itemType === 'notes' ? 'Learning notes' : 'Assignment'}`,
        itemHref: `/learn/fde-bootcamp?module=${selectedModule.id}&lesson=${selectedLesson.id}&view=${itemType}`,
        totalCount: FDE_PROGRESS_TOTAL,
      });
      setCompleted(new Set(result.progress.items?.filter((item) => item.completed && validItems.has(item.itemId)).map((item) => item.itemId) ?? []));
      if (itemType === 'assignment') saveDraft();
      setNotice(itemType === 'assignment' ? 'Self-reviewed assignment completion saved' : 'Learning notes marked complete');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save completion.'); }
    finally { setSaving(false); }
  };

  const submitAssessmentQuestion = async (question: (typeof moduleQuestions)[number]) => {
    const itemId = assessmentItemId(selectedModule.id, question.id);
    const answerIndex = quizAnswers[itemId];
    if (answerIndex === undefined) { setError('Choose an answer before submitting.'); return; }
    if (!getToken()) { setError('Sign in to save your assessment score.'); return; }
    setSaving(true); setError('');
    try {
        const result = await submitFdeAssessmentAnswer({ moduleId: selectedModule.id, questionId: question.id, answerIndex });
        setQuizResults((current) => ({ ...current, [itemId]: { correct: result.correct, correctAnswerIndex: result.correctAnswerIndex } }));
        if (result.progress) {
          const items = result.progress.items ?? [];
          setCompleted(new Set(items.filter((item) => item.completed && validItems.has(item.itemId)).map((item) => item.itemId)));
          setQuizScores(Object.fromEntries(items.filter((item) => item.itemId.startsWith('fde-assessment-v2:')).map((item) => [item.itemId, item.score ?? 0])));
        }
        if (result.correct) {
          const cohortStats = await api.get<FdeModuleCohortStats>(`/progress/fde/module/${encodeURIComponent(selectedModule.id)}`);
          setFdeCohortStats(cohortStats);
        }
        setNotice(result.correct ? 'Correct answer saved to your FDE module progress.' : 'Not quite. Review the feedback and try again.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your assessment answer.'); }
    finally { setSaving(false); }
  };

  const allLessons = FDE_MODULES.flatMap((module) => module.lessons.map((lesson) => ({ module, lesson })));
  const nextLesson = allLessons[allLessons.findIndex((entry) => entry.lesson.id === selectedLesson.id) + 1];

  return (
    <DashboardShell immersive mainClassName={styles.shell}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <Link href="/learn" className={styles.iconButton} aria-label="Back to courses" title="Back to courses"><ArrowLeft size={20} /></Link>
          <GraduationCap size={26} className={styles.brandIcon} aria-hidden="true" />
          <h1>FDE Bootcamp</h1>
        </div>
        <nav aria-label="Course views" className={styles.tabs}>
          {views.map(({ id, title, icon: Icon }) => <button key={id} type="button" aria-current={view === id ? 'page' : undefined} className={view === id ? styles.activeTab : ''} onClick={() => navigate(selectedModule.id, selectedLesson.id, id)}><Icon size={17} aria-hidden="true" />{title}</button>)}
        </nav>
        <div className={styles.headerTools}>
          <button type="button" className={styles.headerToolButton} aria-label={`Daily goals, ${streak.currentStreak} day streak`} aria-expanded={headerPanel === 'goals'} onClick={() => toggleHeaderPanel('goals')}>
            <Flame size={20} aria-hidden="true" /><strong>{streak.currentStreak}</strong><span>{dailyResetLabel || 'Daily goals'}</span>
          </button>
          <button type="button" className={styles.headerIconButton} aria-label="View streak and course stats" aria-expanded={headerPanel === 'profile'} onClick={() => toggleHeaderPanel('profile')}><Trophy size={20} aria-hidden="true" /></button>
          <button type="button" className={styles.headerIconButton} aria-label="Notifications" aria-expanded={headerPanel === 'notifications'} onClick={() => { setNotificationTab('all'); toggleHeaderPanel('notifications'); }}><Bell size={20} aria-hidden="true" />{unreadNotificationCount > 0 && <span className={styles.notificationBadge}>{unreadNotificationCount}</span>}</button>
          {headerPanel && <section className={styles.headerPopover} aria-label={headerPanel === 'goals' ? 'Daily goals' : headerPanel === 'profile' ? 'Streak and course stats' : 'Course notifications'}>
            {headerPanel === 'goals' && <>
              <header className={styles.popoverHeading}><div><Flame size={19} aria-hidden="true" /><h2>Daily Goals</h2></div><button type="button" className={styles.closePopover} aria-label="Close daily goals" onClick={() => setHeaderPanel(null)}><X size={17} /></button></header>
              <p className={styles.popoverBanner}>Build your streak with a little progress every day.</p>
              <div className={styles.goalSummary}>
                <article><span>Total Streak</span><strong><Flame size={22} aria-hidden="true" />{streak.currentStreak}<small>Day Streak</small></strong><p>Best: {streak.longestStreak} days</p></article>
                <article><span>Daily Goal</span><strong>{todayCompletions > 0 ? '1 / 1' : '0 / 1'}<small>learning items</small></strong><div className={styles.goalTrack}><span style={{ width: todayCompletions > 0 ? '100%' : '0%' }} /></div><p>{dailyResetLabel} today</p></article>
              </div>
            </>}
            {headerPanel === 'profile' && <>
              <header className={styles.popoverHeading}><div><Trophy size={19} aria-hidden="true" /><h2>Your learning stats</h2></div><button type="button" className={styles.closePopover} aria-label="Close learning stats" onClick={() => setHeaderPanel(null)}><X size={17} /></button></header>
              <p className={styles.profileIntro}>FDE Bootcamp and platform progress</p>
              <div className={styles.profileStats}>
                <article><span>Current streak</span><strong><Flame size={17} aria-hidden="true" />{streak.currentStreak} days</strong></article>
                <article><span>Best streak</span><strong><Flame size={17} aria-hidden="true" />{streak.longestStreak} days</strong></article>
                <article><span>Platform PSP</span><strong>{psp == null ? '—' : `${psp}%`}</strong></article>
                <article><span>Current module PSP</span><strong>{modulePsp == null ? '—' : `${modulePsp}%`}</strong></article>
                <article><span>FDE progress</span><strong>{percent}%</strong></article>
                <article><span>Attendance</span><strong>Not tracked</strong></article>
                <article><span>Learning items today</span><strong>{todayCompletions}</strong></article>
              </div>
              <Link href="/leaderboard" className={styles.popoverLink} onClick={() => setHeaderPanel(null)}>View platform profile<ChevronRight size={16} aria-hidden="true" /></Link>
            </>}
            {headerPanel === 'notifications' && <>
              <header className={styles.popoverHeading}><div><Bell size={19} aria-hidden="true" /><h2>Notifications</h2></div><button type="button" className={styles.closePopover} aria-label="Close notifications" onClick={() => setHeaderPanel(null)}><X size={17} /></button></header>
              <div className={styles.notificationTabs}>
                <button type="button" className={notificationTab === 'all' ? styles.selectedNotificationTab : ''} onClick={() => setNotificationTab('all')}>All notifications ({courseNotifications.length})</button>
                <button type="button" className={notificationTab === 'unread' ? styles.selectedNotificationTab : ''} onClick={() => setNotificationTab('unread')}>Unread ({unreadNotificationCount})</button>
                {unreadNotificationCount > 0 && <button type="button" className={styles.markReadButton} onClick={() => setReadNotifications(new Set(courseNotifications.map((item) => item.id)))}>Mark all read</button>}
              </div>
              <div className={styles.notificationList}>
                {visibleNotifications.length === 0 ? <p className={styles.emptyNotifications}>You’re all caught up.</p> : visibleNotifications.map((item) => <article key={item.id} className={styles.notificationItem}><span className={readNotifications.has(item.id) ? styles.readDot : styles.unreadDot} aria-hidden="true" /><div><h3>{item.title}</h3><p>{item.message}</p><Link href={item.href} onClick={() => { markNotificationRead(item.id); setHeaderPanel(null); }}>{item.action}<ChevronRight size={14} aria-hidden="true" /></Link></div></article>)}
              </div>
            </>}
          </section>}
        </div>
        <div className={styles.headerProgress}><span>{percent}% complete</span><div className={styles.progressTrack}><div style={{ width: `${percent}%` }} /></div></div>
      </header>

      <div className={styles.courseBar}>
        <span>Forward Deployed Engineering <span className={styles.barDivider}>/</span> 14 modules <span className={styles.barDivider}>/</span> {FDE_LESSON_COUNT} lessons</span>
        <span className={styles.courseDuration}><Clock3 size={14} aria-hidden="true" /> {FDE_TOTAL_WEEKS} weeks</span>
      </div>

      <div className={styles.workspace}>
        <aside className={styles.sidebar} aria-label="Course modules">
          <div className={styles.sidebarHeading}><span>COURSE MODULES</span><span>14</span></div>
          {FDE_MODULES.map((module, index) => {
            const active = selectedModule.id === module.id;
            const done = module.lessons.filter((lesson) => completed.has(`${lesson.id}:notes`)).length;
            return <section key={module.id} className={`${styles.moduleCard} ${active ? styles.activeModule : ''}`}>
              <button type="button" className={styles.moduleTitle} aria-current={active ? 'true' : undefined} onClick={() => navigate(module.id, module.lessons[0].id, 'classes')}>
                <span className={styles.moduleEyebrow}>MODULE - {index + 1}<span>{module.weeks} {module.weeks === 1 ? 'week' : 'weeks'}</span></span>
                <strong>{module.title}</strong>
              </button>
              <button type="button" className={`${styles.moduleClasses} ${active && view === 'classes' ? styles.selectedClasses : ''}`} onClick={() => navigate(module.id, module.lessons[0].id, 'classes')}><BookOpen size={14} aria-hidden="true" />Classes <span>{done}/{module.lessons.length}<ChevronRight size={15} aria-hidden="true" /></span></button>
              {active && <div className={styles.moduleLinks}>
                <button type="button" onClick={() => navigate(module.id, selectedLesson.id, 'notes')}><FileText size={14} aria-hidden="true" /> Learning notes</button>
                <button type="button" onClick={() => navigate(module.id, selectedLesson.id, 'assignment')}><ClipboardList size={14} aria-hidden="true" /> Assignments</button>
              </div>}
            </section>;
          })}
        </aside>

        <div className={styles.content}>
          <label className={styles.mobileModules}>Module
            <select value={selectedModule.id} onChange={(event) => { const nextModule = FDE_MODULES.find((entry) => entry.id === event.target.value)!; navigate(nextModule.id, nextModule.lessons[0].id, 'classes'); }}>
              {FDE_MODULES.map((module, index) => <option key={module.id} value={module.id}>{index + 1}. {module.title}</option>)}
            </select>
          </label>
          <section className={styles.courseStats} aria-label="Course performance">
            <div className={styles.statsGrid}>
              <article className={styles.statItem}><Trophy size={18} aria-hidden="true" /><span>FDE module rank</span><strong>{rankDisplay}</strong><small>{activeCohortStats ? `${moduleCorrect}/${activeCohortStats.assigned} solved · ${activeCohortStats.cohortSize} enrolled` : cohortError || 'Ranked within FDE enrollees'}</small></article>
              <Link href="/certificates" className={styles.statItem}><Award size={18} aria-hidden="true" /><span>Certificate</span><strong>{certificateStatus}</strong></Link>
              <article className={styles.statItem}><Target size={18} aria-hidden="true" /><span>Current module PSP</span><strong>{modulePsp == null ? '—' : `${modulePsp}%`}</strong><small>{moduleCorrect}/{moduleQuestions.length} solved</small></article>
              <article className={styles.statItem}><CalendarDays size={18} aria-hidden="true" /><span>Attendance</span><strong>Not tracked</strong></article>
            </div>
            <button type="button" className={styles.performanceShare} onClick={openPerformanceShare}>
              <span className={styles.performanceIcon}><Share2 size={19} aria-hidden="true" /></span>
              <span><strong>Performance</strong><small>Share your FDE learning progress</small></span>
              <ExternalLink size={17} aria-hidden="true" />
            </button>
          </section>
          <div className={styles.moduleHeader}>
            <div><div className={styles.moduleMeta}>MODULE - {moduleIndex + 1}<span>{selectedModule.weeks} {selectedModule.weeks === 1 ? 'week' : 'weeks'}</span></div><h2>{selectedModule.title}</h2><p>{selectedModule.description}</p></div>
            <button type="button" className={styles.outlineButton} onClick={() => void refreshProgress()} disabled={loading || !signedIn}><RefreshCw size={15} className={loading ? styles.spinning : ''} aria-hidden="true" />{loading ? 'Refreshing...' : 'Refresh progress'}</button>
          </div>
          {!signedIn && <p className={styles.loginNotice}>Preview access <span>Progress is not saved to an account.</span><Link href="/sign-in?redirect_url=%2Flearn%2Ffde-bootcamp">Sign in</Link></p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}

          {view === 'classes' ? <>
            <section className={styles.moduleAssessment} aria-labelledby="module-assessment-title">
              <header className={styles.assessmentHeader}>
                <div><h3 id="module-assessment-title">Module assessment</h3><p>Three questions · correct solves are saved to your course progress</p></div>
                <div className={styles.assessmentScore}><span>Module PSP</span><strong>{modulePsp == null ? '—' : `${modulePsp}%`}</strong><small>{moduleCorrect}/{moduleQuestions.length} solved</small></div>
              </header>
              <div className={styles.assessmentQuestions}>
                {moduleQuestions.map((question, index) => {
                  const itemId = assessmentItemId(selectedModule.id, question.id);
                  const savedScore = quizScores[itemId];
                  const solved = savedScore === 100;
                  const result = quizResults[itemId];
                  return <article key={question.id} className={styles.assessmentQuestion}>
                    <div className={styles.questionTitle}><span>QUESTION {index + 1}</span><strong>{question.question}</strong></div>
                    <fieldset className={styles.answerOptions} disabled={solved || saving}>
                      <legend className={styles.visuallyHidden}>Answer to question {index + 1}</legend>
                      {question.options.map((option, optionIndex) => <label key={option} className={result && optionIndex === result.correctAnswerIndex ? styles.correctAnswer : result && quizAnswers[itemId] === optionIndex ? styles.incorrectAnswer : quizAnswers[itemId] === optionIndex ? styles.selectedAnswer : ''}>
                        <input type="radio" name={itemId} value={optionIndex} checked={quizAnswers[itemId] === optionIndex} onChange={() => setQuizAnswers((current) => ({ ...current, [itemId]: optionIndex }))} />
                        <span>{option}</span>
                      </label>)}
                    </fieldset>
                    {solved && <p className={styles.correctFeedback}><strong>Solved</strong>{question.explanation}</p>}
                    {result && !solved && <p className={styles.incorrectFeedback}><strong>Try again</strong><span>Correct answer: {question.options[result.correctAnswerIndex]}</span>{question.explanation}</p>}
                    {!signedIn && <p className={styles.assessmentSignIn}>Sign in to save your answer and track PSP.</p>}
                    <button type="button" className={solved ? styles.answerSaved : styles.submitAnswer} disabled={!signedIn || saving || solved || quizAnswers[itemId] === undefined} onClick={() => void submitAssessmentQuestion(question)}>
                      {solved ? 'Solved' : saving ? 'Checking...' : result ? 'Try again' : 'Submit answer'}
                    </button>
                  </article>;
                })}
              </div>
            </section>
            <div className={styles.moduleSummary}><span><BookOpen size={15} aria-hidden="true" />{moduleReadCount}/{selectedModule.lessons.length} notes completed</span><span><ClipboardList size={15} aria-hidden="true" />{moduleAssignmentCount}/{selectedModule.lessons.length} assignments completed</span><span><CheckCircle2 size={15} aria-hidden="true" />{moduleCorrect}/{moduleQuestions.length} questions solved</span></div>
            <div className={styles.lessonList}>
              {selectedModule.lessons.map((lesson, index) => {
                const read = completed.has(`${lesson.id}:notes`);
                const submitted = completed.has(`${lesson.id}:assignment`);
                const checked = submitted ? lesson.assignment.tasks.length : drafts[lesson.id]?.checked.length ?? 0;
                return <article key={lesson.id} className={styles.lessonRow}>
                  <button type="button" className={styles.lessonTitle} onClick={() => navigate(selectedModule.id, lesson.id, 'notes')}>
                    <span className={styles.lessonEyebrow}>CLASS {index + 1}<span>{lesson.minutes} min</span></span>
                    <h3>{lesson.title}</h3>
                    <span className={styles.lessonOverview}>{lesson.overview}</span>
                  </button>
                  <div className={styles.lessonStats}>
                    <button type="button" onClick={() => navigate(selectedModule.id, lesson.id, 'notes')}><span>Learning notes</span><strong className={read ? styles.success : ''}>{read ? 'Completed' : 'Not started'}</strong></button>
                    <button type="button" onClick={() => navigate(selectedModule.id, lesson.id, 'assignment')}><span>Assignment</span><strong className={submitted ? styles.success : styles.pending}>{checked} / {lesson.assignment.tasks.length}</strong></button>
                    <button type="button" className={styles.lessonArrow} aria-label={`Open ${lesson.title}`} title={`Open ${lesson.title}`} onClick={() => navigate(selectedModule.id, lesson.id, 'notes')}><ChevronRight size={21} /></button>
                  </div>
                </article>;
              })}
            </div>
            <div className={styles.moduleFooter}><span>Module {moduleIndex + 1} of 14</span>{FDE_MODULES[moduleIndex + 1] && <button type="button" className={styles.textButton} onClick={() => { const nextModule = FDE_MODULES[moduleIndex + 1]; navigate(nextModule.id, nextModule.lessons[0].id, 'classes'); }}>Next module<ArrowRight size={16} aria-hidden="true" /></button>}</div>
          </> : <section className={styles.studySection}>
            <div className={styles.studyToolbar}>
              <button type="button" className={styles.textButton} onClick={() => navigate(selectedModule.id, selectedLesson.id, 'classes')}><ArrowLeft size={15} aria-hidden="true" />All classes</button>
              <label>Class<select value={selectedLesson.id} onChange={(event) => navigate(selectedModule.id, event.target.value, view)}>{selectedModule.lessons.map((lesson, index) => <option key={lesson.id} value={lesson.id}>{index + 1}. {lesson.title}</option>)}</select></label>
            </div>
            <div className={styles.studyHeading}><span className={styles.lessonEyebrow}>CLASS {lessonIndex + 1} / {selectedModule.lessons.length}<span><Clock3 size={13} aria-hidden="true" />{selectedLesson.minutes} min</span></span><h3>{selectedLesson.title}</h3><p>{selectedLesson.overview}</p></div>
            {view === 'notes' ? <>
              <div className={styles.notes}>
                {selectedLesson.notes.map((note, index) => <section key={note}><span className={styles.noteNumber}>0{index + 1}</span><div><h4>{['Foundations', 'Engineering practice', 'Validation & trade-offs'][index]}</h4><p>{note}</p></div></section>)}
              </div>
              <div className={styles.takeaway}><BookOpen size={19} aria-hidden="true" /><div><h4>Before moving on</h4><p>Explain the design choices, identify a failure case, and connect the lesson to its assignment.</p></div></div>
              <div className={styles.studyActions}>
                <button type="button" className={styles.primaryButton} disabled={saving || completed.has(`${selectedLesson.id}:notes`)} onClick={() => void markComplete('notes')}><Check size={16} aria-hidden="true" />{completed.has(`${selectedLesson.id}:notes`) ? 'Notes completed' : saving ? 'Saving...' : 'Mark notes complete'}</button>
                <button type="button" className={styles.outlineButton} onClick={() => navigate(selectedModule.id, selectedLesson.id, 'assignment')}><ClipboardList size={16} aria-hidden="true" />Open assignment</button>
              </div>
            </> : <>
              <div className={styles.assignmentHeading}><ClipboardList size={20} aria-hidden="true" /><div><h4>{selectedLesson.assignment.title}</h4><p>Self-reviewed practical assignment</p></div></div>
              <fieldset className={styles.checklist}><legend>Acceptance checklist</legend>{selectedLesson.assignment.tasks.map((task, index) => <label key={task}><input type="checkbox" checked={draft.checked.includes(index) || completed.has(`${selectedLesson.id}:assignment`)} disabled={completed.has(`${selectedLesson.id}:assignment`)} onChange={(event) => updateDraft({ checked: event.target.checked ? [...draft.checked, index] : draft.checked.filter((value) => value !== index) })} /><span>{task}</span></label>)}</fieldset>
              <label className={styles.solutionLabel} htmlFor="fde-solution">Solution & evidence<span>Include implementation notes, test results, and trade-offs. Use synthetic data; omit secrets and personal information.</span></label>
              <textarea id="fde-solution" value={draft.text} maxLength={30000} onChange={(event) => updateDraft({ text: event.target.value })} rows={9} placeholder="Document your solution, repository reference, test evidence, and limitations..." className={styles.solution} />
              <div className={styles.solutionMeta}><span>{draft.text.length} / 30,000 characters</span><span>Drafts stay on this device. Account progress stores completion only.</span></div>
              <div className={styles.studyActions}>
                <button type="button" className={styles.outlineButton} onClick={saveDraft}><Save size={16} aria-hidden="true" />Save draft</button>
                <button type="button" className={styles.primaryButton} disabled={saving || completed.has(`${selectedLesson.id}:assignment`) || draft.checked.length !== 3 || draft.text.trim().length < 80} onClick={() => void markComplete('assignment')}><CheckCircle2 size={16} aria-hidden="true" />{completed.has(`${selectedLesson.id}:assignment`) ? 'Assignment completed' : saving ? 'Saving...' : 'Mark self-reviewed complete'}</button>
              </div>
              <p className={styles.selfReview}>Completion is self-reported, not an automated grade or instructor approval.</p>
            </>}
            {nextLesson && <div className={styles.nextClass}><span>UP NEXT</span><button type="button" className={styles.textButton} onClick={() => navigate(nextLesson.module.id, nextLesson.lesson.id, 'notes')}>{nextLesson.lesson.title}<ArrowRight size={16} aria-hidden="true" /></button></div>}
          </section>}
          <footer className={styles.sourceFooter}>Curriculum adapted from the supplied FDE Bootcamp document. Lesson notes and assignments are original study materials. Capstones are included in modules 13 and 14.</footer>
        </div>
      </div>
      {shareOpen && <div className={styles.shareBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShareOpen(false); }}>
        <section className={styles.shareDialog} role="dialog" aria-modal="true" aria-labelledby="share-heading">
          <header className={styles.shareHeader}><div><h2 id="share-heading">Share your performance</h2><p>Your FDE Bootcamp progress</p></div><button type="button" className={styles.closeShare} onClick={() => setShareOpen(false)} aria-label="Close share dialog"><X size={20} /></button></header>
          <div className={styles.shareBody}>
            <div className={styles.sharePreview}>
              <span className={styles.previewEyebrow}>FDE BOOTCAMP</span>
              <strong>Learning in progress</strong>
              <p>Practical engineering, from foundations to production AI.</p>
              <div className={styles.previewStats}><span><small>COURSE</small><b>{percent}%</b></span><span><small>FDE MODULE RANK</small><b>{rankDisplay}</b></span><span><small>MODULE PSP</small><b>{modulePsp == null ? '—' : `${modulePsp}%`}</b></span></div>
            </div>
            <label className={styles.shareComposer}>Post text<textarea value={shareText} onChange={(event) => setShareText(event.target.value)} rows={8} /></label>
          </div>
          <footer className={styles.shareFooter}><span>LinkedIn opens in a new tab; add the copied text to your post.</span><div><button type="button" className={styles.outlineButton} onClick={() => void copyShareText()}><Copy size={15} aria-hidden="true" />{copied ? 'Copied' : 'Copy text'}</button><button type="button" className={styles.primaryButton} onClick={shareOnLinkedIn}><Linkedin size={16} aria-hidden="true" />Share on LinkedIn</button></div></footer>
        </section>
      </div>}
    </DashboardShell>
  );
}

export default function FdeBootcampPage() {
  return <Suspense fallback={<div className={styles.loading}>Loading FDE Bootcamp...</div>}><FdeCourseWorkspace /></Suspense>;
}