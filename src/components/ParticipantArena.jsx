import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Cpu,
  Flag,
  HelpCircle,
  LayoutList,
  Lock,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  UserCheck,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  formatDurationPrecise,
  formatMinutesAndSeconds,
  formatMinutesDecimal,
  formatSecondsHuman,
} from '../utils/format';
import TimerRing from './TimerRing';
import CircuitDiagram from './CircuitDiagram';

const ALL_OPTION_KEYS = ['A', 'B', 'C', 'D'];

function getVisibleOptionKeys(options) {
  if (!options) return ['A', 'B'];
  return ALL_OPTION_KEYS.filter((k) => String(options[k] ?? '').trim() !== '');
}

export default function ParticipantArena({
  quizId,
  initialToken,
  onTokenChange,
  onExitToLobby,
  onOpenLeaderboard,
  onLockChange,
}) {
  const [quizInfo, setQuizInfo] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Registration form
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);

  // Active quiz state
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [viewMode, setViewMode] = useState('single'); // 'single' | 'all'
  const [flagged, setFlagged] = useState({});
  const [saveState, setSaveState] = useState('idle');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [isSubmittingQuiz, setIsSubmittingQuiz] = useState(false);
  const [showCheatSheet, setShowCheatSheet] = useState(false);

  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        if (initialToken) {
          const data = await apiRequest(`/api/attempts/${encodeURIComponent(initialToken)}`);
          if (!active) return;
          if (data.quiz.id === quizId) {
            setAttempt(data);
            setQuizInfo(data.quiz);
            setAnswers(data.answers || {});
            setViewMode(data.quiz.displayMode || 'single');
            setClockOffsetMs(data.serverNowMs - Date.now());
            setLoading(false);
            return;
          }
        }
        const qData = await apiRequest(`/api/quizzes/${encodeURIComponent(quizId)}`);
        if (!active) return;
        setQuizInfo(qData.quiz);
        setAttempt(null);
        setViewMode(qData.quiz.displayMode || 'single');
      } catch (err) {
        if (!active) return;
        if (initialToken) {
          onTokenChange(quizId, null);
          try {
            const qData = await apiRequest(`/api/quizzes/${encodeURIComponent(quizId)}`);
            if (active) {
              setQuizInfo(qData.quiz);
              setAttempt(null);
            }
          } catch (innerErr) {
            if (active) setError(innerErr.message);
          }
        } else {
          setError(err.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [quizId, initialToken]);

  const participant = attempt?.participant || null;
  const status = participant?.status || 'unregistered';
  const isInProgress = status === 'in_progress';
  const activeQuiz = attempt?.quiz || quizInfo;
  const isStopwatch = activeQuiz?.timerMode === 'stopwatch' || !activeQuiz?.timeLimitSeconds;

  useEffect(() => {
    onLockChange?.(isInProgress);
    return () => onLockChange?.(false);
  }, [isInProgress, onLockChange]);

  // Server-synced timer (supports both Stopwatch No-Limit and Countdown)
  useEffect(() => {
    if (!isInProgress || !participant?.startedAtMs) return;
    autoSubmittedRef.current = false;

    const tick = () => {
      const serverNow = Date.now() + clockOffsetMs;
      const elapsed = Math.max(0, serverNow - participant.startedAtMs);
      setElapsedMs(elapsed);

      if (participant.deadlineAtMs) {
        const left = Math.max(0, participant.deadlineAtMs - serverNow);
        setRemainingMs(left);
        if (left <= 0 && !autoSubmittedRef.current) {
          autoSubmittedRef.current = true;
          handleFinalSubmit(true);
        }
      }
    };

    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [isInProgress, participant?.startedAtMs, participant?.deadlineAtMs, clockOffsetMs]);

  useEffect(() => {
    if (!isInProgress || !participant?.sessionToken) return;
    const onVisibility = () => {
      if (document.hidden) {
        apiRequest(`/api/attempts/${encodeURIComponent(participant.sessionToken)}/tab-switch`, {
          method: 'POST',
        }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isInProgress, participant?.sessionToken]);

  // Keyboard shortcuts in one-by-one mode (A-D, 1-4, or 0/1 for binary circuits)
  useEffect(() => {
    if (!isInProgress || viewMode !== 'single' || showSubmitModal) return;
    const questions = attempt?.questions || [];
    const currentQ = questions[currentIdx];
    if (!currentQ) return;

    const visibleKeys = getVisibleOptionKeys(currentQ.options);
    const isBinaryZeroOne =
      visibleKeys.length === 2 &&
      String(currentQ.options.A).trim() === '0' &&
      String(currentQ.options.B).trim() === '1';

    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const key = e.key.toUpperCase();
      if (key === 'ARROWLEFT') {
        setCurrentIdx((i) => Math.max(0, i - 1));
      } else if (key === 'ARROWRIGHT') {
        setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
      } else if (isBinaryZeroOne && (key === '0' || key === '1')) {
        handleSelectOption(currentQ.id, key === '0' ? 'A' : 'B');
      } else if (['1', '2', '3', '4'].includes(key)) {
        const opt = visibleKeys[Number(key) - 1];
        if (opt) handleSelectOption(currentQ.id, opt);
      } else if (visibleKeys.includes(key)) {
        handleSelectOption(currentQ.id, key);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isInProgress, viewMode, currentIdx, attempt?.questions, showSubmitModal]);

  async function handleRegister(e) {
    e.preventDefault();
    if (!name.trim()) return;
    const digits = contact.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setError('Please enter a valid phone number (7 to 15 digits).');
      return;
    }
    setError('');
    setSubmittingReg(true);
    try {
      const data = await apiRequest(`/api/quizzes/${encodeURIComponent(quizId)}/register`, {
        method: 'POST',
        body: {
          name: name.trim(),
          identifier: identifier.trim(),
          phone: contact.trim(),
          contact: contact.trim(),
          email: email.trim(),
          department: department.trim(),
        },
      });
      setAttempt(data);
      setQuizInfo(data.quiz);
      setAnswers(data.answers || {});
      setClockOffsetMs(data.serverNowMs - Date.now());
      onTokenChange(quizId, data.participant.sessionToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingReg(false);
    }
  }

  async function handleStartQuiz() {
    if (!participant?.sessionToken) return;
    setError('');
    try {
      const data = await apiRequest(`/api/attempts/${encodeURIComponent(participant.sessionToken)}/start`, {
        method: 'POST',
      });
      setAttempt(data);
      setAnswers(data.answers || {});
      setViewMode(data.quiz.displayMode || 'single');
      setClockOffsetMs(data.serverNowMs - Date.now());
      setCurrentIdx(0);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSelectOption(questionId, option) {
    if (!isInProgress || !participant?.sessionToken) return;

    setAnswers((prev) => ({ ...prev, [questionId]: option }));
    setSaveState('saving');
    try {
      await apiRequest(`/api/attempts/${encodeURIComponent(participant.sessionToken)}/answer`, {
        method: 'PUT',
        body: { questionId, selectedOption: option },
      });
      setSaveState('saved');
    } catch (err) {
      if (err.data?.timedOut && err.data?.attempt) {
        setAttempt(err.data.attempt);
      } else {
        setError(err.message);
      }
    }
  }

  async function handleFinalSubmit(autoTimeout = false) {
    if (!participant?.sessionToken || isSubmittingQuiz) return;
    setIsSubmittingQuiz(true);
    setShowSubmitModal(false);
    setError('');
    try {
      const data = await apiRequest(`/api/attempts/${encodeURIComponent(participant.sessionToken)}/submit`, {
        method: 'POST',
        body: { autoTimeout },
      });
      setAttempt(data);
      setAnswers(data.answers || {});
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmittingQuiz(false);
    }
  }

  function handleResetForNewParticipant() {
    onTokenChange(quizId, null);
    setAttempt(null);
    setAnswers({});
    setName('');
    setIdentifier('');
    setContact('');
    setEmail('');
    setDepartment('');
    setFlagged({});
    setCurrentIdx(0);
  }

  const questions = attempt?.questions || [];
  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id])).length,
    [questions, answers]
  );

  const hasLogicCircuits = useMemo(
    () => questions.some((q) => Boolean(q.circuitSpec)),
    [questions]
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="h-80 animate-pulse rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (error && !quizInfo) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-500" />
        <h2 className="text-xl font-bold">{error}</h2>
        <button
          type="button"
          onClick={onExitToLobby}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Exam Portal
        </button>
      </div>
    );
  }

  // ==========================================
  // STAGE 1: REGISTRATION FORM
  // ==========================================
  if (!attempt) {
    return (
      <div className="mx-auto max-w-3xl animate-fade-in px-4 py-8 sm:px-6">
        <button
          type="button"
          onClick={onExitToLobby}
          className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Exam Portal
        </button>

        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-700 p-6 text-white sm:p-8">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular rounded-lg bg-white/15 px-2.5 py-0.5 text-xs font-bold tracking-wider">
                {quizInfo.code}
              </span>
              <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                {isStopwatch ? 'No Time Limit • Least Time Wins' : 'Timed Exam'}
              </span>
            </div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">{quizInfo.title}</h1>
            <p className="mt-2 text-sm text-indigo-100">{quizInfo.description}</p>
          </div>

          <div className="p-6 sm:p-8">
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Questions</div>
                <div className="font-mono-tabular mt-1 text-lg font-bold">{quizInfo.questionCount}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Timer Mode</div>
                <div className="font-mono-tabular mt-1 text-lg font-bold">
                  {isStopwatch ? 'No Limit' : formatSecondsHuman(quizInfo.timeLimitSeconds)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Marks / Q</div>
                <div className="font-mono-tabular mt-1 text-lg font-bold">+{quizInfo.marksPerCorrect}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Max Score</div>
                <div className="font-mono-tabular mt-1 text-lg font-bold">
                  {quizInfo.questionCount * quizInfo.marksPerCorrect}
                </div>
              </div>
            </div>

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Participant Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    minLength={7}
                    maxLength={20}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Email <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="email"
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. alex@college.edu"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Roll No / ID <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. CS-104"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Department / Team <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. CSE / Team Alpha"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingReg}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:opacity-60"
              >
                <UserCheck className="h-5 w-5" />
                <span>{submittingReg ? 'Registering...' : 'Register & Review Instructions'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // STAGE 2: INSTRUCTIONS & START BUTTON
  // ==========================================
  if (status === 'registered') {
    return (
      <div className="mx-auto max-w-3xl animate-fade-in px-4 py-8 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 p-6 dark:border-slate-800 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Pre-Exam Briefing
                </span>
                <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                  {attempt.quiz.title}
                </h1>
              </div>
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-right">
                <div className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                  Registered Competitor
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {participant.name}
                  {participant.identifier ? ` (${participant.identifier})` : ''}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6 p-6 sm:p-8">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                <ShieldCheck className="h-4 w-4 text-indigo-500" />
                Exam Rules & Winner Selection
              </h2>
              <div className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {attempt.quiz.instructions ||
                  '• Stopwatch starts immediately when you click Start Exam Now.\n• Highest correct answers wins; ties are won by least completion time.'}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                {isStopwatch ? <Timer className="h-5 w-5 text-emerald-500" /> : <Clock className="h-5 w-5 text-indigo-500" />}
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Timer Mode</div>
                  <div className="font-mono-tabular font-bold">
                    {isStopwatch ? 'No Time Limit' : formatSecondsHuman(attempt.quiz.timeLimitSeconds)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <LayoutList className="h-5 w-5 text-violet-500" />
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Questions</div>
                  <div className="font-bold">{attempt.quiz.questionCount} Total</div>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <Lock className="h-5 w-5 text-emerald-500" />
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Anti-Tamper</div>
                  <div className="font-bold">Server Clock</div>
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 dark:text-rose-400">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleResetForNewParticipant}
                className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Switch Participant
              </button>
              <button
                type="button"
                onClick={handleStartQuiz}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>Start Exam Now</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // STAGE 3: ACTIVE EXAM ARENA
  // ==========================================
  if (status === 'in_progress') {
    const totalMs = attempt.quiz.timeLimitSeconds * 1000;
    const activeQuestion = questions[currentIdx];

    const renderQuestionPrompt = (q) => {
      return (
        <div className="space-y-4">
          {q.circuitSpec && <CircuitDiagram spec={q.circuitSpec} />}
          <h2 className="text-lg font-bold leading-snug text-slate-900 dark:text-white sm:text-xl">
            {q.questionText}
          </h2>
        </div>
      );
    };

    const renderOptionButtons = (q) => {
      const visibleKeys = getVisibleOptionKeys(q.options);
      const isBinary = visibleKeys.length === 2;

      return (
        <div className={`mt-6 ${isBinary ? 'grid grid-cols-2 gap-4' : 'space-y-3'}`}>
          {visibleKeys.map((key, optIdx) => {
            const isSelected = answers[q.id] === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectOption(q.id, key)}
                className={`group flex w-full items-center ${
                  isBinary ? 'justify-center flex-col py-6 gap-2' : 'gap-4 p-4 text-left'
                } rounded-2xl border transition-all ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-500/10 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-500/15'
                    : 'border-slate-200 bg-slate-50/50 hover:border-indigo-300 hover:bg-white dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700 dark:hover:bg-slate-800/60'
                }`}
              >
                <span
                  className={`font-mono-tabular flex shrink-0 items-center justify-center rounded-xl font-bold transition ${
                    isBinary ? 'h-12 w-12 text-2xl' : 'h-9 w-9 text-sm'
                  } ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 group-hover:ring-indigo-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                  }`}
                >
                  {isBinary ? q.options[key] : key}
                </span>
                {!isBinary && (
                  <span className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-100 sm:text-base">
                    {q.options[key]}
                  </span>
                )}
                {isBinary ? (
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Output {q.options[key]}
                  </span>
                ) : (
                  <span className="hidden text-[11px] font-semibold text-slate-400 sm:inline">[{optIdx + 1}]</span>
                )}
              </button>
            );
          })}
        </div>
      );
    };

    return (
      <div className="mx-auto max-w-6xl animate-fade-in px-4 py-6 sm:px-6">
        {/* Sticky Arena Control Bar */}
        <div className="sticky top-[68px] z-30 mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-md backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{attempt.quiz.title}</span>
              <span>&bull;</span>
              <span className="text-indigo-600 dark:text-indigo-400">{participant.name}</span>
            </div>
            <div className="mt-1 flex items-center gap-3">
              <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                {answeredCount} / {questions.length} Answered
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {saveState === 'saving'
                  ? 'Saving...'
                  : saveState === 'saved'
                    ? 'Synced'
                    : 'Auto-save on'}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800 sm:w-64">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {hasLogicCircuits && (
              <button
                type="button"
                onClick={() => setShowCheatSheet((s) => !s)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  showCheatSheet
                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Gate Cheat Sheet</span>
              </button>
            )}

            <div className="hidden items-center rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950 sm:flex">
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === 'single'
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                One-by-One
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === 'all'
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                All Questions
              </button>
            </div>

            <TimerRing
              mode={isStopwatch ? 'stopwatch' : 'countdown'}
              remainingMs={remainingMs}
              elapsedMs={elapsedMs}
              totalMs={totalMs}
              compact
            />

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500"
            >
              <Send className="h-4 w-4" />
              <span>Submit</span>
            </button>
          </div>
        </div>

        {/* Collapsible Logic Gate Cheat Sheet */}
        {showCheatSheet && (
          <div className="mb-6 animate-fade-in rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-4 dark:bg-indigo-500/10">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Logic Gate Quick Reference
              </h3>
              <button
                type="button"
                onClick={() => setShowCheatSheet(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                Hide
              </button>
            </div>
            <div className="grid gap-2 text-xs sm:grid-cols-4 lg:grid-cols-7">
              {[
                ['AND', '1 only if all are 1'],
                ['OR', '1 if at least one is 1'],
                ['NOT', 'Inverts (0→1, 1→0)'],
                ['XOR', '1 if inputs differ'],
                ['NAND', 'Opposite of AND'],
                ['NOR', 'Opposite of OR'],
                ['XNOR', '1 if inputs match'],
              ].map(([gate, desc]) => (
                <div key={gate} className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="font-mono-tabular font-extrabold text-indigo-600 dark:text-indigo-400">{gate}</div>
                  <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        {viewMode === 'single' && activeQuestion ? (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Question Card */}
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8 lg:col-span-8">
              <div className="mb-5 flex items-center justify-between gap-2">
                <span className="font-mono-tabular rounded-lg bg-indigo-500/10 px-3 py-1 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  Question {activeQuestion.index} of {questions.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({ ...prev, [activeQuestion.id]: !prev[activeQuestion.id] }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    flagged[activeQuestion.id]
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{flagged[activeQuestion.id] ? 'Marked' : 'Mark Review'}</span>
                </button>
              </div>

              {renderQuestionPrompt(activeQuestion)}
              {renderOptionButtons(activeQuestion)}

              <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5 dark:border-slate-800">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500"
                  >
                    <Send className="h-4 w-4" />
                    <span>Finish & Submit</span>
                  </button>
                )}
              </div>
            </div>

            {/* Question Palette */}
            <aside className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Question Navigator</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Tip: Use keys 0/1 (or 1–4) and arrow keys to move faster.
              </p>

              <div className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-5">
                {questions.map((q, idx) => {
                  const isAnswered = Boolean(answers[q.id]);
                  const isFlagged = Boolean(flagged[q.id]);
                  const isCurrent = idx === currentIdx;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`font-mono-tabular relative flex h-9 items-center justify-center rounded-xl text-xs font-bold transition ${
                        isCurrent ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900' : ''
                      } ${
                        isAnswered
                          ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                      {isFlagged && (
                        <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-emerald-500/30 ring-1 ring-emerald-500" />
                  <span>Answered ({answeredCount})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-slate-200 dark:bg-slate-700" />
                  <span>Unanswered ({questions.length - answeredCount})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-amber-500" />
                  <span>Marked for Review</span>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          /* ALL-TOGETHER VIEW */
          <div className="space-y-5">
            {questions.map((q) => (
              <div
                key={q.id}
                className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono-tabular rounded-lg bg-indigo-500/10 px-2.5 py-1 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    Question {q.index}
                  </span>
                  {answers[q.id] ? (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Selected: {q.options[answers[q.id]]}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Unanswered</span>
                  )}
                </div>
                {renderQuestionPrompt(q)}
                {renderOptionButtons(q)}
              </div>
            ))}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-8 py-3.5 text-base font-bold text-white shadow-lg transition hover:bg-emerald-500"
              >
                <Send className="h-5 w-5" />
                <span>Submit Final Answers</span>
              </button>
            </div>
          </div>
        )}

        {/* Submit Confirmation Modal */}
        {showSubmitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md animate-fade-in rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500">
                <HelpCircle className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">Submit Your Exam?</h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Your completion time will stop on the server the instant you confirm. You cannot edit answers afterward.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-3.5 text-center dark:bg-slate-950">
                <div>
                  <div className="text-xs text-slate-500">Answered</div>
                  <div className="font-mono-tabular text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {answeredCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Unanswered</div>
                  <div className="font-mono-tabular text-lg font-bold text-amber-600 dark:text-amber-400">
                    {questions.length - answeredCount}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Keep Answering
                </button>
                <button
                  type="button"
                  disabled={isSubmittingQuiz}
                  onClick={() => handleFinalSubmit(false)}
                  className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {isSubmittingQuiz ? 'Scoring...' : 'Confirm Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // STAGE 4: OFFICIAL RESULT & ANSWER REVIEW
  // ==========================================
  const rankInfo = attempt.rankInfo;
  const isWinner = rankInfo?.isWinner;

  return (
    <div className="mx-auto max-w-4xl animate-fade-in space-y-6 px-4 py-8 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div
          className={`p-6 text-white sm:p-8 ${
            isWinner
              ? 'bg-gradient-to-br from-amber-500 via-orange-600 to-rose-600'
              : 'bg-gradient-to-br from-indigo-600 via-violet-700 to-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider backdrop-blur-sm">
                {isWinner ? <Trophy className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                <span>
                  {participant.status === 'timed_out' ? 'Time Expired — Auto Submitted' : 'Official Exam Receipt'}
                </span>
              </div>
              <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">
                {isWinner ? `1st Place Leader: ${participant.name}!` : `Completed, ${participant.name}!`}
              </h1>
              <p className="mt-1 text-sm text-white/85">{attempt.quiz.title}</p>
            </div>

            {rankInfo && (
              <div className="rounded-2xl border border-white/25 bg-black/20 px-5 py-3 text-center backdrop-blur-md">
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/80">Current Rank</div>
                <div className="font-mono-tabular text-3xl font-extrabold">
                  #{rankInfo.rank}
                  <span className="text-base font-medium text-white/70"> / {rankInfo.totalRanked}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Score</div>
              <div className="font-mono-tabular mt-1 text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                {participant.totalScore}
                <span className="text-sm font-medium text-slate-400"> / {participant.maxPossibleScore}</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Correct Answers</div>
              <div className="font-mono-tabular mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {participant.correctCount}
                <span className="text-sm font-medium text-slate-400"> / {questions.length}</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Completion Time</div>
              <div className="font-mono-tabular mt-1 text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
                {formatMinutesAndSeconds(participant.timeTakenMs)}
              </div>
              <div className="font-mono-tabular mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {formatMinutesDecimal(participant.timeTakenMs)} ({formatDurationPrecise(participant.timeTakenMs)})
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Best Streak</div>
              <div className="font-mono-tabular mt-1 text-2xl font-extrabold text-amber-500">
                {participant.bestStreak} in a row
              </div>
            </div>
          </div>

          {rankInfo?.tieBreakNote && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Award className="h-4 w-4 shrink-0" />
              <span>{rankInfo.tieBreakNote}</span>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onOpenLeaderboard(attempt.quiz.id)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500"
            >
              <Trophy className="h-4 w-4" />
              <span>View Live Leaderboard</span>
            </button>
            <button
              type="button"
              onClick={handleResetForNewParticipant}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              <span>New Participant</span>
            </button>
            <button
              type="button"
              onClick={onExitToLobby}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>All Exams</span>
            </button>
          </div>
        </div>
      </div>

      {/* Answer Key Review */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Question-by-Question Review</h2>
        {questions.map((q) => {
          const isCorrect = q.isCorrect;
          const visibleKeys = getVisibleOptionKeys(q.options);
          return (
            <div
              key={q.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-xs font-bold text-slate-500 dark:text-slate-400">
                  Question {q.index}
                </span>
                {isCorrect ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Correct (+{attempt.quiz.marksPerCorrect})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                    <XCircle className="h-3.5 w-3.5" />
                    {q.selectedOption ? 'Incorrect' : 'Unanswered'}
                  </span>
                )}
              </div>

              {q.circuitSpec && (
                <div className="mb-3">
                  <CircuitDiagram spec={q.circuitSpec} answerReveal={q.options[q.correctOption]} />
                </div>
              )}

              <p className="whitespace-pre-line font-semibold text-slate-900 dark:text-white">{q.questionText}</p>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {visibleKeys.map((key) => {
                  const isAnswer = q.correctOption === key;
                  const isChosen = q.selectedOption === key;
                  let style = 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40';
                  if (isAnswer) {
                    style = 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200';
                  } else if (isChosen && !isAnswer) {
                    style = 'border-rose-500/50 bg-rose-500/10 text-rose-800 dark:text-rose-200';
                  }

                  return (
                    <div key={key} className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${style}`}>
                      <span className="font-mono-tabular font-bold">
                        {visibleKeys.length === 2 ? 'Output:' : `${key}.`}
                      </span>
                      <span className="flex-1 font-semibold">{q.options[key]}</span>
                      {isChosen && <CircleDot className="h-4 w-4 shrink-0 opacity-75" title="Your choice" />}
                    </div>
                  );
                })}
              </div>

              {q.explanation && (
                <p className="mt-3 rounded-xl bg-indigo-500/5 px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300">
                  <strong className="text-indigo-600 dark:text-indigo-400">Explanation:</strong> {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
