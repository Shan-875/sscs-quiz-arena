import React, { useEffect, useState } from 'react';
import {
  Timer,
  Trophy,
  Users,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Award,
  Layers,
  ShieldAlert,
  Clock,
  Radio,
  Crown,
} from 'lucide-react';
import { apiRequest, apiUrl } from '../utils/api';
import {
  formatDateTimeWithSeconds,
  formatDurationPrecise,
  formatMinutesAndSeconds,
  formatMinutesDecimal,
  formatSecondsHuman,
} from '../utils/format';

export default function LobbyView({ quizzes, loading, clockOffsetMs = 0, onJoinQuiz, onOpenLeaderboard }) {
  const firstLiveQuiz = quizzes.find((q) => q.windowStatus === 'live' && q.questionCount > 0) || quizzes[0];
  const [nowTick, setNowTick] = useState(Date.now());
  const [liveBoard, setLiveBoard] = useState(null);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!firstLiveQuiz?.id) return;
    let active = true;

    apiRequest(`/api/quizzes/${encodeURIComponent(firstLiveQuiz.id)}/leaderboard`)
      .then((data) => {
        if (active) setLiveBoard(data);
      })
      .catch(() => {});

    const es = new EventSource(apiUrl(`/api/quizzes/${encodeURIComponent(firstLiveQuiz.id)}/leaderboard/stream`));
    es.addEventListener('leaderboard', (evt) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(evt.data);
        setLiveBoard((prev) => ({ ...(prev || {}), ...parsed }));
      } catch {
        // ignore malformed frame
      }
    });

    return () => {
      active = false;
      es.close();
    };
  }, [firstLiveQuiz?.id]);

  const serverDate = new Date(nowTick + clockOffsetMs);
  const liveClockStr = serverDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const liveDateStr = serverDate.toLocaleDateString([], {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-indigo-600 via-violet-700 to-slate-900 p-6 text-white shadow-xl dark:border-slate-800 sm:p-10">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />

        <div className="relative z-10 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Official Exam Portal</span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-100 backdrop-blur-sm">
                <Clock className="h-3.5 w-3.5 text-emerald-300" />
                <span className="font-mono-tabular font-bold">{liveClockStr}</span>
                <span className="opacity-80">&bull; {liveDateStr}</span>
              </div>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
              Highest Accuracy.
              <br />
              <span className="bg-gradient-to-r from-amber-300 via-emerald-300 to-cyan-300 bg-clip-text text-transparent">
                Least Time Wins.
              </span>
            </h1>
            <p className="max-w-2xl text-sm text-indigo-100/90 sm:text-base">
              Register with your name and phone number, start the 45-question exam, and let our real-time server
              stopwatch record your exact completion minutes and seconds.
            </p>

            {firstLiveQuiz && (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onJoinQuiz(firstLiveQuiz.id)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-lg transition hover:bg-indigo-50"
                >
                  <span>Enter Exam &amp; Register</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLeaderboard(firstLiveQuiz.id)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                >
                  <Trophy className="h-4 w-4 text-amber-300" />
                  <span>Live Leaderboard</span>
                </button>
              </div>
            )}
          </div>

          {/* Winner Selection Rule Card */}
          <div className="rounded-2xl border border-white/15 bg-slate-950/35 p-5 backdrop-blur-md lg:col-span-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-300">
              <Award className="h-4 w-4" />
              <span>How Winners Are Decided</span>
            </div>
            <ol className="space-y-2.5 text-xs text-slate-200 sm:text-sm">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-bold text-emerald-300">
                  1
                </span>
                <span>
                  <strong className="text-white">Highest Correct Answers:</strong> Accuracy leads the standings across all 45 questions.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 text-[11px] font-bold text-cyan-300">
                  2
                </span>
                <span>
                  <strong className="text-white">Least Completion Time:</strong> Server stopwatch measures exact minutes &amp; seconds.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-300">
                  3
                </span>
                <span>
                  <strong className="text-white">Tie-Breaker Rule:</strong> Longest consecutive correct streak, then earliest submission.
                </span>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Active Competition Card */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">Active Exam</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            One unified 45-question examination — click Enter Exam to register and start the clock.
          </p>
        </div>

        {loading ? (
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white/60 p-6 dark:border-slate-800 dark:bg-slate-900/60" />
        ) : quizzes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-slate-400" />
            <h3 className="text-lg font-bold">No Active Exams Right Now</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Please wait for your organizer to publish an exam from the Admin Portal.
            </p>
          </div>
        ) : (
          <div className={`grid gap-5 ${quizzes.length > 1 ? 'md:grid-cols-2' : ''}`}>
            {quizzes.map((quiz) => {
              const isLive = quiz.windowStatus === 'live';
              const isUpcoming = quiz.windowStatus === 'upcoming';
              const isStopwatch = quiz.timerMode === 'stopwatch' || !quiz.timeLimitSeconds;
              const badgeStyles = isLive
                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:text-emerald-400'
                : isUpcoming
                  ? 'bg-amber-500/10 text-amber-600 border-amber-500/30 dark:text-amber-400'
                  : 'bg-slate-500/10 text-slate-600 border-slate-500/30 dark:text-slate-400';

              return (
                <article
                  key={quiz.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-indigo-500/50"
                >
                  <div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular rounded-lg bg-indigo-500/10 px-2.5 py-1 text-xs font-bold tracking-wider text-indigo-600 dark:text-indigo-400">
                        {quiz.code}
                      </span>
                      <div className="flex items-center gap-2">
                        {isStopwatch && (
                          <span className="rounded-full bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-bold text-cyan-600 dark:text-cyan-400">
                            No Time Limit
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badgeStyles}`}
                        >
                          {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}
                          {quiz.windowStatus}
                        </span>
                      </div>
                    </div>

                    <h3 className="text-xl font-bold text-slate-900 dark:text-white">{quiz.title}</h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                      {quiz.description || 'Competitive exam ranked by accuracy and completion speed.'}
                    </p>

                    <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/70">
                      <div className="flex flex-col">
                        <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Timer className="h-3.5 w-3.5 text-indigo-500" />
                          Timer Mode
                        </span>
                        <span className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                          {isStopwatch ? 'Least Time' : formatSecondsHuman(quiz.timeLimitSeconds)}
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Layers className="h-3.5 w-3.5 text-violet-500" />
                          Total Questions
                        </span>
                        <span className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                          {quiz.questionCount}
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Users className="h-3.5 w-3.5 text-emerald-500" />
                          Finished
                        </span>
                        <span className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                          {quiz.finishedCount}
                        </span>
                      </div>
                    </div>

                    {quiz.leader ? (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3.5 py-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
                          <Trophy className="h-4 w-4 text-amber-500" />
                          <span>Current Winner: {quiz.leader.name}</span>
                        </div>
                        <span className="font-mono-tabular font-bold text-slate-700 dark:text-slate-200">
                          {quiz.leader.correctCount}/{quiz.leader.totalQuestions} &bull;{' '}
                          {formatMinutesAndSeconds(quiz.leader.timeTakenMs)} ({formatMinutesDecimal(quiz.leader.timeTakenMs)})
                        </span>
                      </div>
                    ) : (
                      <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                        <CheckCircle2 className="h-4 w-4 text-slate-400" />
                        <span>Be the first to set the fastest benchmark across all {quiz.questionCount} questions!</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={!isLive || quiz.questionCount === 0}
                      onClick={() => onJoinQuiz(quiz.id)}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                    >
                      <span>{isLive ? 'Enter Exam' : isUpcoming ? 'Starts Soon' : 'Exam Ended'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLeaderboard(quiz.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Trophy className="h-4 w-4 text-amber-500" />
                      <span>Ranks</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Real-Time Live Standings Preview on Homepage */}
      {liveBoard && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Real-Time Live Standings</h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-500">
                <Radio className="h-3 w-3 animate-pulse" />
                LIVE
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLeaderboard(firstLiveQuiz?.id)}
              className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Open Full Leaderboard &rarr;
            </button>
          </div>

          {liveBoard.activeParticipants?.length > 0 && (
            <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4 dark:bg-slate-900">
              <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Currently Taking Exam ({liveBoard.activeParticipants.length})
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {liveBoard.activeParticipants.map((ap) => {
                  const elapsed = Math.max(0, nowTick + clockOffsetMs - (ap.startedAtMs || nowTick));
                  return (
                    <div
                      key={ap.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-900 dark:text-white">{ap.name}</div>
                        <div className="font-mono-tabular text-slate-500">
                          {ap.answeredCount}/{ap.totalQuestions} answered
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-tabular font-bold text-indigo-600 dark:text-indigo-400">
                          {formatMinutesAndSeconds(elapsed)}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-400">
                          {formatMinutesDecimal(elapsed)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {liveBoard.leaderboard?.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No completed submissions yet. Winners and completion times will appear here live!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3">Participant</th>
                      <th className="px-5 py-3">Correct Answers</th>
                      <th className="px-5 py-3">Completion Time (Minutes)</th>
                      <th className="px-5 py-3">Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {liveBoard.leaderboard.map((row) => (
                      <tr key={row.id} className={row.isWinner ? 'bg-amber-500/5' : ''}>
                        <td className="font-mono-tabular px-5 py-3 font-extrabold">
                          <span className="inline-flex items-center gap-1.5">
                            #{row.rank}
                            {row.isWinner && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                                <Crown className="h-3 w-3" />
                                Winner
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-bold">{row.name}</div>
                          {row.identifier && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">{row.identifier}</div>
                          )}
                        </td>
                        <td className="font-mono-tabular px-5 py-3">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">{row.correctCount}</span> /{' '}
                          {row.totalQuestions}
                        </td>
                        <td className="font-mono-tabular px-5 py-3">
                          <span className="font-bold">{formatMinutesAndSeconds(row.timeTakenMs)}</span>
                          <span className="ml-2 text-xs text-slate-400">
                            ({formatMinutesDecimal(row.timeTakenMs)} / {formatDurationPrecise(row.timeTakenMs)})
                          </span>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-500 dark:text-slate-400">
                          <div>Start: {formatDateTimeWithSeconds(row.startedAtMs)}</div>
                          <div>Finish: {formatDateTimeWithSeconds(row.submittedAtMs)}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
