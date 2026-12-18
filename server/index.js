import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { db, seedIfEmpty } from './db.js';
import { ADMIN_PIN, createAdminToken, requireAdmin } from './auth.js';
import {
  computeLeaderboard,
  evaluateParticipantAttempt,
  getQuizWindowStatus,
  sweepExpiredAttempts,
} from './scoring.js';
import {
  addLeaderboardSubscriber,
  broadcastLeaderboard,
  removeLeaderboardSubscriber,
} from './sse.js';

seedIfEmpty();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

function sanitizeQuizForPublic(quiz) {
  const qCount = db.prepare('SELECT COUNT(*) AS count FROM questions WHERE quiz_id = ?').get(quiz.id)?.count ?? 0;
  const pCount = db.prepare('SELECT COUNT(*) AS count FROM participants WHERE quiz_id = ?').get(quiz.id)?.count ?? 0;
  const finishedCount =
    db
      .prepare("SELECT COUNT(*) AS count FROM participants WHERE quiz_id = ? AND status IN ('submitted', 'timed_out')")
      .get(quiz.id)?.count ?? 0;

  return {
    id: quiz.id,
    code: quiz.code,
    title: quiz.title,
    description: quiz.description,
    instructions: quiz.instructions,
    timerMode: quiz.timer_mode || (quiz.time_limit_seconds > 0 ? 'countdown' : 'stopwatch'),
    timeLimitSeconds: quiz.time_limit_seconds,
    marksPerCorrect: quiz.marks_per_correct,
    negativeMarks: quiz.negative_marks,
    displayMode: quiz.display_mode,
    startsAt: quiz.starts_at,
    endsAt: quiz.ends_at,
    status: quiz.status,
    windowStatus: getQuizWindowStatus(quiz),
    questionCount: qCount,
    participantCount: pCount,
    finishedCount,
    createdAt: quiz.created_at,
    updatedAt: quiz.updated_at,
  };
}

function parseCircuitSpec(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getAttemptPayload(participant) {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(participant.quiz_id);
  if (!quiz) return null;

  const isFinished = participant.status === 'submitted' || participant.status === 'timed_out';
  const rawQuestions = db
    .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, created_at ASC')
    .all(quiz.id);

  const savedAnswers = db
    .prepare('SELECT question_id, selected_option, is_correct FROM answers WHERE participant_id = ?')
    .all(participant.id);

  const answerMap = {};
  for (const a of savedAnswers) {
    answerMap[a.question_id] = a.selected_option;
  }

  const questions = rawQuestions.map((q, index) => {
    const base = {
      id: q.id,
      index: index + 1,
      questionText: q.question_text,
      circuitSpec: parseCircuitSpec(q.circuit_spec),
      options: {
        A: q.option_a,
        B: q.option_b,
        C: q.option_c,
        D: q.option_d,
      },
    };
    if (isFinished) {
      base.correctOption = q.correct_option;
      base.explanation = q.explanation;
      base.selectedOption = answerMap[q.id] || null;
      base.isCorrect = base.selectedOption === q.correct_option;
    }
    return base;
  });

  let rankInfo = null;
  if (isFinished) {
    const board = computeLeaderboard(quiz.id);
    const entry = board?.leaderboard.find((r) => r.id === participant.id) || null;
    rankInfo = entry
      ? {
          rank: entry.rank,
          totalRanked: board.finishedCount,
          isWinner: entry.isWinner,
          tieBreakNote: entry.tieBreakNote,
          accuracyPct: entry.accuracyPct,
        }
      : null;
  }

  return {
    serverNowMs: Date.now(),
    quiz: sanitizeQuizForPublic(quiz),
    participant: {
      id: participant.id,
      name: participant.name,
      identifier: participant.identifier,
      contact: participant.contact || '',
      department: participant.department || '',
      sessionToken: participant.session_token,
      status: participant.status,
      registeredAt: participant.registered_at,
      startedAtMs: participant.started_at_ms,
      deadlineAtMs: participant.deadline_at_ms,
      submittedAtMs: participant.submitted_at_ms,
      timeTakenMs: participant.time_taken_ms,
      correctCount: participant.correct_count,
      wrongCount: participant.wrong_count,
      unansweredCount: participant.unanswered_count,
      totalScore: participant.total_score,
      maxPossibleScore: participant.max_possible_score,
      bestStreak: participant.best_streak,
      tabSwitchCount: participant.tab_switch_count,
    },
    answers: answerMap,
    questions: participant.status === 'registered' ? [] : questions,
    rankInfo,
  };
}

// ==========================================
// PUBLIC & PARTICIPANT ROUTES
// ==========================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, serverNowMs: Date.now() });
});

app.get('/api/quizzes', (_req, res) => {
  sweepExpiredAttempts();
  const quizzes = db
    .prepare("SELECT * FROM quizzes WHERE status = 'published' ORDER BY created_at DESC")
    .all();

  const items = quizzes.map((q) => {
    const sanitized = sanitizeQuizForPublic(q);
    const board = computeLeaderboard(q.id);
    return {
      ...sanitized,
      leader: board?.winner
        ? {
            name: board.winner.name,
            correctCount: board.winner.correctCount,
            totalQuestions: board.winner.totalQuestions,
            totalScore: board.winner.totalScore,
            timeTakenMs: board.winner.timeTakenMs,
          }
        : null,
    };
  });

  res.json({ serverNowMs: Date.now(), quizzes: items });
});

app.get('/api/quizzes/code/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const quiz = db.prepare("SELECT * FROM quizzes WHERE UPPER(code) = ? AND status = 'published'").get(code);
  if (!quiz) {
    return res.status(404).json({ error: `No active competition found with code "${code}".` });
  }
  res.json({ serverNowMs: Date.now(), quiz: sanitizeQuizForPublic(quiz) });
});

app.get('/api/quizzes/:id', (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz || quiz.status === 'draft') {
    return res.status(404).json({ error: 'Quiz competition not found.' });
  }
  res.json({ serverNowMs: Date.now(), quiz: sanitizeQuizForPublic(quiz) });
});

app.post('/api/quizzes/:id/register', (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz || quiz.status !== 'published') {
    return res.status(404).json({ error: 'Quiz competition is not available.' });
  }

  const windowStatus = getQuizWindowStatus(quiz);
  if (windowStatus === 'upcoming') {
    return res.status(400).json({ error: 'This competition has not started yet.' });
  }
  if (windowStatus === 'ended') {
    return res.status(400).json({ error: 'This competition has already ended.' });
  }

  const qCount = db.prepare('SELECT COUNT(*) AS count FROM questions WHERE quiz_id = ?').get(quiz.id)?.count ?? 0;
  if (qCount === 0) {
    return res.status(400).json({ error: 'This quiz has no questions yet. Please contact the admin.' });
  }

  const name = String(req.body?.name || '').trim();
  const identifier = String(req.body?.identifier || '').trim().slice(0, 64);
  const contact = String(req.body?.phone ?? req.body?.contact ?? '').trim().slice(0, 120);
  const department = String(req.body?.department || '').trim().slice(0, 80);

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: 'Please enter your full name (2 to 80 characters).' });
  }
  const phoneDigits = contact.replace(/\D/g, '');
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    return res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits).' });
  }

  const id = `p-${crypto.randomUUID()}`;
  const sessionToken = crypto.randomBytes(24).toString('hex');
  const nowIso = new Date().toISOString();

  db.prepare(`
    INSERT INTO participants (
      id, quiz_id, name, identifier, contact, department, session_token, status, registered_at, max_possible_score
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)
  `).run(id, quiz.id, name, identifier, contact, department, sessionToken, nowIso, qCount * quiz.marks_per_correct);

  const participant = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
  broadcastLeaderboard(quiz.id);

  res.status(201).json(getAttemptPayload(participant));
});

app.get('/api/attempts/:token', (req, res) => {
  const participant = db.prepare('SELECT * FROM participants WHERE session_token = ?').get(req.params.token);
  if (!participant) {
    return res.status(404).json({ error: 'Participant session not found.' });
  }

  if (
    participant.status === 'in_progress' &&
    participant.deadline_at_ms &&
    Date.now() >= participant.deadline_at_ms
  ) {
    const evaluated = evaluateParticipantAttempt(participant.id, { timedOut: true });
    broadcastLeaderboard(participant.quiz_id);
    return res.json(getAttemptPayload(evaluated));
  }

  res.json(getAttemptPayload(participant));
});

app.post('/api/attempts/:token/start', (req, res) => {
  const participant = db.prepare('SELECT * FROM participants WHERE session_token = ?').get(req.params.token);
  if (!participant) {
    return res.status(404).json({ error: 'Participant session not found.' });
  }

  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(participant.quiz_id);
  if (!quiz || quiz.status !== 'published') {
    return res.status(404).json({ error: 'Quiz competition is unavailable.' });
  }

  // Idempotent if already started
  if (participant.status === 'in_progress') {
    if (participant.deadline_at_ms && Date.now() >= participant.deadline_at_ms) {
      const evaluated = evaluateParticipantAttempt(participant.id, { timedOut: true });
      broadcastLeaderboard(quiz.id);
      return res.json(getAttemptPayload(evaluated));
    }
    return res.json(getAttemptPayload(participant));
  }

  if (participant.status === 'submitted' || participant.status === 'timed_out') {
    return res.status(409).json({ error: 'This quiz attempt has already been completed.', attempt: getAttemptPayload(participant) });
  }

  const windowStatus = getQuizWindowStatus(quiz);
  if (windowStatus !== 'live') {
    return res.status(400).json({ error: `Cannot start quiz because competition is ${windowStatus}.` });
  }

  const nowMs = Date.now();
  const endsMs = quiz.ends_at ? Date.parse(quiz.ends_at) : null;
  const validEndsMs = endsMs && !Number.isNaN(endsMs) ? endsMs : null;
  const isStopwatch = quiz.timer_mode === 'stopwatch' || !quiz.time_limit_seconds;
  const rawDeadline = isStopwatch ? null : nowMs + quiz.time_limit_seconds * 1000;
  const deadlineMs =
    rawDeadline !== null && validEndsMs !== null
      ? Math.min(rawDeadline, validEndsMs)
      : rawDeadline ?? validEndsMs;

  db.prepare(`
    UPDATE participants
    SET status = 'in_progress',
        started_at_ms = ?,
        deadline_at_ms = ?
    WHERE id = ? AND status = 'registered'
  `).run(nowMs, deadlineMs, participant.id);

  const updated = db.prepare('SELECT * FROM participants WHERE id = ?').get(participant.id);
  broadcastLeaderboard(quiz.id);

  res.json(getAttemptPayload(updated));
});

app.put('/api/attempts/:token/answer', (req, res) => {
  const participant = db.prepare('SELECT * FROM participants WHERE session_token = ?').get(req.params.token);
  if (!participant) {
    return res.status(404).json({ error: 'Participant session not found.' });
  }

  if (participant.status === 'timed_out') {
    return res.status(409).json({
      error: 'Time expired! Your quiz has been automatically submitted.',
      timedOut: true,
      attempt: getAttemptPayload(participant),
    });
  }

  if (participant.status !== 'in_progress') {
    return res.status(409).json({ error: 'Answers cannot be modified because the quiz is not in progress.' });
  }

  const nowMs = Date.now();
  if (participant.deadline_at_ms && nowMs > participant.deadline_at_ms + 1200) {
    const evaluated = evaluateParticipantAttempt(participant.id, { timedOut: true });
    broadcastLeaderboard(participant.quiz_id);
    return res.status(409).json({
      error: 'Time expired! Your quiz has been automatically submitted.',
      timedOut: true,
      attempt: getAttemptPayload(evaluated),
    });
  }

  const questionId = String(req.body?.questionId || '');
  const selectedOption = req.body?.selectedOption ?? null;

  if (selectedOption !== null && !['A', 'B', 'C', 'D'].includes(selectedOption)) {
    return res.status(400).json({ error: 'Invalid option selected.' });
  }

  const question = db
    .prepare('SELECT id FROM questions WHERE id = ? AND quiz_id = ?')
    .get(questionId, participant.quiz_id);

  if (!question) {
    return res.status(404).json({ error: 'Question not found in this quiz.' });
  }

  const existing = db
    .prepare('SELECT id FROM answers WHERE participant_id = ? AND question_id = ?')
    .get(participant.id, questionId);

  if (existing) {
    db.prepare('UPDATE answers SET selected_option = ?, answered_at_ms = ? WHERE id = ?').run(
      selectedOption,
      nowMs,
      existing.id
    );
  } else {
    db.prepare(`
      INSERT INTO answers (id, participant_id, question_id, selected_option, is_correct, answered_at_ms)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(`ans-${crypto.randomUUID()}`, participant.id, questionId, selectedOption, nowMs);
  }

  broadcastLeaderboard(participant.quiz_id);
  res.json({ ok: true, savedAtMs: nowMs, questionId, selectedOption });
});

app.post('/api/attempts/:token/tab-switch', (req, res) => {
  const participant = db.prepare('SELECT * FROM participants WHERE session_token = ?').get(req.params.token);
  if (!participant || participant.status !== 'in_progress') {
    return res.json({ ok: false });
  }
  db.prepare('UPDATE participants SET tab_switch_count = tab_switch_count + 1 WHERE id = ?').run(participant.id);
  res.json({ ok: true });
});

app.post('/api/attempts/:token/submit', (req, res) => {
  const participant = db.prepare('SELECT * FROM participants WHERE session_token = ?').get(req.params.token);
  if (!participant) {
    return res.status(404).json({ error: 'Participant session not found.' });
  }

  if (participant.status === 'registered') {
    return res.status(400).json({ error: 'You must start the quiz before submitting.' });
  }

  if (participant.status === 'submitted' || participant.status === 'timed_out') {
    return res.json(getAttemptPayload(participant));
  }

  const evaluated = evaluateParticipantAttempt(participant.id, {
    timedOut: Boolean(req.body?.autoTimeout),
  });
  broadcastLeaderboard(participant.quiz_id);

  res.json(getAttemptPayload(evaluated));
});

app.get('/api/quizzes/:id/leaderboard', (req, res) => {
  const board = computeLeaderboard(req.params.id);
  if (!board) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  res.json({
    quiz: sanitizeQuizForPublic(quiz),
    ...board,
  });
});

app.get('/api/quizzes/:id/leaderboard/stream', (req, res) => {
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const initial = computeLeaderboard(quiz.id);
  res.write(`event: leaderboard\ndata: ${JSON.stringify(initial)}\n\n`);

  addLeaderboardSubscriber(quiz.id, res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    removeLeaderboardSubscriber(quiz.id, res);
  });
});

// ==========================================
// ADMIN ROUTES
// ==========================================

app.post('/api/admin/login', (req, res) => {
  const pin = String(req.body?.pin || '');
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Invalid admin passcode.' });
  }
  res.json({ token: createAdminToken() });
});

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  sweepExpiredAttempts();
  const quizzes = db.prepare('SELECT * FROM quizzes ORDER BY created_at DESC').all().map(sanitizeQuizForPublic);

  const totals = db
    .prepare(`
      SELECT
        COUNT(*) AS totalParticipants,
        SUM(CASE WHEN status IN ('submitted', 'timed_out') THEN 1 ELSE 0 END) AS completedCount,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS liveActiveCount
      FROM participants
    `)
    .get();

  res.json({
    serverNowMs: Date.now(),
    stats: {
      totalQuizzes: quizzes.length,
      liveQuizzes: quizzes.filter((q) => q.windowStatus === 'live').length,
      totalParticipants: totals?.totalParticipants ?? 0,
      completedCount: totals?.completedCount ?? 0,
      liveActiveCount: totals?.liveActiveCount ?? 0,
    },
    quizzes,
  });
});

app.get('/api/admin/quizzes/:id', requireAdmin, (req, res) => {
  sweepExpiredAttempts();
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const questions = db
    .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, created_at ASC')
    .all(quiz.id)
    .map((q) => ({
      id: q.id,
      quizId: q.quiz_id,
      sortOrder: q.sort_order,
      questionText: q.question_text,
      circuitSpec: parseCircuitSpec(q.circuit_spec),
      optionA: q.option_a,
      optionB: q.option_b,
      optionC: q.option_c,
      optionD: q.option_d,
      correctOption: q.correct_option,
      explanation: q.explanation,
      createdAt: q.created_at,
    }));

  const answerCounts = db
    .prepare('SELECT participant_id, COUNT(*) AS cnt FROM answers WHERE selected_option IS NOT NULL GROUP BY participant_id')
    .all();
  const ansCountMap = new Map(answerCounts.map((r) => [r.participant_id, r.cnt]));

  const board = computeLeaderboard(quiz.id);
  const nowMs = Date.now();
  const allParticipants = db
    .prepare('SELECT * FROM participants WHERE quiz_id = ? ORDER BY registered_at DESC')
    .all(quiz.id)
    .map((p) => {
      const ranked = board?.leaderboard.find((r) => r.id === p.id);
      const answeredCount = ansCountMap.get(p.id) ?? 0;
      const elapsedMs =
        p.time_taken_ms != null
          ? p.time_taken_ms
          : p.status === 'in_progress' && p.started_at_ms
            ? Math.max(0, nowMs - p.started_at_ms)
            : null;
      const avgTimePerQuestionMs =
        elapsedMs != null && questions.length > 0 && (p.status === 'submitted' || p.status === 'timed_out')
          ? Math.round(elapsedMs / questions.length)
          : null;

      return {
        id: p.id,
        name: p.name,
        identifier: p.identifier,
        contact: p.contact || '',
        department: p.department || '',
        status: p.status,
        registeredAt: p.registered_at,
        startedAtMs: p.started_at_ms,
        deadlineAtMs: p.deadline_at_ms,
        submittedAtMs: p.submitted_at_ms,
        timeTakenMs: elapsedMs,
        avgTimePerQuestionMs,
        answeredCount,
        totalQuestions: questions.length,
        correctCount: p.correct_count,
        wrongCount: p.wrong_count,
        unansweredCount: p.unanswered_count,
        accuracyPct:
          questions.length > 0 && (p.status === 'submitted' || p.status === 'timed_out')
            ? Math.round((p.correct_count / questions.length) * 100)
            : 0,
        totalScore: p.total_score,
        maxPossibleScore: p.max_possible_score,
        bestStreak: p.best_streak,
        tabSwitchCount: p.tab_switch_count,
        rank: ranked?.rank ?? null,
        isWinner: ranked?.isWinner ?? false,
        tieBreakNote: ranked?.tieBreakNote ?? null,
      };
    });

  res.json({
    serverNowMs: Date.now(),
    quiz: sanitizeQuizForPublic(quiz),
    questions,
    participants: allParticipants,
    leaderboard: board?.leaderboard || [],
  });
});

app.post('/api/admin/quizzes', requireAdmin, (req, res) => {
  const body = req.body || {};
  const title = String(body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Quiz title is required.' });

  const rawCode = String(body.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const code = rawCode || `QZ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const existingCode = db.prepare('SELECT id FROM quizzes WHERE UPPER(code) = ?').get(code);
  if (existingCode) {
    return res.status(409).json({ error: `Join code "${code}" is already in use.` });
  }

  const id = `quiz-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  const timerMode = body.timerMode === 'stopwatch' ? 'stopwatch' : 'countdown';
  const timeLimitSeconds =
    timerMode === 'stopwatch' ? 0 : Math.max(15, Math.min(14400, Number(body.timeLimitSeconds) || 180));
  const marksPerCorrect = Math.max(0.5, Number(body.marksPerCorrect) || 1);
  const negativeMarks = Math.max(0, Number(body.negativeMarks) || 0);
  const displayMode = body.displayMode === 'all' ? 'all' : 'single';
  const status = ['draft', 'published', 'archived'].includes(body.status) ? body.status : 'published';

  db.prepare(`
    INSERT INTO quizzes (
      id, code, title, description, instructions, timer_mode, time_limit_seconds,
      marks_per_correct, negative_marks, display_mode, starts_at, ends_at, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    code,
    title,
    String(body.description || '').trim(),
    String(body.instructions || '').trim(),
    timerMode,
    timeLimitSeconds,
    marksPerCorrect,
    negativeMarks,
    displayMode,
    body.startsAt || null,
    body.endsAt || null,
    status,
    nowIso,
    nowIso
  );

  const created = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(id);
  res.status(201).json({ quiz: sanitizeQuizForPublic(created) });
});

app.put('/api/admin/quizzes/:id', requireAdmin, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

  const body = req.body || {};
  const title = body.title !== undefined ? String(body.title).trim() : quiz.title;
  if (!title) return res.status(400).json({ error: 'Quiz title cannot be empty.' });

  const code =
    body.code !== undefined
      ? String(body.code)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '') || quiz.code
      : quiz.code;

  const duplicate = db.prepare('SELECT id FROM quizzes WHERE UPPER(code) = ? AND id != ?').get(code, quiz.id);
  if (duplicate) {
    return res.status(409).json({ error: `Join code "${code}" is already used by another quiz.` });
  }

  const timerMode =
    body.timerMode !== undefined
      ? body.timerMode === 'stopwatch'
        ? 'stopwatch'
        : 'countdown'
      : quiz.timer_mode || 'countdown';

  const timeLimitSeconds =
    timerMode === 'stopwatch'
      ? 0
      : body.timeLimitSeconds !== undefined
        ? Math.max(15, Math.min(14400, Number(body.timeLimitSeconds) || quiz.time_limit_seconds || 180))
        : Math.max(15, quiz.time_limit_seconds || 180);
  const marksPerCorrect =
    body.marksPerCorrect !== undefined ? Math.max(0.5, Number(body.marksPerCorrect) || 1) : quiz.marks_per_correct;
  const negativeMarks =
    body.negativeMarks !== undefined ? Math.max(0, Number(body.negativeMarks) || 0) : quiz.negative_marks;
  const displayMode =
    body.displayMode !== undefined ? (body.displayMode === 'all' ? 'all' : 'single') : quiz.display_mode;
  const status =
    body.status !== undefined && ['draft', 'published', 'archived'].includes(body.status)
      ? body.status
      : quiz.status;

  db.prepare(`
    UPDATE quizzes
    SET code = ?,
        title = ?,
        description = ?,
        instructions = ?,
        timer_mode = ?,
        time_limit_seconds = ?,
        marks_per_correct = ?,
        negative_marks = ?,
        display_mode = ?,
        starts_at = ?,
        ends_at = ?,
        status = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    code,
    title,
    body.description !== undefined ? String(body.description).trim() : quiz.description,
    body.instructions !== undefined ? String(body.instructions).trim() : quiz.instructions,
    timerMode,
    timeLimitSeconds,
    marksPerCorrect,
    negativeMarks,
    displayMode,
    body.startsAt !== undefined ? body.startsAt || null : quiz.starts_at,
    body.endsAt !== undefined ? body.endsAt || null : quiz.ends_at,
    status,
    new Date().toISOString(),
    quiz.id
  );

  const updated = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quiz.id);
  broadcastLeaderboard(quiz.id);
  res.json({ quiz: sanitizeQuizForPublic(updated) });
});

app.delete('/api/admin/quizzes/:id', requireAdmin, (req, res) => {
  const result = db.prepare('DELETE FROM quizzes WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Quiz not found.' });
  res.json({ ok: true });
});

app.post('/api/admin/quizzes/:id/questions', requireAdmin, (req, res) => {
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

  const b = req.body || {};
  const questionText = String(b.questionText || '').trim();
  const optionA = String(b.optionA || '').trim();
  const optionB = String(b.optionB || '').trim();
  const optionC = String(b.optionC || '').trim();
  const optionD = String(b.optionD || '').trim();
  const correctOption = String(b.correctOption || '').toUpperCase();

  if (!questionText || !optionA || !optionB) {
    return res.status(400).json({ error: 'Question text and at least options A and B are required.' });
  }
  const allowedOpts = ['A', 'B'];
  if (optionC) allowedOpts.push('C');
  if (optionD) allowedOpts.push('D');
  if (!allowedOpts.includes(correctOption)) {
    return res.status(400).json({ error: `Correct option must be one of: ${allowedOpts.join(', ')}.` });
  }

  const maxOrder =
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM questions WHERE quiz_id = ?').get(quiz.id)
      ?.maxOrder ?? 0;

  const id = `q-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();

  db.prepare(`
    INSERT INTO questions (
      id, quiz_id, sort_order, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    quiz.id,
    maxOrder + 1,
    questionText,
    optionA,
    optionB,
    optionC,
    optionD,
    correctOption,
    String(b.explanation || '').trim(),
    nowIso
  );

  const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
  res.status(201).json({
    question: {
      id: q.id,
      quizId: q.quiz_id,
      sortOrder: q.sort_order,
      questionText: q.question_text,
      optionA: q.option_a,
      optionB: q.option_b,
      optionC: q.option_c,
      optionD: q.option_d,
      correctOption: q.correct_option,
      explanation: q.explanation,
      createdAt: q.created_at,
    },
  });
});

app.post('/api/admin/quizzes/:id/questions/bulk', requireAdmin, (req, res) => {
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

  const items = Array.isArray(req.body?.questions) ? req.body.questions : [];
  if (items.length === 0) {
    return res.status(400).json({ error: 'Provide at least one question to import.' });
  }

  let maxOrder =
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM questions WHERE quiz_id = ?').get(quiz.id)
      ?.maxOrder ?? 0;

  const insertStmt = db.prepare(`
    INSERT INTO questions (
      id, quiz_id, sort_order, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const nowIso = new Date().toISOString();
  let addedCount = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const b of items) {
      const questionText = String(b.questionText || '').trim();
      const optionA = String(b.optionA || '').trim();
      const optionB = String(b.optionB || '').trim();
      const optionC = String(b.optionC || '').trim();
      const optionD = String(b.optionD || '').trim();
      const correctOption = String(b.correctOption || '').toUpperCase();

      const allowedOpts = ['A', 'B'];
      if (optionC) allowedOpts.push('C');
      if (optionD) allowedOpts.push('D');

      if (!questionText || !optionA || !optionB || !allowedOpts.includes(correctOption)) {
        continue;
      }

      maxOrder += 1;
      addedCount += 1;
      insertStmt.run(
        `q-${crypto.randomUUID().slice(0, 8)}`,
        quiz.id,
        maxOrder,
        questionText,
        optionA,
        optionB,
        optionC,
        optionD,
        correctOption,
        String(b.explanation || '').trim(),
        nowIso
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const totalQuestions =
    db.prepare('SELECT COUNT(*) AS count FROM questions WHERE quiz_id = ?').get(quiz.id)?.count ?? 0;

  res.status(201).json({ ok: true, addedCount, totalQuestions });
});

app.put('/api/admin/questions/:qid', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.qid);
  if (!existing) return res.status(404).json({ error: 'Question not found.' });

  const b = req.body || {};
  const questionText = b.questionText !== undefined ? String(b.questionText).trim() : existing.question_text;
  const optionA = b.optionA !== undefined ? String(b.optionA).trim() : existing.option_a;
  const optionB = b.optionB !== undefined ? String(b.optionB).trim() : existing.option_b;
  const optionC = b.optionC !== undefined ? String(b.optionC).trim() : existing.option_c;
  const optionD = b.optionD !== undefined ? String(b.optionD).trim() : existing.option_d;
  const correctOption =
    b.correctOption !== undefined ? String(b.correctOption).toUpperCase() : existing.correct_option;
  const explanation = b.explanation !== undefined ? String(b.explanation).trim() : existing.explanation;

  if (!questionText || !optionA || !optionB) {
    return res.status(400).json({ error: 'Question text and at least options A and B are required.' });
  }
  const allowedOpts = ['A', 'B'];
  if (optionC) allowedOpts.push('C');
  if (optionD) allowedOpts.push('D');
  if (!allowedOpts.includes(correctOption)) {
    return res.status(400).json({ error: `Correct option must be one of: ${allowedOpts.join(', ')}.` });
  }

  db.prepare(`
    UPDATE questions
    SET question_text = ?,
        option_a = ?,
        option_b = ?,
        option_c = ?,
        option_d = ?,
        correct_option = ?,
        explanation = ?
    WHERE id = ?
  `).run(questionText, optionA, optionB, optionC, optionD, correctOption, explanation, existing.id);

  const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(existing.id);
  res.json({
    question: {
      id: q.id,
      quizId: q.quiz_id,
      sortOrder: q.sort_order,
      questionText: q.question_text,
      optionA: q.option_a,
      optionB: q.option_b,
      optionC: q.option_c,
      optionD: q.option_d,
      correctOption: q.correct_option,
      explanation: q.explanation,
      createdAt: q.created_at,
    },
  });
});

app.delete('/api/admin/questions/:qid', requireAdmin, (req, res) => {
  const result = db.prepare('DELETE FROM questions WHERE id = ?').run(req.params.qid);
  if (result.changes === 0) return res.status(404).json({ error: 'Question not found.' });
  res.json({ ok: true });
});

app.get('/api/admin/participants/:pid', requireAdmin, (req, res) => {
  const p = db.prepare('SELECT * FROM participants WHERE id = ?').get(req.params.pid);
  if (!p) return res.status(404).json({ error: 'Participant not found.' });

  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(p.quiz_id);
  const questions = db
    .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, created_at ASC')
    .all(p.quiz_id);
  const savedAnswers = db
    .prepare('SELECT * FROM answers WHERE participant_id = ?')
    .all(p.id);
  const answerMap = new Map(savedAnswers.map((a) => [a.question_id, a]));

  const board = computeLeaderboard(p.quiz_id);
  const ranked = board?.leaderboard.find((r) => r.id === p.id);

  // Compute chronological time spent per answered question
  const answeredSorted = savedAnswers
    .filter((a) => a.selected_option && a.answered_at_ms)
    .sort((a, b) => a.answered_at_ms - b.answered_at_ms);

  const deltaByQuestion = new Map();
  let prevMs = p.started_at_ms || null;
  for (const a of answeredSorted) {
    if (prevMs != null) {
      deltaByQuestion.set(a.question_id, Math.max(0, a.answered_at_ms - prevMs));
    }
    prevMs = a.answered_at_ms;
  }

  const questionDetails = questions.map((q, idx) => {
    const ans = answerMap.get(q.id);
    const optMap = { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d };
    const selectedOpt = ans?.selected_option || null;
    const isCorrect = selectedOpt ? selectedOpt === q.correct_option : false;
    const elapsedFromStartMs =
      ans?.answered_at_ms && p.started_at_ms ? Math.max(0, ans.answered_at_ms - p.started_at_ms) : null;

    return {
      index: idx + 1,
      questionId: q.id,
      questionText: q.question_text,
      selectedOption: selectedOpt,
      selectedLabel: selectedOpt ? optMap[selectedOpt] : null,
      correctOption: q.correct_option,
      correctLabel: optMap[q.correct_option],
      isCorrect,
      answeredAtMs: ans?.answered_at_ms ?? null,
      elapsedFromStartMs,
      deltaMs: deltaByQuestion.get(q.id) ?? null,
    };
  });

  res.json({
    serverNowMs: Date.now(),
    quizTitle: quiz?.title || '',
    participant: {
      id: p.id,
      name: p.name,
      identifier: p.identifier,
      contact: p.contact || '',
      department: p.department || '',
      status: p.status,
      registeredAt: p.registered_at,
      startedAtMs: p.started_at_ms,
      submittedAtMs: p.submitted_at_ms,
      timeTakenMs: p.time_taken_ms,
      correctCount: p.correct_count,
      wrongCount: p.wrong_count,
      unansweredCount: p.unanswered_count,
      totalScore: p.total_score,
      maxPossibleScore: p.max_possible_score,
      bestStreak: p.best_streak,
      tabSwitchCount: p.tab_switch_count,
      rank: ranked?.rank ?? null,
      isWinner: ranked?.isWinner ?? false,
      tieBreakNote: ranked?.tieBreakNote ?? null,
    },
    questionDetails,
  });
});

app.delete('/api/admin/participants/:pid', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT quiz_id FROM participants WHERE id = ?').get(req.params.pid);
  if (!existing) return res.status(404).json({ error: 'Participant not found.' });
  db.prepare('DELETE FROM participants WHERE id = ?').run(req.params.pid);
  broadcastLeaderboard(existing.quiz_id);
  res.json({ ok: true });
});

app.get('/api/admin/quizzes/:id/export', requireAdmin, (req, res) => {
  const board = computeLeaderboard(req.params.id);
  if (!board) return res.status(404).json({ error: 'Quiz not found.' });

  const allP = db.prepare('SELECT * FROM participants WHERE quiz_id = ?').all(req.params.id);
  const pMap = new Map(allP.map((p) => [p.id, p]));

  const header = [
    'Rank',
    'Name',
    'ID/Roll',
    'Contact',
    'Department/Team',
    'Status',
    'Correct',
    'Wrong',
    'Unanswered',
    'Total Questions',
    'Score',
    'Accuracy %',
    'Time Taken (s)',
    'Avg Sec/Question',
    'Best Streak',
    'Tab Switches',
    'Started At',
    'Submitted At',
    'Winner',
  ];
  const lines = [header.join(',')];

  for (const row of board.leaderboard) {
    const raw = pMap.get(row.id) || {};
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const avgSec =
      row.totalQuestions > 0 && row.timeTakenMs != null
        ? (row.timeTakenMs / 1000 / row.totalQuestions).toFixed(2)
        : '';
    lines.push(
      [
        row.rank,
        esc(row.name),
        esc(row.identifier),
        esc(raw.contact || ''),
        esc(raw.department || ''),
        row.status,
        row.correctCount,
        row.wrongCount,
        row.unansweredCount,
        row.totalQuestions,
        row.totalScore,
        row.accuracyPct,
        ((row.timeTakenMs || 0) / 1000).toFixed(2),
        avgSec,
        row.bestStreak,
        raw.tab_switch_count ?? 0,
        esc(raw.started_at_ms ? new Date(raw.started_at_ms).toISOString() : ''),
        esc(raw.submitted_at_ms ? new Date(raw.submitted_at_ms).toISOString() : ''),
        row.isWinner ? 'WINNER' : '',
      ].join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="leaderboard-${req.params.id}.csv"`);
  res.send(lines.join('\n'));
});

// ==========================================
// STATIC FRONTEND SERVING (PRODUCTION BUILD)
// ==========================================
const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { dotfiles: 'allow' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'), { dotfiles: 'allow' });
  });
}

// Background watchdog: auto-submit expired attempts every 2 seconds
setInterval(() => {
  try {
    const affectedQuizzes = sweepExpiredAttempts();
    for (const qId of affectedQuizzes) {
      broadcastLeaderboard(qId);
    }
  } catch (err) {
    console.error('Timer sweep error:', err);
  }
}, 2000);

app.listen(PORT, () => {
  console.log(`SSCS Quiz Arena server running at http://localhost:${PORT}`);
});
