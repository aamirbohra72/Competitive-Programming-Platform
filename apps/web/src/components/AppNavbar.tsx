'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { SignedIn, SignedOut, SignInButton, SignUpButton, UserButton } from '@clerk/nextjs';
import { Bell, ChevronRight, Flame, Trophy, X } from 'lucide-react';
import { getUser, getToken, isAdmin } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import type { LeaderboardOverviewResponse } from '@/lib/leaderboard-overview';
import { SidebarTrigger } from '@/components/SidebarTrigger';
import { SupportCompanion } from '@/components/support/SupportCompanion';
import type { LearningSummary } from '@/types/learning-progress';
import { userScopedStorageKey } from '@/lib/userScopedStorage';

type HeaderPanel = 'streak' | 'stats' | 'notifications' | null;

export type AppNavbarProps = {
  className?: string;
  activeHref?: string;
  activePage?: string;
};

const PRIMARY_LINKS = [
  { href: '/practice', label: 'Practice' },
  { href: '/learn', label: 'Courses' },
  { href: '/contests', label: 'Contests' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/projects', label: 'Projects' },
  { href: '/blog', label: 'Blog' },
  { href: '/billing', label: 'Billing' },
  { href: '/affiliate', label: 'Affiliate' },
  { href: '/referral', label: 'Referral' },
] as const;

function linkIsActive(pathname: string, href: string, override?: string) {
  if (override) {
    return override === href || (href !== '/' && override.startsWith(href));
  }
  if (pathname === href) return true;
  if (
    href === '/leaderboard' ||
    href === '/blog' ||
    href === '/projects' ||
    href === '/billing' ||
    href === '/affiliate' ||
    href === '/referral'
  ) {
    return pathname === href;
  }
  return pathname.startsWith(`${href}/`);
}

export function AppNavbar({ className, activeHref, activePage }: AppNavbarProps) {
  const pathname = usePathname() ?? '';
  const resolvedActive = activeHref ?? activePage;
  const [username, setUsername] = useState<string | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [streak, setStreak] = useState(0);
  const [learningSummary, setLearningSummary] = useState<LearningSummary | null>(null);
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardOverviewResponse | null>(null);
  const [learningLoading, setLearningLoading] = useState(false);
  const [headerPanel, setHeaderPanel] = useState<HeaderPanel>(null);
  const [readNotifications, setReadNotifications] = useState<Set<string>>(new Set());

  const refreshLocalProfile = useCallback(() => {
    const u = getUser();
    setUsername(u?.username ?? null);
    setIsAdminUser(isAdmin());
    const raw = typeof window !== 'undefined' ? localStorage.getItem(userScopedStorageKey('streak')) : null;
    setStreak(parseInt(raw ?? '0', 10) || 0);
  }, []);

  const refreshLearningData = useCallback(async () => {
    if (!getToken()) {
      setLearningSummary(null);
      setLeaderboardData(null);
      return;
    }
    setLearningLoading(true);
    try {
      const [summary, overview] = await Promise.all([
        api.get<LearningSummary>('/progress/me'),
        api.get<LeaderboardOverviewResponse>(`/leaderboard/overview?year=${new Date().getFullYear()}`),
      ]);
      setLearningSummary(summary);
      setLeaderboardData(overview);
      const currentStreak = summary.streak.currentStreak || 0;
      localStorage.setItem(userScopedStorageKey('streak'), String(currentStreak));
      setStreak(currentStreak);
    } catch {
      setLearningSummary(null);
      setLeaderboardData(null);
    } finally {
      setLearningLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshLocalProfile();
    void refreshLearningData();
    const onAuth = () => {
      refreshLocalProfile();
      void refreshLearningData();
    };
    window.addEventListener('auth-changed', onAuth);
    window.addEventListener('learning-progress:updated', onAuth);
    return () => {
      window.removeEventListener('auth-changed', onAuth);
      window.removeEventListener('learning-progress:updated', onAuth);
    };
  }, [refreshLearningData, refreshLocalProfile]);

  useEffect(() => {
    if (!headerPanel) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHeaderPanel(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [headerPanel]);

  const todayKey = new Date().toDateString();
  const completedToday = learningSummary?.courses
    .flatMap((course) => course.items ?? [])
    .filter((item) => item.completed && item.completedAt && new Date(item.completedAt).toDateString() === todayKey).length ?? 0;
  const currentStreak = learningSummary?.streak.currentStreak ?? streak;
  const longestStreak = learningSummary?.streak.longestStreak ?? currentStreak;
  const practice = leaderboardData?.me?.practiceByDifficulty.total;
  const problemSolvingPercentage = practice && practice.total > 0
    ? Math.round((practice.solved / practice.total) * 100)
    : null;
  const notifications = learningSummary
    ? [
        ...(completedToday === 0 ? [{
          id: 'daily-goal',
          title: currentStreak > 0 ? 'Keep your streak going' : 'Start today’s learning streak',
          message: 'Complete a learning item today to keep your progress moving.',
          href: learningSummary.continueLearning?.lastItemHref ?? '/learn',
          action: learningSummary.continueLearning ? 'Continue learning' : 'Browse courses',
        }] : []),
        ...(learningSummary.continueLearning ? [{
          id: 'continue-learning',
          title: `Continue ${learningSummary.continueLearning.title ?? 'learning'}`,
          message: `${learningSummary.continueLearning.percent}% complete`,
          href: learningSummary.continueLearning.lastItemHref ?? '/learn',
          action: 'Resume course',
        }] : []),
      ]
    : [];
  const unreadCount = notifications.filter((notification) => !readNotifications.has(notification.id)).length;

  const togglePanel = (panel: Exclude<HeaderPanel, null>) => {
    setHeaderPanel((current) => current === panel ? null : panel);
  };

  return (
    <nav
      role="navigation"
      aria-label="Main"
      className={cn('border-b border-nav-border bg-nav-bg text-[var(--text-theme)]', className)}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <div className="relative z-10 flex shrink-0 items-center gap-2 bg-nav-bg sm:gap-3">
          <SidebarTrigger />
          <Link
            href="/"
            className="font-nav-brand truncate text-xl font-bold tracking-tight text-[var(--text-theme)] transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white"
          >
            Codeforces
          </Link>
        </div>

        <div className="hidden min-w-0 flex-1 items-center overflow-x-auto md:flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-x-0.5 lg:gap-x-1">
            {PRIMARY_LINKS.map(({ href, label }) => {
              const active = linkIsActive(pathname, href, resolvedActive);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-green-50 hover:text-[var(--text-theme)] lg:px-2.5',
                    active && 'bg-green-50 !text-[var(--accent-theme)]',
                  )}
                  aria-current={active ? 'page' : undefined}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 ml-auto flex shrink-0 items-center gap-x-2 bg-nav-bg sm:gap-x-3">
          <SupportCompanion />
          <SignedIn>
            {isAdminUser && (
              <Link
                href="/admin/dashboard"
                className={cn(
                  'rounded-md px-2.5 py-1.5 text-sm font-medium text-[var(--text-muted)] hover:bg-green-50 hover:text-[var(--text-theme)]',
                  pathname.startsWith('/admin') && 'bg-green-50 !text-[var(--accent-theme)]',
                )}
              >
                Admin
              </Link>
            )}
            <Link
              href="/submissions"
              className={cn(
                  'hidden rounded-md px-2.5 py-1.5 text-sm font-medium text-[var(--text-muted)] hover:bg-green-50 hover:text-[var(--text-theme)] sm:inline-block',
                  pathname.startsWith('/submissions') && 'bg-green-50 !text-[var(--accent-theme)]',
              )}
            >
              Submissions
            </Link>
            <div className="relative flex shrink-0 items-center gap-1">
              <button
                type="button"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm text-[var(--text-theme)] hover:bg-green-50"
                title="Daily goal and streak"
                aria-label={`Daily goal and streak: ${currentStreak} days`}
                aria-expanded={headerPanel === 'streak'}
                onClick={() => togglePanel('streak')}
              >
                <Flame size={18} className="text-amber-500" aria-hidden="true" />
                <span className="text-xs font-semibold">{currentStreak}</span>
              </button>
              <button
                type="button"
                className="grid h-9 w-9 place-items-center rounded-md text-[var(--text-muted)] hover:bg-green-50 hover:text-[var(--accent-theme)]"
                title="Learning stats"
                aria-label="Learning stats"
                aria-expanded={headerPanel === 'stats'}
                onClick={() => togglePanel('stats')}
              ><Trophy size={18} aria-hidden="true" /></button>
              <button
                type="button"
                className="relative grid h-9 w-9 place-items-center rounded-md text-[var(--text-muted)] hover:bg-green-50 hover:text-[var(--accent-theme)]"
                title="Notifications"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                aria-expanded={headerPanel === 'notifications'}
                onClick={() => togglePanel('notifications')}
              >
                <Bell size={18} aria-hidden="true" />
                {unreadCount > 0 && <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">{unreadCount}</span>}
              </button>
              {headerPanel && <section className="absolute right-0 top-full z-[70] mt-2 max-h-[min(75vh,34rem)] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md border border-[var(--border-theme)] bg-[var(--surface-raised)] text-[var(--text-theme)] shadow-xl" aria-label={headerPanel === 'streak' ? 'Daily goal and streak' : headerPanel === 'stats' ? 'Learning stats' : 'Notifications'}>
                <header className="flex items-center justify-between border-b border-[var(--border-theme)] px-4 py-3">
                  <h2 className="font-semibold">{headerPanel === 'streak' ? 'Daily Goals' : headerPanel === 'stats' ? 'Learning Stats' : 'Notifications'}</h2>
                  <button type="button" className="grid h-8 w-8 place-items-center rounded text-[var(--text-muted)] hover:bg-green-50" aria-label="Close panel" onClick={() => setHeaderPanel(null)}><X size={17} /></button>
                </header>
                {learningLoading ? <p className="px-4 py-6 text-sm text-[var(--text-muted)]">Loading your learning data…</p> : headerPanel === 'streak' ? (
                  <div className="space-y-3 p-4">
                    <div className="rounded-md bg-green-50 p-4">
                      <p className="text-sm text-[var(--text-muted)]">Current streak</p>
                      <p className="mt-1 flex items-center gap-2 text-2xl font-bold"><Flame size={22} className="text-amber-500" />{currentStreak} days</p>
                      <p className="mt-2 text-xs text-[var(--text-muted)]">Best streak: {longestStreak} days</p>
                    </div>
                    <div className="flex items-center justify-between rounded-md border border-[var(--border-theme)] px-4 py-3 text-sm">
                      <span>Today’s learning goal</span><strong className="text-[var(--accent-theme)]">{completedToday > 0 ? 'Complete' : 'In progress'}</strong>
                    </div>
                    <Link href="/learn" className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-theme)]" onClick={() => setHeaderPanel(null)}>Continue learning<ChevronRight size={16} /></Link>
                  </div>
                ) : headerPanel === 'stats' ? (
                  <div className="p-4">
                    {learningSummary || leaderboardData ? <>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-md bg-green-50 p-3"><span className="text-xs text-[var(--text-muted)]">Platform rank</span><strong className="mt-1 block">{leaderboardData?.me?.rank ? `#${leaderboardData.me.rank}` : leaderboardData?.me ? leaderboardData.me.uniqueSolved === 0 ? 'Solve a problem first' : 'Not ranked' : '—'}</strong></div>
                        <div className="rounded-md bg-green-50 p-3"><span className="text-xs text-[var(--text-muted)]">Problem solving</span><strong className="mt-1 block">{problemSolvingPercentage == null ? '—' : `${problemSolvingPercentage}%`}</strong></div>
                        <div className="rounded-md border border-[var(--border-theme)] p-3"><span className="text-xs text-[var(--text-muted)]">Current streak</span><strong className="mt-1 block">{currentStreak} days</strong></div>
                        <div className="rounded-md border border-[var(--border-theme)] p-3"><span className="text-xs text-[var(--text-muted)]">Best streak</span><strong className="mt-1 block">{longestStreak} days</strong></div>
                      </div>
                      <p className="mt-3 text-xs text-[var(--text-muted)]">Problems solved: {leaderboardData?.me?.uniqueSolved ?? 0}</p>
                    </> : <p className="text-sm text-[var(--text-muted)]">Sign in to see your learning stats.</p>}
                    <Link href="/leaderboard" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-theme)]" onClick={() => setHeaderPanel(null)}>View full stats<ChevronRight size={16} /></Link>
                  </div>
                ) : (
                  <div>
                    {notifications.length === 0 ? <p className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">You’re all caught up.</p> : notifications.map((notification) => <article key={notification.id} className="flex gap-3 border-b border-[var(--border-theme)] px-4 py-3 last:border-0">
                      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', readNotifications.has(notification.id) ? 'bg-gray-300' : 'bg-green-600')} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold">{notification.title}</h3>
                        <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">{notification.message}</p>
                        <Link href={notification.href} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-theme)]" onClick={() => { setReadNotifications((current) => new Set(current).add(notification.id)); setHeaderPanel(null); }}>{notification.action}<ChevronRight size={14} /></Link>
                      </div>
                    </article>)}
                  </div>
                )}
              </section>}
            </div>
            <UserButton
              afterSignOutUrl="/"
              appearance={{
                elements: {
                  avatarBox: 'h-8 w-8',
                },
              }}
            >
              <UserButton.MenuItems>
                {username ? (
                  <UserButton.Link label="My profile" href={`/${username}`} labelIcon={<span>👤</span>} />
                ) : null}
                <UserButton.Link label="Submissions" href="/submissions" labelIcon={<span>📝</span>} />
                <UserButton.Link label="Billing" href="/billing" labelIcon={<span>💳</span>} />
              </UserButton.MenuItems>
            </UserButton>
          </SignedIn>

          <SignedOut>
            <SignInButton mode="modal">
              <button
                type="button"
                className="rounded-md bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-600"
              >
                Login
              </button>
            </SignInButton>
            <SignUpButton mode="modal">
              <button
                type="button"
                className="rounded-md border border-[var(--border-theme)] px-3 py-1.5 text-sm font-medium text-[var(--text-theme)] hover:bg-green-50"
              >
                Sign up
              </button>
            </SignUpButton>
          </SignedOut>
        </div>
      </div>
    </nav>
  );
}
