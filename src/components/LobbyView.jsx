import React, { useState } from 'react';
import {
  Timer,
  Trophy,
  Users,
  ArrowRight,
  Search,
  Sparkles,
  CheckCircle2,
  Award,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatDurationPrecise, formatSecondsHuman } from '../utils/format';

export default function LobbyView({ quizzes, loading, onJoinQuiz, onOpenLeaderboard }) {
  const [joinCode, setJoinCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);

  async function handleJoinByCode(e) {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (!cleaned) return;
    setCodeError('');
    setLookingUp(true);
    try {
      const data = await apiRequest(`/api/quizzes/code/${encodeURIComponent(cleaned)}`);
      onJoinQuiz(data.quiz.id);
    } catch (err) {
      setCodeError(err.message);
    } finally {
      setLookingUp(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-indigo-600 via-violet-700 to-slate-900 p-6 text-white shadow-xl dark:border-slate-800 sm:p-10">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />

        <div className="relative z-10 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Official Exam Portal</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
              Highest Accuracy.
              <br />
              <span className="bg-gradient-to-r from-amber-300 via-emerald-300 to-cyan-300 bg-clip-text text-transparent">
                Least Time Wins.
              </span>
            </h1>
            <p className="max-w-2xl text-sm text-indigo-100/90 sm:text-base">
              Register with your name, start the exam, and let our server-side precision timer record your exact
              completion speed. Complete with the highest score in the shortest time to take #1 on the live leaderboard.
            </p>

            {/* Join by Code Form */}
            <form onSubmit={handleJoinByCode} className="flex max-w-md flex-col gap-2 pt-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-200" />
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter Exam Code (e.g. LOGIC-30)"
                  className="w-full rounded-xl border border-white/25 bg-white/10 py-2.5 pl-10 pr-3 text-sm font-semibold uppercase tracking-wider text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-indigo-200/70 focus:border-white focus:bg-white/15 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-indigo-700 shadow-lg transition hover:bg-indigo-50 disabled:opacity-60"
              >
                <span>{lookingUp ? 'Joining...' : 'Join Code'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
            {codeError && <p className="text-xs font-medium text-rose-200">{codeError}</p>}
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
                  <strong className="text-white">Highest Correct Answers:</strong> Accuracy leads the standings.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 text-[11px] font-bold text-cyan-300">
                  2
                </span>
                <span>
                  <strong className="text-white">Least Completion Time:</strong> Server stopwatch measures your exact
                  speed to the millisecond.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-300">
                  3
                </span>
                <span>
                  <strong className="text-white">Tie-Breaker Rule:</strong> Longest consecutive correct streak, then
                  earliest submission timestamp.
                </span>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Active Competitions Grid */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">Available Exams</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Select an exam to register and begin, or open the Live Leaderboard.
          </p>
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white/60 p-6 dark:border-slate-800 dark:bg-slate-900/60"
              />
            ))}
          </div>
        ) : quizzes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-slate-400" />
            <h3 className="text-lg font-bold">No Active Exams Right Now</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Please wait for your organizer to publish an exam from the Admin Portal.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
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
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-indigo-500/50"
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
                    <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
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
                          Questions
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
                      <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-500/20 bg-amber-500/5 px-3.5 py-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
                          <Trophy className="h-4 w-4 text-amber-500" />
                          <span>Leader: {quiz.leader.name}</span>
                        </div>
                        <span className="font-mono-tabular font-bold text-slate-700 dark:text-slate-200">
                          {quiz.leader.correctCount}/{quiz.leader.totalQuestions} &bull;{' '}
                          {formatDurationPrecise(quiz.leader.timeTakenMs)}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                        <CheckCircle2 className="h-4 w-4 text-slate-400" />
                        <span>Be the first to set the fastest benchmark!</span>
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
    </div>
  );
}
