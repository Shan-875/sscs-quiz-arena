import React from 'react';
import { Trophy, Zap, Shield, Sun, Moon, LayoutGrid, ExternalLink } from 'lucide-react';

export default function Header({ portalMode, activeView, onNavigate, darkMode, onToggleTheme, isQuizLocked }) {
  const isAdminPortal = portalMode === 'admin';

  const examNavItems = [
    { id: 'lobby', label: 'Exam Portal', icon: LayoutGrid },
    { id: 'leaderboard', label: 'Live Leaderboard', icon: Trophy },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => !isQuizLocked && onNavigate(isAdminPortal ? 'admin' : 'lobby')}
          disabled={isQuizLocked}
          className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-90 disabled:cursor-not-allowed"
        >
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md ${
              isAdminPortal
                ? 'bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-600 shadow-emerald-500/25'
                : 'bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 shadow-indigo-500/25'
            }`}
          >
            {isAdminPortal ? <Shield className="h-5 w-5" /> : <Zap className="h-5 w-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-lg">
                SSCS Quiz Arena
              </span>
              <span
                className={`hidden rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider sm:inline-block ${
                  isAdminPortal
                    ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
                    : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                }`}
              >
                {isAdminPortal ? 'Admin Portal' : 'Exam Portal'}
              </span>
            </div>
            <p className="hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
              {isAdminPortal
                ? 'Manage Exams, Questions, Timers & Participant Results'
                : 'Accuracy First • Least Time Wins • Live Rankings'}
            </p>
          </div>
        </button>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          {!isQuizLocked && !isAdminPortal && (
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900/90">
              {examNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id || (item.id === 'lobby' && activeView === 'arena');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all sm:px-3.5 sm:text-sm ${
                      active
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="hidden md:inline">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {isAdminPortal && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('lobby')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 sm:text-sm"
              >
                <ExternalLink className="h-3.5 w-3.5 text-indigo-500" />
                <span>Open Exam Portal</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 sm:text-sm"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                <span className="hidden sm:inline">Leaderboard</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark and light mode"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
          </button>
        </nav>
      </div>
    </header>
  );
}
