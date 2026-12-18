import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 3456;
const BASE = `http://127.0.0.1:${PORT}`;

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

async function waitForServer() {
  let lastErr;
  for (let i = 0; i < 30; i++) {
    try {
      const r = await req('/api/health');
      if (r.status === 200 && r.data.ok) return;
    } catch (e) {
      lastErr = e;
    }
    await sleep(200);
  }
  throw new Error(`Server failed to start in time: ${lastErr?.message || ''}`);
}

const server = spawn('node', ['server/index.js'], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', (d) => process.stdout.write(`[srv] ${d}`));
server.stderr.on('data', (d) => process.stderr.write(`[srv-err] ${d}`));

try {
  await waitForServer();

  console.log('1. Exam Portal (/exam) & Admin Portal (/admin) route check...');
  for (const route of ['/', '/exam', '/admin', '/leaderboard']) {
    const r = await fetch(`${BASE}${route}`);
    const html = await r.text();
    assert.equal(r.status, 200, `Route ${route} returned ${r.status}: ${html}`);
    assert.ok(html.includes('SSCS Quiz Arena'));
  }

  console.log('2. Seeded unified 45-question exam (SSCS-45: 30 circuits + 15 MCQs) check...');
  const listRes = await req('/api/quizzes');
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.quizzes.length, 1);
  const mainLookup = await req('/api/quizzes/code/SSCS-45');
  assert.equal(mainLookup.status, 200);
  assert.equal(mainLookup.data.quiz.questionCount, 45);
  assert.equal(mainLookup.data.quiz.timerMode, 'stopwatch');
  assert.equal(mainLookup.data.quiz.timeLimitSeconds, 0);

  console.log('3. Admin authentication & stopwatch quiz creation...');
  const oldPinRes = await req('/api/admin/login', { method: 'POST', body: { pin: 'admin123' } });
  assert.equal(oldPinRes.status, 401);
  const login = await req('/api/admin/login', { method: 'POST', body: { pin: 'sscsadmin123@12' } });
  assert.equal(login.status, 200);
  const adminToken = login.data.token;

  const overviewPre = await req('/api/admin/overview', { token: adminToken });
  for (const q of overviewPre.data.quizzes || []) {
    if (q.code === 'E2E-TEST') {
      await req(`/api/admin/quizzes/${q.id}`, { method: 'DELETE', token: adminToken });
    }
  }

  const createdQuiz = await req('/api/admin/quizzes', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'E2E Stopwatch Least-Time-Wins Quiz',
      code: 'E2E-TEST',
      timerMode: 'stopwatch',
      marksPerCorrect: 1,
      status: 'published',
    },
  });
  assert.equal(createdQuiz.status, 201);
  assert.equal(createdQuiz.data.quiz.timerMode, 'stopwatch');
  const testQuizId = createdQuiz.data.quiz.id;

  const q1 = await req(`/api/admin/quizzes/${testQuizId}/questions`, {
    method: 'POST',
    token: adminToken,
    body: {
      questionText: '1 AND 0 = ?',
      optionA: '0',
      optionB: '1',
      optionC: '',
      optionD: '',
      correctOption: 'A',
    },
  });
  assert.equal(q1.status, 201);

  const q2 = await req(`/api/admin/quizzes/${testQuizId}/questions`, {
    method: 'POST',
    token: adminToken,
    body: {
      questionText: '1 OR 0 = ?',
      optionA: '0',
      optionB: '1',
      optionC: '',
      optionD: '',
      correctOption: 'B',
    },
  });
  assert.equal(q2.status, 201);

  const bulkRes = await req(`/api/admin/quizzes/${testQuizId}/questions/bulk`, {
    method: 'POST',
    token: adminToken,
    body: {
      questions: [
        {
          questionText: 'Bulk check Q?',
          optionA: 'Opt A',
          optionB: 'Opt B',
          optionC: 'Opt C',
          optionD: 'Opt D',
          correctOption: 'C',
        },
      ],
    },
  });
  assert.equal(bulkRes.status, 201);
  assert.equal(bulkRes.data.addedCount, 1);

  console.log('4. Mandatory phone check & stopwatch race (Slower vs Faster)...');
  const missingPhone = await req(`/api/quizzes/${testQuizId}/register`, {
    method: 'POST',
    body: { name: 'No Phone User' },
  });
  assert.equal(missingPhone.status, 400);

  const regSlow = await req(`/api/quizzes/${testQuizId}/register`, {
    method: 'POST',
    body: { name: 'Slower Runner', phone: '9876543210' },
  });
  assert.equal(regSlow.status, 201);
  const slowToken = regSlow.data.participant.sessionToken;
  await req(`/api/attempts/${slowToken}/start`, { method: 'POST' });

  const liveBoardDuring = await req(`/api/quizzes/${testQuizId}/leaderboard`);
  assert.equal(liveBoardDuring.data.activeParticipants.length, 1);
  assert.equal(liveBoardDuring.data.activeParticipants[0].name, 'Slower Runner');

  await sleep(650);
  await req(`/api/attempts/${slowToken}/answer`, {
    method: 'PUT',
    body: { questionId: q1.data.question.id, selectedOption: 'A' },
  });
  await req(`/api/attempts/${slowToken}/answer`, {
    method: 'PUT',
    body: { questionId: q2.data.question.id, selectedOption: 'B' },
  });
  const submitSlow = await req(`/api/attempts/${slowToken}/submit`, { method: 'POST', body: {} });
  assert.equal(submitSlow.status, 200);
  assert.equal(submitSlow.data.participant.correctCount, 2);

  // Register Fast Winner with mandatory phone + department and inspect admin detailed report
  const regFast = await req(`/api/quizzes/${testQuizId}/register`, {
    method: 'POST',
    body: {
      name: 'Fast Winner',
      identifier: 'CS-01',
      phone: '+91 96330 72694',
      email: 'winner@sscs.edu',
      department: 'CSE',
    },
  });
  assert.equal(regFast.status, 201);
  const fastId = regFast.data.participant.id;
  const fastToken = regFast.data.participant.sessionToken;
  await req(`/api/attempts/${fastToken}/start`, { method: 'POST' });
  await req(`/api/attempts/${fastToken}/answer`, {
    method: 'PUT',
    body: { questionId: q1.data.question.id, selectedOption: 'A' },
  });
  await req(`/api/attempts/${fastToken}/answer`, {
    method: 'PUT',
    body: { questionId: q2.data.question.id, selectedOption: 'B' },
  });
  const submitFast = await req(`/api/attempts/${fastToken}/submit`, { method: 'POST', body: {} });
  assert.equal(submitFast.status, 200);
  assert.equal(submitFast.data.rankInfo.rank, 1);
  assert.equal(submitFast.data.rankInfo.isWinner, true);

  const detailRes = await req(`/api/admin/participants/${fastId}`, { token: adminToken });
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.data.participant.contact, '+91 96330 72694');
  assert.equal(detailRes.data.participant.email, 'winner@sscs.edu');
  assert.equal(detailRes.data.participant.department, 'CSE');
  assert.ok(detailRes.data.participant.deviceInfo !== undefined);
  assert.equal(detailRes.data.questionDetails.length, 3);
  assert.ok(detailRes.data.questionDetails[0].elapsedFromStartMs >= 0);

  const adminQuizRes = await req(`/api/admin/quizzes/${testQuizId}`, { token: adminToken });
  assert.equal(adminQuizRes.status, 200);
  const fastAdminRow = adminQuizRes.data.participants.find((p) => p.id === fastId);
  assert.ok(fastAdminRow);
  assert.equal(fastAdminRow.email, 'winner@sscs.edu');
  assert.equal(fastAdminRow.contact, '+91 96330 72694');
  assert.ok(Date.parse(fastAdminRow.registeredAt) > 0);

  // Anti-tamper check after submission
  const tamper = await req(`/api/attempts/${fastToken}/answer`, {
    method: 'PUT',
    body: { questionId: q1.data.question.id, selectedOption: 'B' },
  });
  assert.equal(tamper.status, 409);

  const board = await req(`/api/quizzes/${testQuizId}/leaderboard`);
  assert.equal(board.data.leaderboard[0].name, 'Fast Winner');
  assert.equal(board.data.leaderboard[1].name, 'Slower Runner');

  console.log('5. Countdown auto-timeout enforcement check...');
  await req(`/api/admin/quizzes/${testQuizId}`, {
    method: 'PUT',
    token: adminToken,
    body: {
      timerMode: 'countdown',
      timeLimitSeconds: 60,
      endsAt: new Date(Date.now() + 1800).toISOString(),
    },
  });
  const regTimeout = await req(`/api/quizzes/${testQuizId}/register`, {
    method: 'POST',
    body: { name: 'Timeout Test', phone: '9123456789' },
  });
  const toToken = regTimeout.data.participant.sessionToken;
  await req(`/api/attempts/${toToken}/start`, { method: 'POST' });
  await sleep(3200);
  const late = await req(`/api/attempts/${toToken}/answer`, {
    method: 'PUT',
    body: { questionId: q1.data.question.id, selectedOption: 'A' },
  });
  assert.equal(late.status, 409);
  assert.equal(late.data.timedOut, true);

  console.log('6. Cleaning up test quiz...');
  const delRes = await req(`/api/admin/quizzes/${testQuizId}`, {
    method: 'DELETE',
    token: adminToken,
  });
  assert.equal(delRes.status, 200);

  console.log('ALL E2E CHECKS PASSED!');
} finally {
  server.kill();
}
