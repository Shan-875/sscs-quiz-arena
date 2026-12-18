import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Maximize2,
  Minimize2,
  Radio,
  Search,
  Sparkles,
  Trophy,
  Users,
  ArrowRight,
} from 'lucide-react';
import { apiRequest, apiUrl } from '../utils/api';
import {
  formatDateTimeWithSeconds,
  formatDurationPrecise,
  formatMinutesAndSeconds,
  formatMinutesDecimal,
} from '../utils/format';

export default function LeaderboardView({ quizzes, selectedQuizId, onSelectQuiz, onJoinQuiz }) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [stageMode, setStageMode] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());

  const activeQuizId = selectedQuizId || quizzes[0]?.id || null;

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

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
          if (data?.serverNowMs) setClockOffsetMs(data.serverNowMs - Date.now());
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
        if (parsed?.serverNowMs) setClockOffsetMs(parsed.serverNowMs - Date.now());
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
          ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-950 p-6 text-white sm:p-10'
          : 'mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6'
      }
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className={`text-2xl font-extrabold sm:text-3xl ${stageMode ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
              Live Competition Leaderboard
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                sseConnected
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'bg-slate-500/15 text-slate-400'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${sseConnected ? 'animate-pulse' : ''}`} />
              {sseConnected ? 'LIVE STREAM' : 'SYNCING'}
            </span>
          </div>
          <p className={`mt-1 text-sm ${stageMode ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
            Ranked by highest correct answers first, then fastest server-recorded completion time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {currentQuiz && !stageMode && currentQuiz.windowStatus === 'live' && (
            <button
              type="button"
              onClick={() => onJoinQuiz(currentQuiz.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-indigo-500"
            >
              <span>Join This Quiz</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setStageMode((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
              stageMode
                ? 'border-slate-700 bg-slate-800 text-white hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            {stageMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span>{stageMode ? 'Exit Stage View' : 'Stage / Projector Mode'}</span>
          </button>
        </div>
      </div>

      {/* Quiz Selector Pills */}
      {!stageMode && quizzes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quizzes.map((q) => {
            const active = q.id === activeQuizId;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onSelectQuiz(q.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                  active
                    ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <span className="font-mono-tabular opacity-80">{q.code}</span>
                <span>{q.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="h-80 animate-pulse rounded-3xl border border-slate-200 bg-white/70 dark:border-slate-800 dark:bg-slate-900/70" />
      ) : !board || !currentQuiz ? (
        <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-800">
          <Trophy className="mx-auto mb-3 h-10 w-10 text-slate-400" />
          <p className="font-semibold text-slate-500">Select a quiz competition to view its leaderboard.</p>
        </div>
      ) : (
        <>
          {/* Live Stats Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className={`rounded-2xl border p-4 ${stageMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>Finished</span>
              </div>
              <div className="font-mono-tabular mt-1 text-2xl font-extrabold">{board.finishedCount}</div>
            </div>
            <div className={`rounded-2xl border p-4 ${stageMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Users className="h-3.5 w-3.5 text-indigo-500" />
                <span>Currently Racing</span>
              </div>
              <div className="font-mono-tabular mt-1 text-2xl font-extrabold text-indigo-500">
                {board.activeCount}
              </div>
            </div>
            <div className={`rounded-2xl border p-4 ${stageMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>Avg Accuracy</span>
              </div>
              <div className="font-mono-tabular mt-1 text-2xl font-extrabold">{board.avgAccuracy}%</div>
            </div>
            <div className={`rounded-2xl border p-4 ${stageMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5 text-cyan-500" />
                <span>Avg Time</span>
              </div>
              <div className="font-mono-tabular mt-1 text-xl font-extrabold sm:text-2xl">
                {board.finishedCount ? formatMinutesAndSeconds(board.avgTimeMs) : '—'}
              </div>
            </div>
          </div>

          {/* Real-Time Active Participants Ticker */}
          {board.activeParticipants && board.activeParticipants.length > 0 && (
            <div
              className={`rounded-3xl border p-5 shadow-sm ${
                stageMode ? 'border-indigo-500/30 bg-slate-900' : 'border-indigo-500/25 bg-indigo-500/5 dark:bg-slate-900'
              }`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-indigo-600 dark:text-indigo-400">
                  <Radio className="h-4 w-4 animate-pulse" />
                  <span>Live Participants Taking Exam Now ({board.activeParticipants.length})</span>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Server-synced live elapsed time</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {board.activeParticipants.map((ap) => {
                  const elapsed = Math.max(0, nowTick + clockOffsetMs - (ap.startedAtMs || nowTick));
                  return (
                    <div
                      key={ap.id}
                      className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
                        stageMode ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold">{ap.name}</div>
                        <div className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                          {ap.answeredCount} / {ap.totalQuestions} answered
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-tabular text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                          {formatMinutesAndSeconds(elapsed)}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-400">
                          {formatMinutesDecimal(elapsed)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Olympic Top 3 Podium */}
          {topThree.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              {topThree.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const cardStyle = isFirst
                  ? 'border-amber-400/60 bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-transparent ring-1 ring-amber-400/30 md:order-2 md:-translate-y-2'
                  : isSecond
                    ? 'border-slate-300 dark:border-slate-700 bg-gradient-to-br from-slate-400/10 to-transparent md:order-1'
                    : 'border-orange-700/30 bg-gradient-to-br from-orange-700/10 to-transparent md:order-3';

                return (
                  <div
                    key={entry.id}
                    className={`relative overflow-hidden rounded-3xl border p-6 shadow-sm transition-all ${
                      stageMode ? 'bg-slate-900/90' : 'bg-white dark:bg-slate-900/90'
                    } ${cardStyle}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-2xl font-extrabold ${
                            isFirst
                              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30'
                              : isSecond
                                ? 'bg-slate-300 text-slate-900 dark:bg-slate-700 dark:text-white'
                                : 'bg-amber-700/80 text-white'
                          }`}
                        >
                          {isFirst ? <Crown className="h-6 w-6" /> : `#${entry.rank}`}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-extrabold">{entry.name}</h3>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {entry.identifier || 'Independent Competitor'}
                          </p>
                        </div>
                      </div>

                      {isFirst && (
                        <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950">
                          Winner
                        </span>
                      )}
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-slate-950/5 p-3 dark:bg-slate-950/60">
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Correct</div>
                        <div className="font-mono-tabular text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                          {entry.correctCount}/{entry.totalQuestions}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Score</div>
                        <div className="font-mono-tabular text-base font-extrabold text-indigo-600 dark:text-indigo-400">
                          {entry.totalScore}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Time</div>
                        <div className="font-mono-tabular text-sm font-extrabold">
                          {formatMinutesAndSeconds(entry.timeTakenMs)}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-400">
                          {formatMinutesDecimal(entry.timeTakenMs)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                      Finished: <span className="font-semibold">{formatDateTimeWithSeconds(entry.submittedAtMs)}</span>
                    </div>

                    {entry.tieBreakNote && (
                      <div className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        <Award className="h-3.5 w-3.5" />
                        <span>{entry.tieBreakNote}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Rankings Table */}
          <div
            className={`overflow-hidden rounded-3xl border shadow-sm ${
              stageMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold sm:text-lg">Official Standings ({filteredRows.length})</h2>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search participant..."
                  className={`w-full rounded-xl border py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none ${
                    stageMode
                      ? 'border-slate-700 bg-slate-950 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white'
                  }`}
                />
              </div>
            </div>

            {filteredRows.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
                No completed submissions yet. Competitors will appear here in real time as they finish!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5">Rank</th>
                      <th className="px-5 py-3.5">Participant</th>
                      <th className="px-5 py-3.5">Correct Answers</th>
                      <th className="px-5 py-3.5">Total Score</th>
                      <th className="px-5 py-3.5">Completion Time</th>
                      <th className="px-5 py-3.5">Date &amp; Time</th>
                      <th className="px-5 py-3.5">Tie-Break / Streak</th>
                      <th className="px-5 py-3.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          row.isWinner
                            ? 'bg-amber-500/5 hover:bg-amber-500/10'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="font-mono-tabular px-5 py-4 font-extrabold">
                          <div className="flex items-center gap-2">
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs ${
                                row.rank === 1
                                  ? 'bg-amber-500 text-slate-950'
                                  : row.rank === 2
                                    ? 'bg-slate-300 text-slate-900 dark:bg-slate-700 dark:text-white'
                                    : row.rank === 3
                                      ? 'bg-amber-700 text-white'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {row.rank}
                            </span>
                            {row.isWinner && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-600 dark:text-amber-400">
                                <Crown className="h-3 w-3" />
                                Winner
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-bold">{row.name}</div>
                          {row.identifier && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
                          )}
                        </td>
                        <td className="font-mono-tabular px-5 py-4">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {row.correctCount}
                          </span>
                          <span className="text-slate-400"> / {row.totalQuestions}</span>
                          <span className="ml-2 text-xs text-slate-400">({row.accuracyPct}%)</span>
                        </td>
                        <td className="font-mono-tabular px-5 py-4 font-bold text-indigo-600 dark:text-indigo-400">
                          {row.totalScore}
                        </td>
                        <td className="font-mono-tabular px-5 py-4">
                          <div className="font-bold">{formatMinutesAndSeconds(row.timeTakenMs)}</div>
                          <div className="text-[11px] text-slate-400">
                            {formatMinutesDecimal(row.timeTakenMs)} &bull; {formatDurationPrecise(row.timeTakenMs)}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                          <div>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">Start:</span>{' '}
                            {formatDateTimeWithSeconds(row.startedAtMs)}
                          </div>
                          <div>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">Finish:</span>{' '}
                            {formatDateTimeWithSeconds(row.submittedAtMs)}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-1.5 text-xs">
                            <Flame className="h-3.5 w-3.5 text-amber-500" />
                            <span className="font-mono-tabular font-semibold">{row.bestStreak} streak</span>
                          </div>
                          {row.tieBreakNote && (
                            <div className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              {row.tieBreakNote}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              row.status === 'timed_out'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {row.status === 'timed_out' ? 'Auto-Timed Out' : 'Submitted'}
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
