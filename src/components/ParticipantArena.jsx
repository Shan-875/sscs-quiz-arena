import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  HelpCircle,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatDurationPrecise, formatSecondsHuman } from '../utils/format';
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
  const [department, setDepartment] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);

  // Active exam state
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
    setError('');
    setSubmittingReg(true);
    try {
      const data = await apiRequest(`/api/quizzes/${encodeURIComponent(quizId)}/register`, {
        method: 'POST',
        body: {
          name: name.trim(),
          identifier: identifier.trim(),
          contact: contact.trim(),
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
    setDepartment('');
    setFlagged({});
    setCurrentIdx(0);
  }

  const questions = attempt?.questions || [];
  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id])).length,
    [questions, answers]
  );
  const flaggedCount = useMemo(
    () => questions.filter((q) => Boolean(flagged[q.id])).length,
    [questions, flagged]
  );
  const hasLogicCircuits = useMemo(
    () => questions.some((q) => Boolean(q.circuitSpec)),
    [questions]
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading examination details...
        </div>
      </div>
    );
  }

  if (error && !quizInfo) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-red-600" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{error}</h2>
        <button
          type="button"
          onClick={onExitToLobby}
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#1e3a5f] px-4 py-2 text-sm font-medium text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Examinations
        </button>
      </div>
    );
  }

  // ==========================================
  // STAGE 1: CANDIDATE REGISTRATION
  // ==========================================
  if (!attempt) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <button
          type="button"
          onClick={onExitToLobby}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#1e3a5f] dark:text-slate-400 dark:hover:text-slate-200"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Examinations</span>
        </button>

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 bg-slate-50 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {quizInfo.code}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Candidate Registration
              </span>
            </div>
            <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100 sm:text-2xl">
              {quizInfo.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{quizInfo.description}</p>
          </div>

          <div className="p-6">
            <div className="mb-6 grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Questions</div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold">{quizInfo.questionCount}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Timer Policy</div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold">
                  {isStopwatch ? 'No Limit' : formatSecondsHuman(quizInfo.timeLimitSeconds)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Marks / Question</div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold">+{quizInfo.marksPerCorrect}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Maximum Score</div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold">
                  {quizInfo.questionCount * quizInfo.marksPerCorrect}
                </div>
              </div>
            </div>

            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                    Roll No / Candidate ID <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. CS-104"
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                    Department / Batch <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Computer Science"
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Email or Phone <span className="text-xs font-normal text-slate-400">(optional, visible to administrator)</span>
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="e.g. name@institution.edu"
                  className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submittingReg}
                  className="w-full rounded-md bg-[#1e3a5f] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162d4a] disabled:opacity-60"
                >
                  {submittingReg ? 'Registering Candidate...' : 'Continue to Instructions'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // STAGE 2: EXAMINATION INSTRUCTIONS
  // ==========================================
  if (status === 'registered') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                General Examination Instructions
              </p>
              <h1 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {attempt.quiz.title}
              </h1>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-right dark:border-slate-700 dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Candidate</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {participant.name}
                {participant.identifier ? ` (${participant.identifier})` : ''}
              </div>
            </div>
          </div>

          <div className="space-y-6 p-6">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/50">
              <h2 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Please read carefully before starting
              </h2>
              <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {attempt.quiz.instructions ||
                  '1. Your timer starts when you click Start Examination.\n2. Highest correct answers wins; ties are broken by least completion time.\n3. Once submitted, answers cannot be modified.'}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">Timing Rule</div>
                <div className="font-mono-tabular mt-0.5 text-sm font-semibold">
                  {isStopwatch ? 'No Time Limit' : formatSecondsHuman(attempt.quiz.timeLimitSeconds)}
                </div>
              </div>
              <div className="rounded-md border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Questions</div>
                <div className="font-mono-tabular mt-0.5 text-sm font-semibold">{attempt.quiz.questionCount}</div>
              </div>
              <div className="rounded-md border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">Timer Integrity</div>
                <div className="mt-0.5 text-sm font-semibold">Server-Synchronized</div>
              </div>
            </div>

            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 dark:border-slate-800 sm:flex-row sm:justify-between">
              <button
                type="button"
                onClick={handleResetForNewParticipant}
                className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Change Candidate
              </button>
              <button
                type="button"
                onClick={handleStartQuiz}
                className="rounded-md bg-[#1e3a5f] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162d4a]"
              >
                Start Examination
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // STAGE 3: EXAMINATION INTERFACE
  // ==========================================
  if (status === 'in_progress') {
    const totalMs = attempt.quiz.timeLimitSeconds * 1000;
    const activeQuestion = questions[currentIdx];

    const renderOptionButtons = (q) => {
      const visibleKeys = getVisibleOptionKeys(q.options);
      const isBinary = visibleKeys.length === 2;

      return (
        <div className={`mt-5 ${isBinary ? 'grid grid-cols-2 gap-3 sm:max-w-md' : 'space-y-2.5'}`}>
          {visibleKeys.map((key, optIdx) => {
            const isSelected = answers[q.id] === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectOption(q.id, key)}
                className={`flex w-full items-center gap-3 rounded-md border px-4 py-3 text-left transition-colors ${
                  isSelected
                    ? 'border-[#1e3a5f] bg-[#1e3a5f]/5 text-slate-900 ring-1 ring-[#1e3a5f] dark:border-blue-400 dark:bg-blue-950/40 dark:text-slate-100'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/70'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                    isSelected
                      ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white dark:border-blue-400 dark:bg-blue-500'
                      : 'border-slate-400 text-slate-600 dark:border-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isBinary ? '' : key}
                </span>
                <span className="flex-1 text-sm font-medium sm:text-base">
                  {isBinary ? `Output ${q.options[key]}` : q.options[key]}
                </span>
                {!isBinary && (
                  <span className="hidden text-xs text-slate-400 sm:inline">Key {optIdx + 1}</span>
                )}
              </button>
            );
          })}
        </div>
      );
    };

    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Examination Top Bar */}
        <div className="sticky top-[62px] z-30 mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {attempt.quiz.title} &bull; Candidate: <strong className="text-slate-800 dark:text-slate-200">{participant.name}</strong>
            </div>
            <div className="mt-1 flex items-center gap-3">
              <span className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100">
                {answeredCount} of {questions.length} answered
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {saveState === 'saving' ? 'Saving response...' : saveState === 'saved' ? 'Response saved' : ''}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800 sm:w-64">
              <div
                className="h-full bg-[#1e3a5f] transition-all duration-200 dark:bg-blue-500"
                style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasLogicCircuits && (
              <button
                type="button"
                onClick={() => setShowCheatSheet((s) => !s)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                  showCheatSheet
                    ? 'border-[#1e3a5f] bg-[#1e3a5f]/10 text-[#1e3a5f] dark:border-blue-400 dark:text-blue-300'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Gate Reference</span>
              </button>
            )}

            <div className="hidden items-center rounded-md border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950 sm:flex">
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'single'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Single Question
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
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
            />

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800"
            >
              <Send className="h-4 w-4" />
              <span>Submit Exam</span>
            </button>
          </div>
        </div>

        {/* Logic Gate Reference Sheet */}
        {showCheatSheet && (
          <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Logic Gate Truth Reference
              </h3>
              <button
                type="button"
                onClick={() => setShowCheatSheet(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>
            <div className="grid gap-2 text-xs sm:grid-cols-4 lg:grid-cols-7">
              {[
                ['AND', '1 only if all inputs are 1'],
                ['OR', '1 if at least one input is 1'],
                ['NOT', 'Inverts input (0→1, 1→0)'],
                ['XOR', '1 if inputs differ'],
                ['NAND', 'Inverted AND'],
                ['NOR', 'Inverted OR'],
                ['XNOR', '1 if inputs match'],
              ].map(([gate, desc]) => (
                <div
                  key={gate}
                  className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="font-mono-tabular font-semibold text-[#1e3a5f] dark:text-blue-400">{gate}</div>
                  <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {viewMode === 'single' && activeQuestion ? (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Question Panel */}
            <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <span className="font-mono-tabular text-sm font-semibold text-[#1e3a5f] dark:text-blue-400">
                  Question {activeQuestion.index} of {questions.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({ ...prev, [activeQuestion.id]: !prev[activeQuestion.id] }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    flagged[activeQuestion.id]
                      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{flagged[activeQuestion.id] ? 'Marked for Review' : 'Mark for Review'}</span>
                </button>
              </div>

              <div className="space-y-4">
                {activeQuestion.circuitSpec && <CircuitDiagram spec={activeQuestion.circuitSpec} />}
                <h2 className="text-base font-medium leading-relaxed text-slate-900 dark:text-slate-100 sm:text-lg">
                  {activeQuestion.questionText}
                </h2>
              </div>

              {renderOptionButtons(activeQuestion)}

              {answers[activeQuestion.id] && (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Selected answer: <strong>{activeQuestion.options[answers[activeQuestion.id]]}</strong>
                </p>
              )}

              <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 rounded-md bg-[#1e3a5f] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162d4a]"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800"
                  >
                    <Send className="h-4 w-4" />
                    <span>Review &amp; Submit</span>
                  </button>
                )}
              </div>
            </div>

            {/* Question Palette */}
            <aside className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Question Palette</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Select any question number to jump directly.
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
                      className={`font-mono-tabular relative flex h-9 items-center justify-center rounded border text-xs font-medium transition-colors ${
                        isCurrent ? 'ring-2 ring-[#1e3a5f] ring-offset-1 dark:ring-blue-400 dark:ring-offset-slate-900' : ''
                      } ${
                        isAnswered
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                      {isFlagged && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500" />}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded border border-emerald-400 bg-emerald-50 dark:bg-emerald-950" />
                    Answered
                  </span>
                  <span className="font-mono-tabular font-medium">{answeredCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded border border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800" />
                    Not Answered
                  </span>
                  <span className="font-mono-tabular font-medium">{questions.length - answeredCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-amber-500" />
                    Marked for Review
                  </span>
                  <span className="font-mono-tabular font-medium">{flaggedCount}</span>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          /* ALL-TOGETHER VIEW */
          <div className="space-y-4">
            {questions.map((q) => (
              <div
                key={q.id}
                className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="font-mono-tabular text-xs font-semibold text-[#1e3a5f] dark:text-blue-400">
                    Question {q.index} of {questions.length}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {answers[q.id] ? `Selected: ${q.options[answers[q.id]]}` : 'Not answered'}
                  </span>
                </div>
                <div className="space-y-4">
                  {q.circuitSpec && <CircuitDiagram spec={q.circuitSpec} />}
                  <h3 className="text-base font-medium text-slate-900 dark:text-slate-100">{q.questionText}</h3>
                </div>
                {renderOptionButtons(q)}
              </div>
            ))}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="inline-flex items-center gap-2 rounded-md bg-emerald-700 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-800"
              >
                <Send className="h-4 w-4" />
                <span>Submit Examination</span>
              </button>
            </div>
          </div>
        )}

        {/* Confirmation Modal */}
        {showSubmitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
                <HelpCircle className="h-5 w-5 text-[#1e3a5f] dark:text-blue-400" />
                <h3 className="text-lg font-semibold">Confirm Final Submission</h3>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Are you sure you want to submit your examination? Your completion time will be locked on the server and
                answers cannot be changed afterward.
              </p>

              <div className="mt-4 divide-y divide-slate-200 rounded-md border border-slate-200 bg-slate-50 text-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600 dark:text-slate-400">Answered Questions</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {answeredCount}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600 dark:text-slate-400">Marked for Review</span>
                  <span className="font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
                    {flaggedCount}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600 dark:text-slate-400">Unanswered Questions</span>
                  <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                    {questions.length - answeredCount}
                  </span>
                </div>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="flex-1 rounded-md border border-slate-300 bg-white py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Return to Exam
                </button>
                <button
                  type="button"
                  disabled={isSubmittingQuiz}
                  onClick={() => handleFinalSubmit(false)}
                  className="flex-1 rounded-md bg-emerald-700 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isSubmittingQuiz ? 'Submitting...' : 'Submit Final Answers'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // STAGE 4: OFFICIAL RESULTS PAGE
  // ==========================================
  const rankInfo = attempt.rankInfo;
  const isWinner = rankInfo?.isWinner;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {participant.status === 'timed_out' ? 'Time Expired — Auto-Submitted' : 'Official Examination Result'}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {participant.name}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">{attempt.quiz.title}</p>
          </div>

          {rankInfo && (
            <div className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-center dark:border-slate-700 dark:bg-slate-900">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isWinner ? 'Current Rank (1st)' : 'Current Rank'}
              </div>
              <div className="font-mono-tabular text-2xl font-semibold text-[#1e3a5f] dark:text-blue-400">
                #{rankInfo.rank}
                <span className="text-sm font-normal text-slate-500"> / {rankInfo.totalRanked}</span>
              </div>
            </div>
          )}
        </div>

        <div className="p-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Score</div>
              <div className="font-mono-tabular mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {participant.totalScore}
                <span className="text-sm font-normal text-slate-400"> / {participant.maxPossibleScore}</span>
              </div>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="text-xs text-slate-500 dark:text-slate-400">Correct Answers</div>
              <div className="font-mono-tabular mt-1 text-xl font-semibold text-emerald-700 dark:text-emerald-400">
                {participant.correctCount}
                <span className="text-sm font-normal text-slate-400"> / {questions.length}</span>
              </div>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="text-xs text-slate-500 dark:text-slate-400">Completion Time</div>
              <div className="font-mono-tabular mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {formatDurationPrecise(participant.timeTakenMs)}
              </div>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="text-xs text-slate-500 dark:text-slate-400">Longest Streak</div>
              <div className="font-mono-tabular mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {participant.bestStreak}
              </div>
            </div>
          </div>

          {rankInfo?.tieBreakNote && (
            <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
              {rankInfo.tieBreakNote}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onOpenLeaderboard(attempt.quiz.id)}
              className="rounded-md bg-[#1e3a5f] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162d4a]"
            >
              View Official Standings
            </button>
            <button
              type="button"
              onClick={handleResetForNewParticipant}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Register New Candidate</span>
            </button>
            <button
              type="button"
              onClick={onExitToLobby}
              className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              All Examinations
            </button>
          </div>
        </div>
      </div>

      {/* Answer Key Review */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Answer Review</h2>
        {questions.map((q) => {
          const isCorrect = q.isCorrect;
          const visibleKeys = getVisibleOptionKeys(q.options);
          return (
            <div
              key={q.id}
              className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <span className="font-mono-tabular text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Question {q.index}
                </span>
                {isCorrect ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Correct (+{attempt.quiz.marksPerCorrect})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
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

              <p className="whitespace-pre-line text-sm font-medium text-slate-900 dark:text-slate-100">
                {q.questionText}
              </p>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {visibleKeys.map((key) => {
                  const isAnswer = q.correctOption === key;
                  const isChosen = q.selectedOption === key;
                  let style = 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50';
                  if (isAnswer) {
                    style = 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200';
                  } else if (isChosen && !isAnswer) {
                    style = 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200';
                  }

                  return (
                    <div key={key} className={`flex items-center justify-between gap-2 rounded border px-3 py-2 text-sm ${style}`}>
                      <span>
                        <strong className="font-mono-tabular mr-1.5">
                          {visibleKeys.length === 2 ? 'Output' : `${key}.`}
                        </strong>
                        {q.options[key]}
                      </span>
                      {isChosen && <span className="text-xs font-medium opacity-75">Your selection</span>}
                    </div>
                  );
                })}
              </div>

              {q.explanation && (
                <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <strong>Note:</strong> {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
