import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileUp,
  Flame,
  KeyRound,
  Layers,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  Trash2,
  Trophy,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, apiUrl } from '../utils/api';
import {
  formatDateTime,
  formatDateTimeWithSeconds,
  formatDurationPrecise,
  formatMinutesAndSeconds,
  formatMinutesDecimal,
  formatSecondsHuman,
  toLocalDatetimeInput,
} from '../utils/format';
import CircuitDiagram from './CircuitDiagram';

function parseBulkQuestions(raw) {
  const cleaned = String(raw || '')
    .replace(/\[[^\]]+\]\s*\+?\d[\d\s-]+:\s*/g, '\n') // strip WhatsApp timestamps & phone prefixes
    .replace(/\r/g, '');

  // Split blocks before Q1. / Q2) / 1. / ---
  const normalized = cleaned.replace(/(?:^|\n)\s*---\s*(?:\n|$)/g, '\n\n');
  const rawBlocks = normalized
    .split(/\n(?=(?:Q\s*\d+[.)]|\d+[.)])\s)/i)
    .map((b) => b.trim())
    .filter(Boolean);

  const results = [];
  for (const block of rawBlocks) {
    const ansMatch = block.match(/(?:Answer|Ans)\s*[:\-]\s*([A-D])\b/i);
    if (!ansMatch) continue;
    const correctOption = ansMatch[1].toUpperCase();

    const beforeAns = block.slice(0, ansMatch.index).trim();
    // Normalize inline options like "A) ... B) ... C) ... D) ..." onto separate markers
    const optRegex = /(?:^|\s)([A-D])[.)]\s+/g;
    const matches = [...beforeAns.matchAll(optRegex)];
    if (matches.length < 2) continue;

    const firstOptIdx = matches[0].index;
    const questionText = beforeAns
      .slice(0, firstOptIdx)
      .replace(/^(?:Q\s*\d+[.)]\s*|\d+[.)]\s*)/i, '')
      .trim();

    const opts = { A: '', B: '', C: '', D: '' };
    for (let i = 0; i < matches.length; i++) {
      const letter = matches[i][1].toUpperCase();
      const start = matches[i].index + matches[i][0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : beforeAns.length;
      opts[letter] = beforeAns.slice(start, end).trim();
    }

    if (questionText && opts.A && opts.B) {
      results.push({
        questionText,
        optionA: opts.A,
        optionB: opts.B,
        optionC: opts.C,
        optionD: opts.D,
        correctOption,
        explanation: '',
      });
    }
  }
  return results;
}

const EMPTY_QUESTION = {
  questionType: '4opt', // '4opt' | '2opt'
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
    '1. Timer starts automatically when you click Start Exam.\n2. Highest number of correct answers wins; ties are won by least completion time.',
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
  const [activeTab, setActiveTab] = useState('participants');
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
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [importingBulk, setImportingBulk] = useState(false);

  // Participant detail modal + filters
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
    isHashRouting ? `${origin}${basePath}/${query}#!/${subpath.replace(/^\//, '')}`.replace('#!/', '#/') : `${origin}${basePath}${subpath}${query}`;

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
      flash('New exam created!');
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
      flash('Exam settings saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteQuiz() {
    if (!selectedQuizId || !quizDetail) return;
    if (!window.confirm(`Delete "${quizDetail.quiz.title}" and all its questions & results?`)) return;
    try {
      await apiRequest(`/api/admin/quizzes/${encodeURIComponent(selectedQuizId)}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await loadOverview();
      onQuizzesChanged?.();
      flash('Exam deleted.');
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

  async function handleBulkImport(e) {
    e.preventDefault();
    if (!selectedQuizId) return;
    const parsed = parseBulkQuestions(bulkText);
    if (parsed.length === 0) {
      setError('No valid questions detected. Make sure each question has options A–D and "Answer: X".');
      return;
    }
    setError('');
    setImportingBulk(true);
    try {
      const res = await apiRequest(`/api/admin/quizzes/${encodeURIComponent(selectedQuizId)}/questions/bulk`, {
        method: 'POST',
        token: adminToken,
        body: { questions: parsed },
      });
      setShowBulkModal(false);
      setBulkText('');
      await loadQuizDetail(selectedQuizId);
      onQuizzesChanged?.();
      flash(`Imported ${res.addedCount} questions (Total: ${res.totalQuestions}).`);
    } catch (err) {
      setError(err.message);
    } finally {
      setImportingBulk(false);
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
    if (!window.confirm('Remove this participant entry from results?')) return;
    try {
      await apiRequest(`/api/admin/participants/${encodeURIComponent(pid)}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await loadQuizDetail(selectedQuizId);
      onQuizzesChanged?.();
      flash('Participant entry removed.');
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

  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md animate-fade-in px-4 py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-500/25">
            <Shield className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Admin Portal</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Manage exams, stopwatch / timed rules, question banks, and participant rankings.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Admin Passcode
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm font-semibold focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-500">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-xl bg-teal-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-500 disabled:opacity-60"
            >
              {loggingIn ? 'Verifying...' : 'Unlock Admin Portal'}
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
      label: 'Exam Portal Link (For Participants)',
      url: buildPortalUrl('/exam'),
    },
    ...(selectedQuiz
      ? [
          {
            key: 'direct',
            label: `Direct Link (${selectedQuiz.code})`,
            url: buildPortalUrl('/exam', `?code=${encodeURIComponent(selectedQuiz.code)}`),
          },
        ]
      : []),
    {
      key: 'leaderboard',
      label: 'Live Leaderboard Link',
      url: buildPortalUrl('/leaderboard'),
    },
    {
      key: 'admin',
      label: 'Admin Portal Link (For Organizers)',
      url: buildPortalUrl('/admin'),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
            Admin Portal & Exam Studio
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure exams, No-Time-Limit speed mode or countdowns, questions, and inspect live rankings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadOverview(selectedQuizId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateQuiz(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            <span>New Exam</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {/* Shareable Portal Links Card */}
      <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4 dark:bg-indigo-500/10">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          <Link2 className="h-4 w-4" />
          <span>Portal Links</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {portalLinks.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="font-mono-tabular truncate text-xs font-bold text-slate-900 dark:text-white">
                  {item.url}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyLink(item.key, item.url)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === item.key ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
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
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Layers className="h-4 w-4 text-indigo-500" />
            <span>Total Exams</span>
          </div>
          <div className="font-mono-tabular mt-1 text-2xl font-extrabold">{stats.totalQuizzes ?? 0}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Clock className="h-4 w-4 text-emerald-500" />
            <span>Live Exams</span>
          </div>
          <div className="font-mono-tabular mt-1 text-2xl font-extrabold text-emerald-500">
            {stats.liveQuizzes ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="h-4 w-4 text-violet-500" />
            <span>Total Participants</span>
          </div>
          <div className="font-mono-tabular mt-1 text-2xl font-extrabold">{stats.totalParticipants ?? 0}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-amber-500" />
            <span>Completed Runs</span>
          </div>
          <div className="font-mono-tabular mt-1 text-2xl font-extrabold">{stats.completedCount ?? 0}</div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="space-y-2.5 lg:col-span-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Exams ({quizzes.length})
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
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30 dark:bg-indigo-500/15'
                    : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {q.code}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {q.windowStatus}
                  </span>
                </div>
                <div className="mt-1 font-bold text-slate-900 dark:text-white">{q.title}</div>
                <div className="mt-2 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span>{q.questionCount} Qs</span>
                  <span>&bull;</span>
                  <span>{isStopwatch ? 'No Time Limit' : formatSecondsHuman(q.timeLimitSeconds)}</span>
                  <span>&bull;</span>
                  <span>{q.finishedCount} finished</span>
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8">
          {!quizDetail ? (
            <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-800">
              <p className="text-sm text-slate-500">Create or select an exam to manage it.</p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
                  {[
                    { id: 'participants', label: `All Participants (${quizDetail.participants.length})`, icon: Users },
                    { id: 'questions', label: `Questions (${quizDetail.questions.length})`, icon: Layers },
                    { id: 'settings', label: 'Settings & Timer', icon: Settings },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition sm:text-sm ${
                          isActive
                            ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-400'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenLeaderboard(quizDetail.quiz.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  <Trophy className="h-4 w-4 text-amber-500" />
                  <span>Open Live Leaderboard</span>
                </button>
              </div>

              {/* TAB 1: QUESTIONS */}
              {activeTab === 'questions' && (
                <div className="space-y-4 p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white">Question Bank</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Supports 2-option (0/1) and 4-option (A–D) questions &bull; +{quizDetail.quiz.marksPerCorrect} marks each.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowBulkModal(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 text-xs font-bold text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400 sm:text-sm"
                      >
                        <FileUp className="h-4 w-4" />
                        <span>Bulk Import (WhatsApp/Text)</span>
                      </button>
                      <button
                        type="button"
                        onClick={openAddQuestion}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500 sm:text-sm"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Add Question</span>
                      </button>
                    </div>
                  </div>

                  {quizDetail.questions.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-800">
                      No questions added yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {quizDetail.questions.map((q, idx) => {
                        const optKeys = ['A', 'B', ...(q.optionC ? ['C'] : []), ...(q.optionD ? ['D'] : [])];
                        return (
                          <div
                            key={q.id}
                            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1">
                                <div className="font-mono-tabular text-xs font-bold text-indigo-600 dark:text-indigo-400">
                                  Q{idx + 1}
                                </div>
                                {q.circuitSpec && (
                                  <div className="my-2">
                                    <CircuitDiagram spec={q.circuitSpec} answerReveal={q[`option${q.correctOption}`]} />
                                  </div>
                                )}
                                <p className="mt-1 whitespace-pre-line font-semibold text-slate-900 dark:text-white">
                                  {q.questionText}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditQuestion(q)}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuestion(q.id)}
                                  className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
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
                                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${
                                      isCorrect
                                        ? 'border-emerald-500/40 bg-emerald-500/10 font-bold text-emerald-700 dark:text-emerald-300'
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

              {/* TAB 2: PARTICIPANTS & RESULTS */}
              {activeTab === 'participants' && (() => {
                const filteredParticipants = quizDetail.participants.filter((p) => {
                  if (participantFilter !== 'all' && p.status !== participantFilter) return false;
                  if (participantSearch.trim()) {
                    const needle = participantSearch.trim().toLowerCase();
                    const hay = `${p.name} ${p.identifier} ${p.contact} ${p.email || ''} ${p.department} ${p.deviceInfo || ''}`.toLowerCase();
                    if (!hay.includes(needle)) return false;
                  }
                  return true;
                });

                return (
                  <div className="space-y-4 p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900 dark:text-white">
                          Participant Time & Detailed Results ({filteredParticipants.length})
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Click &ldquo;Details&rdquo; on any participant to inspect exact start/finish timestamps and time per question.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Download className="h-4 w-4" />
                        <span>Export Detailed CSV</span>
                      </button>
                    </div>

                    {/* Search & Status Filters */}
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
                            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                              participantFilter === f.id
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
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
                          placeholder="Search name, phone, email, ID, team..."
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>

                    {filteredParticipants.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-800">
                        No matching participants found.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                            <tr>
                              <th className="px-4 py-3">Rank</th>
                              <th className="px-4 py-3">Full Name &amp; Contact</th>
                              <th className="px-4 py-3">Status / Progress</th>
                              <th className="px-4 py-3">Accuracy &amp; Score</th>
                              <th className="px-4 py-3">Completion Time</th>
                              <th className="px-4 py-3">Timestamps (Reg / Start / Finish)</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredParticipants.map((p) => {
                              const liveTimeMs =
                                p.status === 'in_progress' && p.startedAtMs
                                  ? Math.max(0, nowTick - p.startedAtMs)
                                  : p.timeTakenMs;

                              return (
                                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                  <td className="font-mono-tabular px-4 py-3 font-bold">
                                    {p.rank ? (
                                      <span className="inline-flex items-center gap-1">
                                        #{p.rank}
                                        {p.isWinner && <Crown className="h-3.5 w-3.5 text-amber-500" />}
                                      </span>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="font-bold text-slate-900 dark:text-white">{p.name}</div>
                                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                      {p.contact && <span className="font-semibold text-slate-700 dark:text-slate-200">{p.contact}</span>}
                                      {p.email && <span>&bull; {p.email}</span>}
                                      {p.identifier && <span>&bull; ID: {p.identifier}</span>}
                                      {p.department && <span>&bull; {p.department}</span>}
                                    </div>
                                    {p.deviceInfo && (
                                      <div className="mt-0.5 text-[10px] text-slate-400">Device: {p.deviceInfo}</div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                        p.status === 'submitted'
                                          ? 'bg-emerald-500/10 text-emerald-500'
                                          : p.status === 'timed_out'
                                            ? 'bg-amber-500/10 text-amber-500'
                                            : p.status === 'in_progress'
                                              ? 'bg-indigo-500/10 text-indigo-400'
                                              : 'bg-slate-500/10 text-slate-400'
                                      }`}
                                    >
                                      {p.status}
                                    </span>
                                    <div className="font-mono-tabular mt-1 text-[11px] text-slate-400">
                                      {p.answeredCount}/{p.totalQuestions} answered
                                      {p.tabSwitchCount > 0 && (
                                        <span className="ml-1.5 font-bold text-amber-500">
                                          ({p.tabSwitchCount} tab switch)
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="font-mono-tabular px-4 py-3">
                                    {p.status === 'submitted' || p.status === 'timed_out' ? (
                                      <div>
                                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                                          {p.correctCount}/{p.totalQuestions} ({p.accuracyPct}%)
                                        </div>
                                        <div className="text-[11px] text-slate-400">
                                          {p.totalScore} pts &bull; {p.bestStreak} streak
                                        </div>
                                      </div>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="font-mono-tabular px-4 py-3">
                                    <div className="font-bold">
                                      {liveTimeMs != null ? formatMinutesAndSeconds(liveTimeMs) : '—'}
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      {liveTimeMs != null ? formatMinutesDecimal(liveTimeMs) : ''}
                                      {p.avgTimePerQuestionMs != null ? ` • ${formatDurationPrecise(p.avgTimePerQuestionMs)}/Q` : ''}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                                    <div>Reg: {formatDateTimeWithSeconds(p.registeredAt)}</div>
                                    <div>Start: {formatDateTimeWithSeconds(p.startedAtMs)}</div>
                                    <div>Finish: {formatDateTimeWithSeconds(p.submittedAtMs)}</div>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleInspectParticipant(p.id)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-slate-800"
                                        title="View full timing & answer breakdown"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                        <span>Details</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteParticipant(p.id)}
                                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                                        title="Delete entry"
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

              {/* TAB 3: SETTINGS & TIMER */}
              {activeTab === 'settings' && settingsForm && (
                <form onSubmit={handleSaveSettings} className="space-y-4 p-6">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Exam Title</label>
                      <input
                        type="text"
                        required
                        value={settingsForm.title}
                        onChange={(e) => setSettingsForm({ ...settingsForm, title: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Join Code</label>
                      <input
                        type="text"
                        required
                        value={settingsForm.code}
                        onChange={(e) => setSettingsForm({ ...settingsForm, code: e.target.value.toUpperCase() })}
                        className="font-mono-tabular w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Description</label>
                    <textarea
                      rows={2}
                      value={settingsForm.description}
                      onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Instructions</label>
                    <textarea
                      rows={3}
                      value={settingsForm.instructions}
                      onChange={(e) => setSettingsForm({ ...settingsForm, instructions: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Timer Mode</label>
                      <select
                        value={settingsForm.timerMode}
                        onChange={(e) => setSettingsForm({ ...settingsForm, timerMode: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="stopwatch">No Time Limit (Stopwatch — Least Time Wins)</option>
                        <option value="countdown">Fixed Countdown Limit</option>
                      </select>
                    </div>
                    {settingsForm.timerMode === 'countdown' && (
                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                          Time Limit (sec)
                        </label>
                        <input
                          type="number"
                          min={15}
                          max={14400}
                          value={settingsForm.timeLimitSeconds}
                          onChange={(e) => setSettingsForm({ ...settingsForm, timeLimitSeconds: e.target.value })}
                          className="font-mono-tabular w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Marks / Correct</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        value={settingsForm.marksPerCorrect}
                        onChange={(e) => setSettingsForm({ ...settingsForm, marksPerCorrect: e.target.value })}
                        className="font-mono-tabular w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Display Mode</label>
                      <select
                        value={settingsForm.displayMode}
                        onChange={(e) => setSettingsForm({ ...settingsForm, displayMode: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="single">One-by-One</option>
                        <option value="all">All Together</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Status</label>
                      <select
                        value={settingsForm.status}
                        onChange={(e) => setSettingsForm({ ...settingsForm, status: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Competition Start Time
                      </label>
                      <input
                        type="datetime-local"
                        value={settingsForm.startsAt}
                        onChange={(e) => setSettingsForm({ ...settingsForm, startsAt: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Competition End Time
                      </label>
                      <input
                        type="datetime-local"
                        value={settingsForm.endsAt}
                        onChange={(e) => setSettingsForm({ ...settingsForm, endsAt: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={handleDeleteQuiz}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-4 py-2 text-sm font-semibold text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete Exam</span>
                    </button>

                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-500"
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

      {/* CREATE QUIZ MODAL */}
      {showCreateQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-extrabold">Create New Exam</h2>
              <button type="button" onClick={() => setShowCreateQuiz(false)} className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateQuiz} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Title *</label>
                  <input
                    type="text"
                    required
                    value={newQuiz.title}
                    onChange={(e) => setNewQuiz({ ...newQuiz, title: e.target.value })}
                    placeholder="e.g. Logic Finals"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Join Code</label>
                  <input
                    type="text"
                    value={newQuiz.code}
                    onChange={(e) => setNewQuiz({ ...newQuiz, code: e.target.value.toUpperCase() })}
                    placeholder="Auto-generated if blank"
                    className="font-mono-tabular w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Description</label>
                <textarea
                  rows={2}
                  value={newQuiz.description}
                  onChange={(e) => setNewQuiz({ ...newQuiz, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Timer Mode</label>
                  <select
                    value={newQuiz.timerMode}
                    onChange={(e) => setNewQuiz({ ...newQuiz, timerMode: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="stopwatch">No Time Limit (Least Time Wins)</option>
                    <option value="countdown">Fixed Countdown Limit</option>
                  </select>
                </div>
                {newQuiz.timerMode === 'countdown' && (
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Time Limit (sec)</label>
                    <input
                      type="number"
                      min={15}
                      value={newQuiz.timeLimitSeconds || 180}
                      onChange={(e) => setNewQuiz({ ...newQuiz, timeLimitSeconds: e.target.value })}
                      className="font-mono-tabular w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Marks / Correct</label>
                  <input
                    type="number"
                    min={1}
                    value={newQuiz.marksPerCorrect}
                    onChange={(e) => setNewQuiz({ ...newQuiz, marksPerCorrect: e.target.value })}
                    className="font-mono-tabular w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Layout</label>
                  <select
                    value={newQuiz.displayMode}
                    onChange={(e) => setNewQuiz({ ...newQuiz, displayMode: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="single">One-by-One</option>
                    <option value="all">All Together</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateQuiz(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500"
                >
                  Create Exam
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD/EDIT QUESTION MODAL */}
      {showQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-extrabold">{editingQuestionId ? 'Edit Question' : 'Add Question'}</h2>
              <button
                type="button"
                onClick={() => setShowQuestionModal(false)}
                className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuestion} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setQuestionForm({ ...questionForm, questionType: '4opt' })}
                  className={`flex-1 rounded-xl border py-2 text-xs font-bold ${
                    questionForm.questionType === '4opt'
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                      : 'border-slate-200 dark:border-slate-700'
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
                  className={`flex-1 rounded-xl border py-2 text-xs font-bold ${
                    questionForm.questionType === '2opt'
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  2-Option Binary (0 / 1)
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Question Prompt *</label>
                <textarea
                  required
                  rows={3}
                  value={questionForm.questionText}
                  onChange={(e) => setQuestionForm({ ...questionForm, questionText: e.target.value })}
                  placeholder="Enter the question..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {(questionForm.questionType === '2opt' ? ['A', 'B'] : ['A', 'B', 'C', 'D']).map((opt) => (
                  <div key={opt}>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Option {opt} *</label>
                    <input
                      type="text"
                      required
                      value={questionForm[`option${opt}`]}
                      onChange={(e) => setQuestionForm({ ...questionForm, [`option${opt}`]: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase text-slate-500">Correct Option *</label>
                <div className={`grid gap-2 ${questionForm.questionType === '2opt' ? 'grid-cols-2' : 'grid-cols-4'}`}>
                  {(questionForm.questionType === '2opt' ? ['A', 'B'] : ['A', 'B', 'C', 'D']).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setQuestionForm({ ...questionForm, correctOption: opt })}
                      className={`font-mono-tabular rounded-xl border py-2 text-sm font-bold transition ${
                        questionForm.correctOption === opt
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {questionForm.questionType === '2opt' ? `${opt} (${questionForm[`option${opt}`] || opt})` : `Option ${opt}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                  Explanation (shown after submission)
                </label>
                <input
                  type="text"
                  value={questionForm.explanation}
                  onChange={(e) => setQuestionForm({ ...questionForm, explanation: e.target.value })}
                  placeholder="Optional explanation..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQuestionModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500"
                >
                  {editingQuestionId ? 'Update Question' : 'Add Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PARTICIPANT DETAIL MODAL */}
      {(loadingParticipantDetail || selectedParticipantDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Participant Timing & Answer Report
                </span>
                <h2 className="mt-1 text-xl font-extrabold">
                  {selectedParticipantDetail ? selectedParticipantDetail.participant.name : 'Loading...'}
                </h2>
                {selectedParticipantDetail && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {[
                      selectedParticipantDetail.participant.contact && `Phone: ${selectedParticipantDetail.participant.contact}`,
                      selectedParticipantDetail.participant.email && `Email: ${selectedParticipantDetail.participant.email}`,
                      selectedParticipantDetail.participant.identifier && `ID: ${selectedParticipantDetail.participant.identifier}`,
                      selectedParticipantDetail.participant.department && `Team: ${selectedParticipantDetail.participant.department}`,
                    ]
                      .filter(Boolean)
                      .join(' • ') || 'No contact details provided'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedParticipantDetail(null);
                  setLoadingParticipantDetail(false);
                }}
                className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingParticipantDetail || !selectedParticipantDetail ? (
              <div className="h-48 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Rank & Status</div>
                    <div className="font-mono-tabular mt-1 text-base font-bold">
                      {selectedParticipantDetail.participant.rank
                        ? `#${selectedParticipantDetail.participant.rank}${selectedParticipantDetail.participant.isWinner ? ' (WINNER)' : ''}`
                        : selectedParticipantDetail.participant.status}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Total Time</div>
                    <div className="font-mono-tabular mt-1 text-base font-bold text-indigo-600 dark:text-indigo-400">
                      {selectedParticipantDetail.participant.timeTakenMs != null
                        ? `${formatMinutesAndSeconds(selectedParticipantDetail.participant.timeTakenMs)} (${formatMinutesDecimal(selectedParticipantDetail.participant.timeTakenMs)})`
                        : 'In Progress'}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Correct / Wrong</div>
                    <div className="font-mono-tabular mt-1 text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {selectedParticipantDetail.participant.correctCount} / {selectedParticipantDetail.participant.wrongCount}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Streak / Tabs</div>
                    <div className="font-mono-tabular mt-1 text-base font-bold">
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-4 w-4 text-amber-500" />
                        {selectedParticipantDetail.participant.bestStreak}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">
                        ({selectedParticipantDetail.participant.tabSwitchCount} tabs)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">Full Name:</span>{' '}
                    <span className="font-semibold">{selectedParticipantDetail.participant.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Phone Number:</span>{' '}
                    <span className="font-semibold">{selectedParticipantDetail.participant.contact || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Email:</span>{' '}
                    <span className="font-semibold">{selectedParticipantDetail.participant.email || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Roll No / ID:</span>{' '}
                    <span className="font-semibold">{selectedParticipantDetail.participant.identifier || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Department / Team:</span>{' '}
                    <span className="font-semibold">{selectedParticipantDetail.participant.department || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Device:</span>{' '}
                    <span className="font-semibold">{selectedParticipantDetail.participant.deviceInfo || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Registered:</span>{' '}
                    <span className="font-semibold">{formatDateTimeWithSeconds(selectedParticipantDetail.participant.registeredAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Started:</span>{' '}
                    <span className="font-semibold">
                      {formatDateTimeWithSeconds(selectedParticipantDetail.participant.startedAtMs)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Submitted:</span>{' '}
                    <span className="font-semibold">
                      {formatDateTimeWithSeconds(selectedParticipantDetail.participant.submittedAtMs)}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                      <tr>
                        <th className="px-3.5 py-2.5">#</th>
                        <th className="px-3.5 py-2.5">Chosen</th>
                        <th className="px-3.5 py-2.5">Correct</th>
                        <th className="px-3.5 py-2.5">Result</th>
                        <th className="px-3.5 py-2.5">Answered At</th>
                        <th className="px-3.5 py-2.5">Time Spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedParticipantDetail.questionDetails.map((qd) => (
                        <tr key={qd.questionId}>
                          <td className="font-mono-tabular px-3.5 py-2 font-bold">Q{qd.index}</td>
                          <td className="font-mono-tabular px-3.5 py-2 font-bold">
                            {qd.selectedLabel ?? '—'}
                          </td>
                          <td className="font-mono-tabular px-3.5 py-2 font-bold text-emerald-600 dark:text-emerald-400">
                            {qd.correctLabel}
                          </td>
                          <td className="px-3.5 py-2">
                            {qd.selectedOption == null ? (
                              <span className="text-slate-400">Skipped</span>
                            ) : qd.isCorrect ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Correct
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-rose-500">
                                <XCircle className="h-3.5 w-3.5" />
                                Wrong
                              </span>
                            )}
                          </td>
                          <td className="font-mono-tabular px-3.5 py-2 text-slate-500">
                            {qd.elapsedFromStartMs != null ? `+${formatDurationPrecise(qd.elapsedFromStartMs)}` : '—'}
                          </td>
                          <td className="font-mono-tabular px-3.5 py-2 font-semibold">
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

      {/* BULK IMPORT MODAL */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-extrabold">Bulk Import Questions (WhatsApp / Text)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Paste multiple-choice questions directly from WhatsApp or documents (`Q1. ... A) ... B) ... C) ... D) ... Answer: B`).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="space-y-4">
              <textarea
                rows={12}
                required
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Q1. Example question?\nA) First option\nB) Second option\nC) Third option\nD) Fourth option\nAnswer: B) Second option'}
                className="font-mono-tabular w-full rounded-2xl border border-slate-300 bg-slate-50 p-4 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  Detected {parseBulkQuestions(bulkText).length} valid question(s) ready to import
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkModal(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold dark:border-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={importingBulk || parseBulkQuestions(bulkText).length === 0}
                    className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {importingBulk
                      ? 'Importing...'
                      : `Import ${parseBulkQuestions(bulkText).length} Question(s)`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
