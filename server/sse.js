import { computeLeaderboard } from './scoring.js';

const subscribers = new Map(); // quizId -> Set<Response>

export function addLeaderboardSubscriber(quizId, res) {
  if (!subscribers.has(quizId)) {
    subscribers.set(quizId, new Set());
  }
  subscribers.get(quizId).add(res);
}

export function removeLeaderboardSubscriber(quizId, res) {
  const set = subscribers.get(quizId);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) subscribers.delete(quizId);
}

export async function broadcastLeaderboard(quizId) {
  const set = subscribers.get(quizId);
  if (!set || set.size === 0) return;

  try {
    const payload = await computeLeaderboard(quizId);
    if (!payload) return;

    const data = `event: leaderboard\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of set) {
      try {
        res.write(data);
      } catch {
        set.delete(res);
      }
    }
  } catch (err) {
    console.error('SSE broadcast error:', err);
  }
}
