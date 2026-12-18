import { db } from './db.js';

/**
 * Evaluates a participant attempt atomically inside a SQLite transaction.
 * Computes exact server-side completion duration, accuracy, score, and longest streak.
 */
export function evaluateParticipantAttempt(participantId, { timedOut = false } = {}) {
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    const participant = db.prepare('SELECT * FROM participants WHERE id = ?').get(participantId);
    if (!participant) {
      db.exec('ROLLBACK');
      return null;
    }

    if (participant.status === 'submitted' || participant.status === 'timed_out') {
      db.exec('COMMIT');
      return participant;
    }

    const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(participant.quiz_id);
    if (!quiz) {
      db.exec('ROLLBACK');
      return null;
    }

    const questions = db
      .prepare('SELECT id, correct_option FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(quiz.id);

    const savedAnswers = db
      .prepare('SELECT id, question_id, selected_option FROM answers WHERE participant_id = ?')
      .all(participantId);

    const answerMap = new Map(savedAnswers.map((a) => [a.question_id, a]));

    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let currentStreak = 0;
    let bestStreak = 0;

    const updateAnswerStmt = db.prepare('UPDATE answers SET is_correct = ? WHERE id = ?');

    for (const q of questions) {
      const ans = answerMap.get(q.id);
      if (!ans || !ans.selected_option) {
        unansweredCount += 1;
        currentStreak = 0;
        if (ans) updateAnswerStmt.run(0, ans.id);
      } else if (ans.selected_option === q.correct_option) {
        correctCount += 1;
        currentStreak += 1;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
        updateAnswerStmt.run(1, ans.id);
      } else {
        wrongCount += 1;
        currentStreak = 0;
        updateAnswerStmt.run(0, ans.id);
      }
    }

    const marksPerCorrect = Number(quiz.marks_per_correct) || 1;
    const negativeMarks = Number(quiz.negative_marks) || 0;
    const totalScore = Number((correctCount * marksPerCorrect - wrongCount * negativeMarks).toFixed(2));
    const maxPossibleScore = Number((questions.length * marksPerCorrect).toFixed(2));

    const startedAt = participant.started_at_ms ?? now;
    const isStopwatch = quiz.timer_mode === 'stopwatch' || !quiz.time_limit_seconds;
    const fallbackDeadline = isStopwatch ? null : startedAt + quiz.time_limit_seconds * 1000;
    const deadlineAt = participant.deadline_at_ms ?? fallbackDeadline;
    const isExpired = deadlineAt !== null && (timedOut || now > deadlineAt);
    const submittedAt = isExpired ? Math.min(now, deadlineAt) : now;
    const timeTakenMs = Math.max(0, submittedAt - startedAt);
    const finalStatus = isExpired ? 'timed_out' : 'submitted';

    db.prepare(`
      UPDATE participants
      SET status = ?,
          submitted_at_ms = ?,
          time_taken_ms = ?,
          correct_count = ?,
          wrong_count = ?,
          unanswered_count = ?,
          total_score = ?,
          max_possible_score = ?,
          best_streak = ?
      WHERE id = ?
    `).run(
      finalStatus,
      submittedAt,
      timeTakenMs,
      correctCount,
      wrongCount,
      unansweredCount,
      totalScore,
      maxPossibleScore,
      bestStreak,
      participantId
    );

    const updated = db.prepare('SELECT * FROM participants WHERE id = ?').get(participantId);
    db.exec('COMMIT');
    return updated;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Auto-finalizes any in-progress attempts whose server deadline has passed.
 * Returns list of quiz IDs that had at least one newly expired attempt.
 */
export function sweepExpiredAttempts() {
  const now = Date.now();
  const expired = db
    .prepare("SELECT id, quiz_id FROM participants WHERE status = 'in_progress' AND deadline_at_ms IS NOT NULL AND deadline_at_ms <= ?")
    .all(now);

  const affectedQuizIds = new Set();
  for (const row of expired) {
    evaluateParticipantAttempt(row.id, { timedOut: true });
    affectedQuizIds.add(row.quiz_id);
  }
  return Array.from(affectedQuizIds);
}

/**
 * Computes ranked leaderboard for a quiz.
 * Primary: highest correct_count (accuracy)
 * Secondary: highest total_score
 * Tertiary: lowest server-recorded time_taken_ms
 * Tie-breaker 1: highest best_streak (consecutive correct answers)
 * Tie-breaker 2: earliest submitted_at_ms
 */
export function computeLeaderboard(quizId) {
  sweepExpiredAttempts();

  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId);
  if (!quiz) return null;

  const questionCountRow = db.prepare('SELECT COUNT(*) AS count FROM questions WHERE quiz_id = ?').get(quizId);
  const totalQuestions = questionCountRow?.count ?? 0;

  const participants = db
    .prepare('SELECT * FROM participants WHERE quiz_id = ?')
    .all(quizId);

  const finished = participants.filter((p) => p.status === 'submitted' || p.status === 'timed_out');
  const inProgressRows = participants.filter((p) => p.status === 'in_progress');
  const activeCount = inProgressRows.length;
  const registeredCount = participants.filter((p) => p.status === 'registered').length;

  const ansCounts = db
    .prepare('SELECT participant_id, COUNT(*) AS cnt FROM answers WHERE selected_option IS NOT NULL GROUP BY participant_id')
    .all();
  const ansCountMap = new Map(ansCounts.map((r) => [r.participant_id, r.cnt]));

  const activeParticipants = inProgressRows
    .map((p) => ({
      id: p.id,
      name: p.name,
      identifier: p.identifier,
      startedAtMs: p.started_at_ms,
      answeredCount: ansCountMap.get(p.id) ?? 0,
      totalQuestions,
    }))
    .sort((a, b) => (a.startedAtMs || 0) - (b.startedAtMs || 0));

  finished.sort((a, b) => {
    if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    const aTime = a.time_taken_ms ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.time_taken_ms ?? Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    if ((b.best_streak || 0) !== (a.best_streak || 0)) return (b.best_streak || 0) - (a.best_streak || 0);
    return (a.submitted_at_ms || 0) - (b.submitted_at_ms || 0);
  });

  const ranked = finished.map((p, index) => {
    const rank = index + 1;
    let tieBreakNote = null;

    const prev = index > 0 ? finished[index - 1] : null;
    const next = index < finished.length - 1 ? finished[index + 1] : null;

    const tiedWithNextOnScoreAndTime =
      next &&
      next.correct_count === p.correct_count &&
      next.total_score === p.total_score &&
      next.time_taken_ms === p.time_taken_ms;

    const tiedWithPrevOnScoreAndTime =
      prev &&
      prev.correct_count === p.correct_count &&
      prev.total_score === p.total_score &&
      prev.time_taken_ms === p.time_taken_ms;

    if (tiedWithNextOnScoreAndTime) {
      if ((p.best_streak || 0) > (next.best_streak || 0)) {
        tieBreakNote = `Tie-break won: Higher streak (${p.best_streak} vs ${next.best_streak})`;
      } else {
        tieBreakNote = 'Tie-break won: Earlier finish timestamp';
      }
    } else if (tiedWithPrevOnScoreAndTime) {
      if ((prev.best_streak || 0) > (p.best_streak || 0)) {
        tieBreakNote = `Tie-break: Streak ${p.best_streak} vs ${prev.best_streak}`;
      } else {
        tieBreakNote = 'Tie-break: Later finish timestamp';
      }
    }

    const accuracyPct = totalQuestions > 0 ? Math.round((p.correct_count / totalQuestions) * 100) : 0;

    return {
      id: p.id,
      rank,
      name: p.name,
      identifier: p.identifier,
      department: p.department || '',
      status: p.status,
      correctCount: p.correct_count,
      wrongCount: p.wrong_count,
      unansweredCount: p.unanswered_count,
      totalQuestions,
      totalScore: p.total_score,
      maxPossibleScore: p.max_possible_score,
      accuracyPct,
      timeTakenMs: p.time_taken_ms,
      bestStreak: p.best_streak || 0,
      registeredAt: p.registered_at,
      startedAtMs: p.started_at_ms,
      submittedAtMs: p.submitted_at_ms,
      isWinner: rank === 1,
      tieBreakNote,
    };
  });

  const avgAccuracy =
    ranked.length > 0
      ? Math.round(ranked.reduce((acc, r) => acc + r.accuracyPct, 0) / ranked.length)
      : 0;

  const avgTimeMs =
    ranked.length > 0
      ? Math.round(ranked.reduce((acc, r) => acc + (r.timeTakenMs || 0), 0) / ranked.length)
      : 0;

  return {
    quizId,
    serverNowMs: Date.now(),
    totalQuestions,
    finishedCount: ranked.length,
    activeCount,
    registeredCount,
    avgAccuracy,
    avgTimeMs,
    winner: ranked[0] || null,
    activeParticipants,
    leaderboard: ranked,
  };
}

export function getQuizWindowStatus(quiz, nowMs = Date.now()) {
  if (quiz.status !== 'published') return quiz.status;
  const startsMs = quiz.starts_at ? Date.parse(quiz.starts_at) : null;
  const endsMs = quiz.ends_at ? Date.parse(quiz.ends_at) : null;
  if (startsMs && !Number.isNaN(startsMs) && nowMs < startsMs) return 'upcoming';
  if (endsMs && !Number.isNaN(endsMs) && nowMs > endsMs) return 'ended';
  return 'live';
}
