import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, apiUrl } from '../utils/api';
import { formatDateTime, formatDurationPrecise, formatSecondsHuman, toLocalDatetimeInput } from '../utils/format';
import CircuitDiagram from './CircuitDiagram';

const EMPTY_QUESTION = {
  questionType: '4opt',
  questionText: '',
  optionA: '',
  optionB: '',
  optionC: '',
  optionD: '',
  correctOption: 'A',
  explanation: '',
};

const EMPTY_QUIZ = {
  title: '',
  code: '',
  description: '',
  instructions:
    '1. Timer starts automatically when you click Start Examination.\n2. Highest number of correct answers wins; ties are won by least completion time.',
  timerMode: 'stopwatch',
  timeLimitSeconds: 0,
  marksPerCorrect: 1,
  negativeMarks: 0,
  displayMode: 'single',
  startsAt: '',
  endsAt: '',
  status: 'published',
};

export default function AdminDashboard({ onQuizzesChanged, onOpenLeaderboard }) {
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('sscs_admin_token') || '');
  const [pin, setPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [overview, setOverview] = useState(null);
  const [selectedQuizId, setSelectedQuizId] = useState(null);
  const [quizDetail, setQuizDetail] = useState(null);
  const [activeTab, setActiveTab] = useState('questions');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const [showCreateQuiz, setShowCreateQuiz] = useState(false);
  const [newQuiz, setNewQuiz] = useState(EMPTY_QUIZ);
  const [settingsForm, setSettingsForm] = useState(null);

  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState(null);
  const [questionForm, setQuestionForm] = useState(EMPTY_QUESTION);

  const [participantFilter, setParticipantFilter] = useState('all');
  const [participantSearch, setParticipantSearch] = useState('');
  const [selectedParticipantDetail, setSelectedParticipantDetail] = useState(null);
  const [loadingParticipantDetail, setLoadingParticipantDetail] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  const isHashRouting = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
  const buildPortalUrl = (subpath, query = '') =>
    isHashRouting
      ? `${origin}${basePath}/${query}#!/${subpath.replace(/^\//, '')}`.replace('#!/', '#/')
      : `${origin}${basePath}${subpath}${query}`;

  function copyLink(key, url) {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2000);
  }

  async function loadOverview(preferredQuizId = null) {
    if (!adminToken) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/admin/overview', { token: adminToken });
      setOverview(data);
      const targetId =
        preferredQuizId ||
        (data.quizzes.some((q) => q.id === selectedQuizId) ? selectedQuizId : data.quizzes[0]?.id || null);
      setSelectedQuizId(targetId);
      if (targetId) {
        await loadQuizDetail(targetId);
      } else {
        setQuizDetail(null);
      }
    } catch (err) {
      if (err.status === 401) {
        handleLogout();
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadQuizDetail(quizId) {
    if (!adminToken || !quizId) return;
    try {
      const data = await apiRequest(`/api/admin/quizzes/${encodeURIComponent(quizId)}`, {
        token: adminToken,
      });
      setQuizDetail(data);
      setSettingsForm({
        title: data.quiz.title,
        code: data.quiz.code,
        description: data.quiz.description,
        instructions: data.quiz.instructions,
        timerMode: data.quiz.timerMode || (data.quiz.timeLimitSeconds > 0 ? 'countdown' : 'stopwatch'),
        timeLimitSeconds: data.quiz.timeLimitSeconds || 180,
        marksPerCorrect: data.quiz.marksPerCorrect,
        negativeMarks: data.quiz.negativeMarks,
        displayMode: data.quiz.displayMode,
        startsAt: toLocalDatetimeInput(data.quiz.startsAt),
        endsAt: toLocalDatetimeInput(data.quiz.endsAt),
        status: data.quiz.status,
      });
    } catch (err) {
      if (err.status === 401) handleLogout();
      else setError(err.message);
    }
  }

  useEffect(() => {
    if (adminToken) {
      loadOverview();
    }
  }, [adminToken]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    setLoggingIn(true);
    try {
      const data = await apiRequest('/api/admin/login', {
        method: 'POST',
        body: { pin },
      });
      sessionStorage.setItem('sscs_admin_token', data.token);
      setAdminToken(data.token);
      setPin('');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setLoggingIn(false);
    }
  }

  function handleLogout() {
    sessionStorage.removeItem('sscs_admin_token');
    setAdminToken('');
    setOverview(null);
    setQuizDetail(null);
  }

  function flash(msg) {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  }

  async function handleCreateQuiz(e) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...newQuiz,
        timerMode: newQuiz.timerMode,
        timeLimitSeconds: newQuiz.timerMode === 'stopwatch' ? 0 : Number(newQuiz.timeLimitSeconds) || 180,
        marksPerCorrect: Number(newQuiz.marksPerCorrect) || 1,
        negativeMarks: Number(newQuiz.negativeMarks) || 0,
        startsAt: newQuiz.startsAt ? new Date(newQuiz.startsAt).toISOString() : null,
        endsAt: newQuiz.endsAt ? new Date(newQuiz.endsAt).toISOString() : null,
      };
      const res = await apiRequest('/api/admin/quizzes', {
        method: 'POST',
        token: adminToken,
        body: payload,
      });
      setShowCreateQuiz(false);
      setNewQuiz(EMPTY_QUIZ);
      await loadOverview(res.quiz.id);
      onQuizzesChanged?.();
      flash('Examination created.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    if (!selectedQuizId || !settingsForm) return;
    setError('');
    try {
      await apiRequest(`/api/admin/quizzes/${encodeURIComponent(selectedQuizId)}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          ...settingsForm,
          timerMode: settingsForm.timerMode,
          timeLimitSeconds: settingsForm.timerMode === 'stopwatch' ? 0 : Number(settingsForm.timeLimitSeconds) || 180,
          marksPerCorrect: Number(settingsForm.marksPerCorrect) || 1,
          negativeMarks: Number(settingsForm.negativeMarks) || 0,
          startsAt: settingsForm.startsAt ? new Date(settingsForm.startsAt).toISOString() : null,
          endsAt: settingsForm.endsAt ? new Date(settingsForm.endsAt).toISOString() : null,
        },
      });
      await loadOverview(selectedQuizId);
      onQuizzesChanged?.();
      flash('Examination settings saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteQuiz() {
    if (!selectedQuizId || !quizDetail) return;
    if (!window.confirm(`Delete "${quizDetail.quiz.title}" and all its questions and candidate records?`)) return;
    try {
      await apiRequest(`/api/admin/quizzes/${encodeURIComponent(selectedQuizId)}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await loadOverview();
      onQuizzesChanged?.();
      flash('Examination deleted.');
    } catch (err) {
      setError(err.message);
    }
  }

  function openAddQuestion() {
    setEditingQuestionId(null);
    setQuestionForm(EMPTY_QUESTION);
    setShowQuestionModal(true);
  }

  function openEditQuestion(q) {
    const isTwoOpt = !q.optionC && !q.optionD;
    setEditingQuestionId(q.id);
    setQuestionForm({
      questionType: isTwoOpt ? '2opt' : '4opt',
      questionText: q.questionText,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC || '',
      optionD: q.optionD || '',
      correctOption: q.correctOption,
      explanation: q.explanation || '',
    });
    setShowQuestionModal(true);
  }

  async function handleSaveQuestion(e) {
    e.preventDefault();
    if (!selectedQuizId) return;
    setError('');
    const body = {
      questionText: questionForm.questionText,
      optionA: questionForm.optionA,
      optionB: questionForm.optionB,
      optionC: questionForm.questionType === '2opt' ? '' : questionForm.optionC,
      optionD: questionForm.questionType === '2opt' ? '' : questionForm.optionD,
      correctOption:
        questionForm.questionType === '2opt' && !['A', 'B'].includes(questionForm.correctOption)
          ? 'A'
          : questionForm.correctOption,
      explanation: questionForm.explanation,
    };

    try {
      if (editingQuestionId) {
        await apiRequest(`/api/admin/questions/${encodeURIComponent(editingQuestionId)}`, {
          method: 'PUT',
          token: adminToken,
          body,
        });
        flash('Question updated.');
      } else {
        await apiRequest(`/api/admin/quizzes/${encodeURIComponent(selectedQuizId)}/questions`, {
          method: 'POST',
          token: adminToken,
          body,
        });
        flash('Question added.');
      }
      setShowQuestionModal(false);
      await loadQuizDetail(selectedQuizId);
      onQuizzesChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteQuestion(qid) {
    if (!window.confirm('Delete this question?')) return;
    try {
      await apiRequest(`/api/admin/questions/${encodeURIComponent(qid)}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await loadQuizDetail(selectedQuizId);
      onQuizzesChanged?.();
      flash('Question deleted.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteParticipant(pid) {
    if (!window.confirm('Remove this candidate entry from results?')) return;
    try {
      await apiRequest(`/api/admin/participants/${encodeURIComponent(pid)}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await loadQuizDetail(selectedQuizId);
      onQuizzesChanged?.();
      flash('Candidate entry removed.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleInspectParticipant(pid) {
    setLoadingParticipantDetail(true);
    setSelectedParticipantDetail(null);
    try {
      const data = await apiRequest(`/api/admin/participants/${encodeURIComponent(pid)}`, {
        token: adminToken,
      });
      setSelectedParticipantDetail(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingParticipantDetail(false);
    }
  }

  async function handleExportCsv() {
    if (!selectedQuizId) return;
    try {
      const res = await fetch(apiUrl(`/api/admin/quizzes/${encodeURIComponent(selectedQuizId)}/export`), {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Failed to export CSV');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `results-${quizDetail?.quiz?.code || selectedQuizId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  // ==========================================
  // ADMIN SIGN-IN
  // ==========================================
  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-lg border border-slate-200 bg-white p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#1e3a5f] text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Administrator Sign In</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">SSCS Examination Administration</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Administrator Password
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-md bg-[#1e3a5f] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162d4a] disabled:opacity-60"
            >
              {loggingIn ? 'Verifying...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const stats = overview?.stats || {};
  const quizzes = overview?.quizzes || [];
  const selectedQuiz = quizDetail?.quiz;

  const portalLinks = [
    {
      key: 'exam',
      label: 'Exam Portal Link (Candidates)',
      url: buildPortalUrl('/exam'),
    },
    ...(selectedQuiz
      ? [
          {
            key: 'direct',
            label: `Direct Exam Link (${selectedQuiz.code})`,
            url: buildPortalUrl('/exam', `?code=${encodeURIComponent(selectedQuiz.code)}`),
          },
        ]
      : []),
    {
      key: 'leaderboard',
      label: 'Standings & Results Link',
      url: buildPortalUrl('/leaderboard'),
    },
    {
      key: 'admin',
      label: 'Admin Portal Link',
      url: buildPortalUrl('/admin'),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Examination Administration
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Configure examinations, question banks, timing rules, and inspect candidate records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadOverview(selectedQuizId)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 sm:text-sm"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateQuiz(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1e3a5f] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162d4a] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>New Examination</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 sm:text-sm"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Shareable Portal Links */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Portal Links
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {portalLinks.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="font-mono-tabular truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                  {item.url}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyLink(item.key, item.url)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {copiedKey === item.key ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  title="Open in new tab"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Examinations</div>
          <div className="font-mono-tabular mt-1 text-2xl font-semibold">{stats.totalQuizzes ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Open Now</div>
          <div className="font-mono-tabular mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {stats.liveQuizzes ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Registered Candidates</div>
          <div className="font-mono-tabular mt-1 text-2xl font-semibold">{stats.totalParticipants ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Completed Submissions</div>
          <div className="font-mono-tabular mt-1 text-2xl font-semibold">{stats.completedCount ?? 0}</div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="space-y-2.5 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Examinations ({quizzes.length})
          </h2>
          {quizzes.map((q) => {
            const active = q.id === selectedQuizId;
            const isStopwatch = q.timerMode === 'stopwatch' || !q.timeLimitSeconds;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  setSelectedQuizId(q.id);
                  loadQuizDetail(q.id);
                }}
                className={`w-full rounded-lg border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#1e3a5f] bg-[#1e3a5f]/5 dark:border-blue-400 dark:bg-slate-900'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-[#1e3a5f] dark:text-blue-400">
                    {q.code}
                  </span>
                  <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {q.windowStatus}
                  </span>
                </div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{q.title}</div>
                <div className="mt-1.5 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>{q.questionCount} questions</span>
                  <span>&bull;</span>
                  <span>{isStopwatch ? 'No Time Limit' : formatSecondsHuman(q.timeLimitSeconds)}</span>
                  <span>&bull;</span>
                  <span>{q.finishedCount} submitted</span>
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8">
          {!quizDetail ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Select an examination to manage.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center gap-1">
                  {[
                    { id: 'questions', label: `Questions (${quizDetail.questions.length})` },
                    { id: 'participants', label: `Candidate Results (${quizDetail.participants.length})` },
                    { id: 'settings', label: 'Settings & Timing' },
                  ].map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                          isActive
                            ? 'bg-white text-[#1e3a5f] shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenLeaderboard(quizDetail.quiz.id)}
                  className="text-xs font-medium text-[#1e3a5f] hover:underline dark:text-blue-400"
                >
                  View Standings &rarr;
                </button>
              </div>

              {/* TAB 1: QUESTIONS */}
              {activeTab === 'questions' && (
                <div className="space-y-4 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-slate-100">Question Bank</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Supports 2-option (0/1) and 4-option (A–D) questions &bull; +{quizDetail.quiz.marksPerCorrect} marks each.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openAddQuestion}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#1e3a5f] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162d4a] sm:text-sm"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add Question</span>
                    </button>
                  </div>

                  {quizDetail.questions.length === 0 ? (
                    <div className="rounded-md border border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800">
                      No questions added yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {quizDetail.questions.map((q, idx) => {
                        const optKeys = ['A', 'B', ...(q.optionC ? ['C'] : []), ...(q.optionD ? ['D'] : [])];
                        return (
                          <div
                            key={q.id}
                            className="rounded-md border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1">
                                <div className="font-mono-tabular text-xs font-semibold text-slate-500 dark:text-slate-400">
                                  Question {idx + 1}
                                </div>
                                {q.circuitSpec && (
                                  <div className="my-2">
                                    <CircuitDiagram spec={q.circuitSpec} answerReveal={q[`option${q.correctOption}`]} />
                                  </div>
                                )}
                                <p className="mt-1 whitespace-pre-line text-sm font-medium text-slate-900 dark:text-slate-100">
                                  {q.questionText}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditQuestion(q)}
                                  className="rounded p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                                  title="Edit question"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuestion(q.id)}
                                  className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                  title="Delete question"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                              {optKeys.map((opt) => {
                                const text = q[`option${opt}`];
                                const isCorrect = q.correctOption === opt;
                                return (
                                  <div
                                    key={opt}
                                    className={`flex items-center gap-2 rounded border px-3 py-1.5 ${
                                      isCorrect
                                        ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                                    }`}
                                  >
                                    <span className="font-mono-tabular">{opt}.</span>
                                    <span className="flex-1">{text}</span>
                                    {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: CANDIDATE RESULTS */}
              {activeTab === 'participants' && (() => {
                const filteredParticipants = quizDetail.participants.filter((p) => {
                  if (participantFilter !== 'all' && p.status !== participantFilter) return false;
                  if (participantSearch.trim()) {
                    const needle = participantSearch.trim().toLowerCase();
                    const hay = `${p.name} ${p.identifier} ${p.contact} ${p.department}`.toLowerCase();
                    if (!hay.includes(needle)) return false;
                  }
                  return true;
                });

                return (
                  <div className="space-y-4 p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                          Candidate Timing &amp; Detailed Results ({filteredParticipants.length})
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Select &ldquo;Details&rdquo; to inspect exact timestamps and per-question completion time.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Download className="h-4 w-4" />
                        <span>Export CSV</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { id: 'all', label: 'All' },
                          { id: 'submitted', label: 'Submitted' },
                          { id: 'in_progress', label: 'In Progress' },
                          { id: 'registered', label: 'Registered' },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setParticipantFilter(f.id)}
                            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                              participantFilter === f.id
                                ? 'bg-[#1e3a5f] text-white'
                                : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      <div className="relative w-full sm:w-64">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={participantSearch}
                          onChange={(e) => setParticipantSearch(e.target.value)}
                          placeholder="Search name, ID, dept, contact..."
                          className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>

                    {filteredParticipants.length === 0 ? (
                      <div className="rounded-md border border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800">
                        No matching candidate records found.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                            <tr>
                              <th className="px-4 py-3">Rank</th>
                              <th className="px-4 py-3">Candidate</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Accuracy / Score</th>
                              <th className="px-4 py-3">Time &amp; Pace</th>
                              <th className="px-4 py-3">Timestamps</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {filteredParticipants.map((p) => {
                              const liveTimeMs =
                                p.status === 'in_progress' && p.startedAtMs
                                  ? Math.max(0, nowTick - p.startedAtMs)
                                  : p.timeTakenMs;

                              return (
                                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                  <td className="font-mono-tabular px-4 py-3 font-semibold">
                                    {p.rank ? `#${p.rank}${p.isWinner ? ' (1st)' : ''}` : '—'}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                                      {p.identifier && <span>ID: {p.identifier}</span>}
                                      {p.department && <span>&bull; {p.department}</span>}
                                      {p.contact && <span>&bull; {p.contact}</span>}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                      {p.status}
                                    </span>
                                    <div className="font-mono-tabular mt-1 text-[11px] text-slate-500">
                                      {p.answeredCount}/{p.totalQuestions} answered
                                      {p.tabSwitchCount > 0 && (
                                        <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-400">
                                          ({p.tabSwitchCount} tab switch)
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="font-mono-tabular px-4 py-3">
                                    {p.status === 'submitted' || p.status === 'timed_out' ? (
                                      <div>
                                        <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                                          {p.correctCount}/{p.totalQuestions} ({p.accuracyPct}%)
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                          {p.totalScore} pts &bull; {p.bestStreak} streak
                                        </div>
                                      </div>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="font-mono-tabular px-4 py-3">
                                    <div className="font-semibold">
                                      {liveTimeMs != null ? formatDurationPrecise(liveTimeMs) : '—'}
                                    </div>
                                    {p.avgTimePerQuestionMs != null && (
                                      <div className="text-[11px] text-slate-500">
                                        {formatDurationPrecise(p.avgTimePerQuestionMs)} / Q
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                                    <div>Start: {p.startedAtMs ? formatDateTime(new Date(p.startedAtMs).toISOString()) : '—'}</div>
                                    <div>End: {p.submittedAtMs ? formatDateTime(new Date(p.submittedAtMs).toISOString()) : '—'}</div>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleInspectParticipant(p.id)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#1e3a5f] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                        <span>Details</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteParticipant(p.id)}
                                        className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                        title="Delete record"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 3: SETTINGS & TIMING */}
              {activeTab === 'settings' && settingsForm && (
                <form onSubmit={handleSaveSettings} className="space-y-4 p-6">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Exam Title</label>
                      <input
                        type="text"
                        required
                        value={settingsForm.title}
                        onChange={(e) => setSettingsForm({ ...settingsForm, title: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Exam Code</label>
                      <input
                        type="text"
                        required
                        value={settingsForm.code}
                        onChange={(e) => setSettingsForm({ ...settingsForm, code: e.target.value.toUpperCase() })}
                        className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Description</label>
                    <textarea
                      rows={2}
                      value={settingsForm.description}
                      onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Instructions</label>
                    <textarea
                      rows={3}
                      value={settingsForm.instructions}
                      onChange={(e) => setSettingsForm({ ...settingsForm, instructions: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Timer Mode</label>
                      <select
                        value={settingsForm.timerMode}
                        onChange={(e) => setSettingsForm({ ...settingsForm, timerMode: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="stopwatch">No Time Limit (Least Time Wins)</option>
                        <option value="countdown">Fixed Countdown Limit</option>
                      </select>
                    </div>
                    {settingsForm.timerMode === 'countdown' && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                          Time Limit (seconds)
                        </label>
                        <input
                          type="number"
                          min={15}
                          max={14400}
                          value={settingsForm.timeLimitSeconds}
                          onChange={(e) => setSettingsForm({ ...settingsForm, timeLimitSeconds: e.target.value })}
                          className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Marks / Correct</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        value={settingsForm.marksPerCorrect}
                        onChange={(e) => setSettingsForm({ ...settingsForm, marksPerCorrect: e.target.value })}
                        className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Layout Mode</label>
                      <select
                        value={settingsForm.displayMode}
                        onChange={(e) => setSettingsForm({ ...settingsForm, displayMode: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="single">Single Question</option>
                        <option value="all">All Questions</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Status</label>
                      <select
                        value={settingsForm.status}
                        onChange={(e) => setSettingsForm({ ...settingsForm, status: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                        Start Window
                      </label>
                      <input
                        type="datetime-local"
                        value={settingsForm.startsAt}
                        onChange={(e) => setSettingsForm({ ...settingsForm, startsAt: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                        End Window
                      </label>
                      <input
                        type="datetime-local"
                        value={settingsForm.endsAt}
                        onChange={(e) => setSettingsForm({ ...settingsForm, endsAt: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={handleDeleteQuiz}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-200 px-3.5 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete Examination</span>
                    </button>

                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#1e3a5f] px-5 py-2 text-sm font-medium text-white hover:bg-[#162d4a]"
                    >
                      <Save className="h-4 w-4" />
                      <span>Save Changes</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      </div>

      {/* CREATE EXAM MODAL */}
      {showCreateQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="text-lg font-semibold">Create New Examination</h2>
              <button type="button" onClick={() => setShowCreateQuiz(false)} className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateQuiz} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Title *</label>
                  <input
                    type="text"
                    required
                    value={newQuiz.title}
                    onChange={(e) => setNewQuiz({ ...newQuiz, title: e.target.value })}
                    placeholder="e.g. Digital Logic Final"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Exam Code</label>
                  <input
                    type="text"
                    value={newQuiz.code}
                    onChange={(e) => setNewQuiz({ ...newQuiz, code: e.target.value.toUpperCase() })}
                    placeholder="Auto-generated if blank"
                    className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Description</label>
                <textarea
                  rows={2}
                  value={newQuiz.description}
                  onChange={(e) => setNewQuiz({ ...newQuiz, description: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Timer Mode</label>
                  <select
                    value={newQuiz.timerMode}
                    onChange={(e) => setNewQuiz({ ...newQuiz, timerMode: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="stopwatch">No Time Limit (Least Time Wins)</option>
                    <option value="countdown">Fixed Countdown Limit</option>
                  </select>
                </div>
                {newQuiz.timerMode === 'countdown' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Time Limit (sec)</label>
                    <input
                      type="number"
                      min={15}
                      value={newQuiz.timeLimitSeconds || 180}
                      onChange={(e) => setNewQuiz({ ...newQuiz, timeLimitSeconds: e.target.value })}
                      className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Marks / Correct</label>
                  <input
                    type="number"
                    min={1}
                    value={newQuiz.marksPerCorrect}
                    onChange={(e) => setNewQuiz({ ...newQuiz, marksPerCorrect: e.target.value })}
                    className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Layout</label>
                  <select
                    value={newQuiz.displayMode}
                    onChange={(e) => setNewQuiz({ ...newQuiz, displayMode: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="single">Single Question</option>
                    <option value="all">All Questions</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateQuiz(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1e3a5f] px-5 py-2 text-sm font-medium text-white hover:bg-[#162d4a]"
                >
                  Create Examination
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD/EDIT QUESTION MODAL */}
      {showQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="text-lg font-semibold">{editingQuestionId ? 'Edit Question' : 'Add Question'}</h2>
              <button
                type="button"
                onClick={() => setShowQuestionModal(false)}
                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuestion} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setQuestionForm({ ...questionForm, questionType: '4opt' })}
                  className={`flex-1 rounded-md border py-2 text-xs font-medium ${
                    questionForm.questionType === '4opt'
                      ? 'border-[#1e3a5f] bg-[#1e3a5f]/10 text-[#1e3a5f] dark:border-blue-400 dark:text-blue-300'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  4-Option MCQ (A–D)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setQuestionForm({
                      ...questionForm,
                      questionType: '2opt',
                      optionA: questionForm.optionA || '0',
                      optionB: questionForm.optionB || '1',
                      correctOption: ['A', 'B'].includes(questionForm.correctOption) ? questionForm.correctOption : 'A',
                    })
                  }
                  className={`flex-1 rounded-md border py-2 text-xs font-medium ${
                    questionForm.questionType === '2opt'
                      ? 'border-[#1e3a5f] bg-[#1e3a5f]/10 text-[#1e3a5f] dark:border-blue-400 dark:text-blue-300'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  2-Option Binary (0 / 1)
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Question Text *</label>
                <textarea
                  required
                  rows={3}
                  value={questionForm.questionText}
                  onChange={(e) => setQuestionForm({ ...questionForm, questionText: e.target.value })}
                  placeholder="Enter the question..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {(questionForm.questionType === '2opt' ? ['A', 'B'] : ['A', 'B', 'C', 'D']).map((opt) => (
                  <div key={opt}>
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Option {opt} *</label>
                    <input
                      type="text"
                      required
                      value={questionForm[`option${opt}`]}
                      onChange={(e) => setQuestionForm({ ...questionForm, [`option${opt}`]: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">Correct Answer *</label>
                <div className={`grid gap-2 ${questionForm.questionType === '2opt' ? 'grid-cols-2' : 'grid-cols-4'}`}>
                  {(questionForm.questionType === '2opt' ? ['A', 'B'] : ['A', 'B', 'C', 'D']).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setQuestionForm({ ...questionForm, correctOption: opt })}
                      className={`font-mono-tabular rounded-md border py-2 text-sm font-medium transition-colors ${
                        questionForm.correctOption === opt
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {questionForm.questionType === '2opt' ? `${opt} (${questionForm[`option${opt}`] || opt})` : `Option ${opt}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                  Explanation (shown after submission)
                </label>
                <input
                  type="text"
                  value={questionForm.explanation}
                  onChange={(e) => setQuestionForm({ ...questionForm, explanation: e.target.value })}
                  placeholder="Optional explanation..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQuestionModal(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1e3a5f] px-5 py-2 text-sm font-medium text-white hover:bg-[#162d4a]"
                >
                  {editingQuestionId ? 'Update Question' : 'Add Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANDIDATE DETAIL MODAL */}
      {(loadingParticipantDetail || selectedParticipantDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Candidate Timing &amp; Response Report
                </span>
                <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {selectedParticipantDetail ? selectedParticipantDetail.participant.name : 'Loading...'}
                </h2>
                {selectedParticipantDetail && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {[
                      selectedParticipantDetail.participant.identifier && `ID: ${selectedParticipantDetail.participant.identifier}`,
                      selectedParticipantDetail.participant.department,
                      selectedParticipantDetail.participant.contact,
                    ]
                      .filter(Boolean)
                      .join(' • ') || 'No optional details provided'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedParticipantDetail(null);
                  setLoadingParticipantDetail(false);
                }}
                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingParticipantDetail || !selectedParticipantDetail ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading candidate report...</div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Rank &amp; Status</div>
                    <div className="font-mono-tabular mt-1 text-base font-semibold">
                      {selectedParticipantDetail.participant.rank
                        ? `#${selectedParticipantDetail.participant.rank}${selectedParticipantDetail.participant.isWinner ? ' (1st)' : ''}`
                        : selectedParticipantDetail.participant.status}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Total Time</div>
                    <div className="font-mono-tabular mt-1 text-base font-semibold">
                      {selectedParticipantDetail.participant.timeTakenMs != null
                        ? formatDurationPrecise(selectedParticipantDetail.participant.timeTakenMs)
                        : 'In Progress'}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Correct / Wrong</div>
                    <div className="font-mono-tabular mt-1 text-base font-semibold">
                      {selectedParticipantDetail.participant.correctCount} / {selectedParticipantDetail.participant.wrongCount}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Streak / Tab Switches</div>
                    <div className="font-mono-tabular mt-1 text-base font-semibold">
                      {selectedParticipantDetail.participant.bestStreak} / {selectedParticipantDetail.participant.tabSwitchCount}
                    </div>
                  </div>
                </div>

                <div className="grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">Registered:</span>{' '}
                    <span className="font-medium">{formatDateTime(selectedParticipantDetail.participant.registeredAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Started:</span>{' '}
                    <span className="font-medium">
                      {selectedParticipantDetail.participant.startedAtMs
                        ? formatDateTime(new Date(selectedParticipantDetail.participant.startedAtMs).toISOString())
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Submitted:</span>{' '}
                    <span className="font-medium">
                      {selectedParticipantDetail.participant.submittedAtMs
                        ? formatDateTime(new Date(selectedParticipantDetail.participant.submittedAtMs).toISOString())
                        : '—'}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-3.5 py-2.5">#</th>
                        <th className="px-3.5 py-2.5">Chosen</th>
                        <th className="px-3.5 py-2.5">Correct</th>
                        <th className="px-3.5 py-2.5">Result</th>
                        <th className="px-3.5 py-2.5">Answered At</th>
                        <th className="px-3.5 py-2.5">Time Spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {selectedParticipantDetail.questionDetails.map((qd) => (
                        <tr key={qd.questionId}>
                          <td className="font-mono-tabular px-3.5 py-2 font-semibold">Q{qd.index}</td>
                          <td className="font-mono-tabular px-3.5 py-2 font-semibold">
                            {qd.selectedLabel ?? '—'}
                          </td>
                          <td className="font-mono-tabular px-3.5 py-2 font-semibold text-emerald-700 dark:text-emerald-400">
                            {qd.correctLabel}
                          </td>
                          <td className="px-3.5 py-2">
                            {qd.selectedOption == null ? (
                              <span className="text-slate-400">Skipped</span>
                            ) : qd.isCorrect ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Correct
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                                <XCircle className="h-3.5 w-3.5" />
                                Incorrect
                              </span>
                            )}
                          </td>
                          <td className="font-mono-tabular px-3.5 py-2 text-slate-500">
                            {qd.elapsedFromStartMs != null ? `+${formatDurationPrecise(qd.elapsedFromStartMs)}` : '—'}
                          </td>
                          <td className="font-mono-tabular px-3.5 py-2 font-medium">
                            {qd.deltaMs != null ? formatDurationPrecise(qd.deltaMs) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
