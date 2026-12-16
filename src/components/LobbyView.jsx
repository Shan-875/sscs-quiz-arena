import React, { useState } from 'react';
import { ArrowRight, Clock, FileText, Search, Trophy, Users } from 'lucide-react';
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
    <div>
      {/* Institutional Header Band */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1e3a5f] dark:text-blue-400">
              Candidate Examination Portal
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              Online Examinations &amp; Timed Assessments
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Select an active examination below to register, review instructions, and begin. Your start and submission
              timestamps are recorded on the server.
            </p>
          </div>

          <form onSubmit={handleJoinByCode} className="w-full max-w-sm space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Have an Examination Code?
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. LOGIC-30)"
                  className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm font-medium uppercase tracking-wide text-slate-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#1e3a5f] focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1e3a5f] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162d4a] disabled:opacity-60"
              >
                <span>{lookingUp ? 'Checking...' : 'Proceed'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            {codeError && <p className="text-xs font-medium text-red-600 dark:text-red-400">{codeError}</p>}
          </form>
        </div>
      </section>

      {/* Main Content */}
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12">
        {/* Left: Available Examinations */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Available Examinations</h2>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {loading ? 'Loading...' : `${quizzes.length} examination${quizzes.length === 1 ? '' : 's'} listed`}
            </span>
          </div>

          {loading ? (
            <div className="space-y-4">
              <div className="h-48 rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm text-slate-500">Loading available examinations...</p>
              </div>
            </div>
          ) : quizzes.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <FileText className="mx-auto mb-3 h-8 w-8 text-slate-400" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                No Active Examinations Available
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Examinations will appear here once published by the examination administrator.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {quizzes.map((quiz) => {
                const isLive = quiz.windowStatus === 'live';
                const isUpcoming = quiz.windowStatus === 'upcoming';
                const isStopwatch = quiz.timerMode === 'stopwatch' || !quiz.timeLimitSeconds;

                return (
                  <article
                    key={quiz.id}
                    className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-tabular rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {quiz.code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium capitalize ${
                            isLive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : isUpcoming
                                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isLive ? 'bg-emerald-600' : isUpcoming ? 'bg-amber-600' : 'bg-slate-400'
                            }`}
                          />
                          {quiz.windowStatus === 'live' ? 'Open' : quiz.windowStatus}
                        </span>
                      </div>

                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {isStopwatch ? 'No time limit (ranked by completion time)' : 'Fixed countdown limit'}
                      </span>
                    </div>

                    <h3 className="mt-3 text-xl font-semibold text-slate-900 dark:text-slate-100">{quiz.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {quiz.description || 'Timed assessment ranked by accuracy and completion speed.'}
                    </p>

                    <div className="mt-5 grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50 sm:grid-cols-4">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">Questions</div>
                        <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {quiz.questionCount}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Timer</span>
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {isStopwatch ? 'No Limit' : formatSecondsHuman(quiz.timeLimitSeconds)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">Marks / Question</div>
                        <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          +{quiz.marksPerCorrect}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <Users className="h-3.5 w-3.5" />
                          <span>Submitted</span>
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {quiz.finishedCount}
                        </div>
                      </div>
                    </div>

                    {quiz.leader && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                        <span className="font-medium">
                          Current Top Candidate: <strong>{quiz.leader.name}</strong>
                        </span>
                        <span className="font-mono-tabular font-semibold">
                          {quiz.leader.correctCount}/{quiz.leader.totalQuestions} correct &bull;{' '}
                          {formatDurationPrecise(quiz.leader.timeTakenMs)}
                        </span>
                      </div>
                    )}

                    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={!isLive || quiz.questionCount === 0}
                        onClick={() => onJoinQuiz(quiz.id)}
                        className="inline-flex items-center gap-2 rounded-md bg-[#1e3a5f] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162d4a] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800"
                      >
                        <span>
                          {isLive ? 'Register & Enter Exam' : isUpcoming ? 'Scheduled' : 'Examination Closed'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenLeaderboard(quiz.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Trophy className="h-4 w-4 text-slate-500" />
                        <span>View Standings</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Examination Policy & Ranking Rules */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Examination &amp; Ranking Policy
              </h2>
            </div>
            <div className="space-y-4 p-5 text-sm text-slate-600 dark:text-slate-300">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">1. Server-Recorded Timing</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Your exam clock begins only when you click &ldquo;Start Examination&rdquo; and stops when you submit.
                  All timestamps are verified on the server.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">2. Primary Ranking: Accuracy</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Candidates are ranked first by the highest number of correct answers and total score achieved.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">3. Speed Tie-Breaker</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  When two candidates earn the same score, the candidate who completed the examination in the least
                  elapsed time ranks higher.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">4. Secondary Tie-Breaker</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  If both score and time match identically, longest consecutive correct streak and earliest submission
                  timestamp decide the final rank.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
