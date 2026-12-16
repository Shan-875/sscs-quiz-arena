import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Maximize2, Minimize2, Search } from 'lucide-react';
import { apiRequest, apiUrl } from '../utils/api';
import { formatDurationPrecise } from '../utils/format';

export default function LeaderboardView({ quizzes, selectedQuizId, onSelectQuiz, onJoinQuiz }) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [stageMode, setStageMode] = useState(false);

  const activeQuizId = selectedQuizId || quizzes[0]?.id || null;

  useEffect(() => {
    if (!activeQuizId) {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    apiRequest(`/api/quizzes/${encodeURIComponent(activeQuizId)}/leaderboard`)
      .then((data) => {
        if (active) {
          setBoard(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const es = new EventSource(apiUrl(`/api/quizzes/${encodeURIComponent(activeQuizId)}/leaderboard/stream`));
    es.onopen = () => {
      if (active) setSseConnected(true);
    };
    es.addEventListener('leaderboard', (evt) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(evt.data);
        setBoard((prev) => ({ ...(prev || {}), ...parsed }));
      } catch {
        // ignore malformed frame
      }
    });
    es.onerror = () => {
      if (active) setSseConnected(false);
    };

    return () => {
      active = false;
      es.close();
    };
  }, [activeQuizId]);

  const filteredRows = useMemo(() => {
    const rows = board?.leaderboard || [];
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || (r.identifier || '').toLowerCase().includes(q)
    );
  }, [board?.leaderboard, search]);

  const topThree = (board?.leaderboard || []).slice(0, 3);
  const currentQuiz = board?.quiz || quizzes.find((q) => q.id === activeQuizId);

  return (
    <div
      className={
        stageMode
          ? 'fixed inset-0 z-50 overflow-y-auto bg-white p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100 sm:p-10'
          : 'mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6'
      }
    >
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Examination Standings &amp; Results
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <span className={`h-1.5 w-1.5 rounded-full ${sseConnected ? 'bg-emerald-600' : 'bg-slate-400'}`} />
              {sseConnected ? 'Auto-updating' : 'Syncing'}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ranked by highest correct answers first, then lowest server-recorded completion time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentQuiz && !stageMode && currentQuiz.windowStatus === 'live' && (
            <button
              type="button"
              onClick={() => onJoinQuiz(currentQuiz.id)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1e3a5f] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162d4a]"
            >
              <span>Enter Exam</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setStageMode((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {stageMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span>{stageMode ? 'Exit Fullscreen' : 'Fullscreen View'}</span>
          </button>
        </div>
      </div>

      {/* Exam Filter Tabs (when multiple exams exist) */}
      {!stageMode && quizzes.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {quizzes.map((q) => {
            const active = q.id === activeQuizId;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onSelectQuiz(q.id)}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <span className="font-mono-tabular">{q.code}</span>
                <span>{q.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading standings...
        </div>
      ) : !board || !currentQuiz ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Select an examination to view standings.
        </div>
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Submitted</div>
              <div className="font-mono-tabular mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {board.finishedCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">In Progress</div>
              <div className="font-mono-tabular mt-1 text-2xl font-semibold text-[#1e3a5f] dark:text-blue-400">
                {board.activeCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Accuracy</div>
              <div className="font-mono-tabular mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {board.avgAccuracy}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Time</div>
              <div className="font-mono-tabular mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {board.finishedCount ? formatDurationPrecise(board.avgTimeMs) : '—'}
              </div>
            </div>
          </div>

          {/* Top 3 Summary Cards */}
          {topThree.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              {topThree.map((entry) => {
                const borderAccent =
                  entry.rank === 1
                    ? 'border-l-4 border-l-amber-500'
                    : entry.rank === 2
                      ? 'border-l-4 border-l-slate-400'
                      : 'border-l-4 border-l-amber-700';

                return (
                  <div
                    key={entry.id}
                    className={`rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${borderAccent}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Rank #{entry.rank}
                        </span>
                        <h3 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {entry.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {entry.identifier || 'Candidate'}
                        </p>
                      </div>
                      {entry.isWinner && (
                        <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          1st Place
                        </span>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Correct</div>
                        <div className="font-mono-tabular mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {entry.correctCount}/{entry.totalQuestions}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Score</div>
                        <div className="font-mono-tabular mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {entry.totalScore}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Time</div>
                        <div className="font-mono-tabular mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatDurationPrecise(entry.timeTakenMs)}
                        </div>
                      </div>
                    </div>

                    {entry.tieBreakNote && (
                      <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">{entry.tieBreakNote}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Standings Table */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Complete Standings ({filteredRows.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search candidate..."
                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {filteredRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No completed submissions yet. Standings update automatically as candidates submit.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-5 py-3">Correct Answers</th>
                      <th className="px-5 py-3">Score</th>
                      <th className="px-5 py-3">Completion Time</th>
                      <th className="px-5 py-3">Streak / Tie-Break</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        className={
                          row.isWinner
                            ? 'bg-amber-50/40 dark:bg-amber-950/15'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="font-mono-tabular px-5 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                          <div className="flex items-center gap-2">
                            <span>#{row.rank}</span>
                            {row.isWinner && (
                              <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                                Winner
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{row.name}</div>
                          {row.identifier && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
                          )}
                        </td>
                        <td className="font-mono-tabular px-5 py-3.5 text-slate-900 dark:text-slate-100">
                          <span className="font-semibold">{row.correctCount}</span>
                          <span className="text-slate-400"> / {row.totalQuestions}</span>
                          <span className="ml-2 text-xs text-slate-500">({row.accuracyPct}%)</span>
                        </td>
                        <td className="font-mono-tabular px-5 py-3.5 font-semibold text-[#1e3a5f] dark:text-blue-400">
                          {row.totalScore}
                        </td>
                        <td className="font-mono-tabular px-5 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatDurationPrecise(row.timeTakenMs)}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                          <div className="font-mono-tabular font-medium">{row.bestStreak} streak</div>
                          {row.tieBreakNote && <div className="mt-0.5 text-[11px]">{row.tieBreakNote}</div>}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${
                              row.status === 'timed_out'
                                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            }`}
                          >
                            {row.status === 'timed_out' ? 'Time Expired' : 'Submitted'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
