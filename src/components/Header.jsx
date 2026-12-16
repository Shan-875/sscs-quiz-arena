import React from 'react';
import { Sun, Moon, ExternalLink } from 'lucide-react';

export default function Header({ portalMode, activeView, onNavigate, darkMode, onToggleTheme, isQuizLocked }) {
  const isAdminPortal = portalMode === 'admin';

  const examNavItems = [
    { id: 'lobby', label: 'Examinations' },
    { id: 'leaderboard', label: 'Results & Standings' },
  ];

  return (
    <header className="sticky top-0 z-40 border-t-[3px] border-t-[#1e3a5f] border-b border-slate-200 bg-white dark:border-b-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => !isQuizLocked && onNavigate(isAdminPortal ? 'admin' : 'lobby')}
          disabled={isQuizLocked}
          className="flex items-center gap-3 text-left transition-opacity hover:opacity-85 disabled:cursor-not-allowed"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#1e3a5f]/20 bg-[#1e3a5f] text-xs font-bold tracking-wider text-white">
            SSCS
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                SSCS Examination Portal
              </span>
              <span className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:inline-block">
                {isAdminPortal ? 'Administration' : 'Candidate Portal'}
              </span>
            </div>
            <p className="hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
              {isAdminPortal
                ? 'Examination Configuration, Question Bank & Candidate Records'
                : 'Departmental Online Assessment & Timed Evaluation System'}
            </p>
          </div>
        </button>

        <nav className="flex items-center gap-2 sm:gap-3">
          {!isQuizLocked && !isAdminPortal && (
            <div className="flex items-center gap-1">
              {examNavItems.map((item) => {
                const active = activeView === item.id || (item.id === 'lobby' && activeView === 'arena');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#1e3a5f]/10 text-[#1e3a5f] dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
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
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:text-sm"
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                <span>Exam Portal</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:text-sm"
              >
                Standings
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </nav>
      </div>
    </header>
  );
}
