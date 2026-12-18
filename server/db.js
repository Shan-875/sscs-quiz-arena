import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool, types } = pg;

// Parse PostgreSQL BIGINT (OID 20) as JavaScript Number (safe for epoch ms & counts)
types.setTypeParser(20, (val) => (val === null ? null : Number(val)));

const DATABASE_URL = process.env.DATABASE_URL || '';
export const isPostgres = Boolean(DATABASE_URL);

let sqliteDb = null;
let pgPool = null;

function convertPlaceholders(sql) {
  let idx = 0;
  let inSingle = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingle && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '?' && !inSingle) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

if (isPostgres) {
  const isLocal = DATABASE_URL.includes('localhost') || DATABASE_URL.includes('127.0.0.1');
  pgPool = new Pool({
    connectionString: DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
} else {
  const DATA_DIR = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const DB_PATH = path.join(DATA_DIR, 'quiz_arena.db');
  sqliteDb = new DatabaseSync(DB_PATH);
}

export async function dbGet(sql, params = []) {
  if (isPostgres) {
    const res = await pgPool.query(convertPlaceholders(sql), params);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare(sql).get(...params) || null;
}

export async function dbAll(sql, params = []) {
  if (isPostgres) {
    const res = await pgPool.query(convertPlaceholders(sql), params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

export async function dbRun(sql, params = []) {
  if (isPostgres) {
    const res = await pgPool.query(convertPlaceholders(sql), params);
    return { changes: res.rowCount ?? 0 };
  }
  const res = sqliteDb.prepare(sql).run(...params);
  return { changes: res.changes ?? 0 };
}

export async function withTransaction(fn) {
  if (isPostgres) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const tx = {
        get: async (sql, params = []) => {
          const res = await client.query(convertPlaceholders(sql), params);
          return res.rows[0] || null;
        },
        all: async (sql, params = []) => {
          const res = await client.query(convertPlaceholders(sql), params);
          return res.rows;
        },
        run: async (sql, params = []) => {
          const res = await client.query(convertPlaceholders(sql), params);
          return { changes: res.rowCount ?? 0 };
        },
      };
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const tx = {
        get: async (sql, params = []) => sqliteDb.prepare(sql).get(...params) || null,
        all: async (sql, params = []) => sqliteDb.prepare(sql).all(...params),
        run: async (sql, params = []) => {
          const res = sqliteDb.prepare(sql).run(...params);
          return { changes: res.changes ?? 0 };
        },
      };
      const result = await fn(tx);
      sqliteDb.exec('COMMIT');
      return result;
    } catch (err) {
      sqliteDb.exec('ROLLBACK');
      throw err;
    }
  }
}

export async function initDb() {
  const schemaStatements = [
    `CREATE TABLE IF NOT EXISTS quizzes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      timer_mode TEXT NOT NULL DEFAULT 'stopwatch' CHECK (timer_mode IN ('stopwatch', 'countdown')),
      time_limit_seconds INTEGER NOT NULL DEFAULT 0,
      marks_per_correct DOUBLE PRECISION NOT NULL DEFAULT 1,
      negative_marks DOUBLE PRECISION NOT NULL DEFAULT 0,
      display_mode TEXT NOT NULL DEFAULT 'single' CHECK (display_mode IN ('single', 'all')),
      starts_at TEXT,
      ends_at TEXT,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL DEFAULT '',
      option_d TEXT NOT NULL DEFAULT '',
      correct_option TEXT NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
      explanation TEXT NOT NULL DEFAULT '',
      circuit_spec TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id, sort_order)`,
    `CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      identifier TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT '',
      device_info TEXT NOT NULL DEFAULT '',
      session_token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'in_progress', 'submitted', 'timed_out')),
      registered_at TEXT NOT NULL,
      started_at_ms BIGINT,
      deadline_at_ms BIGINT,
      submitted_at_ms BIGINT,
      time_taken_ms BIGINT,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      unanswered_count INTEGER NOT NULL DEFAULT 0,
      total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      max_possible_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      best_streak INTEGER NOT NULL DEFAULT 0,
      tab_switch_count INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE INDEX IF NOT EXISTS idx_participants_quiz ON participants(quiz_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_participants_token ON participants(session_token)`,
    `CREATE TABLE IF NOT EXISTS answers (
      id TEXT PRIMARY KEY,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      selected_option TEXT CHECK (selected_option IN ('A', 'B', 'C', 'D') OR selected_option IS NULL),
      is_correct INTEGER NOT NULL DEFAULT 0,
      answered_at_ms BIGINT NOT NULL,
      UNIQUE(participant_id, question_id)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_answers_participant ON answers(participant_id)`,
  ];

  if (isPostgres) {
    for (const stmt of schemaStatements) {
      await pgPool.query(stmt);
    }
    await pgPool.query("ALTER TABLE participants ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''");
    await pgPool.query("ALTER TABLE participants ADD COLUMN IF NOT EXISTS device_info TEXT NOT NULL DEFAULT ''");
  } else {
    sqliteDb.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    for (const stmt of schemaStatements) {
      sqliteDb.exec(stmt);
    }
    const quizCols = sqliteDb.prepare('PRAGMA table_info(quizzes)').all();
    if (!quizCols.some((c) => c.name === 'timer_mode')) {
      sqliteDb.exec("ALTER TABLE quizzes ADD COLUMN timer_mode TEXT NOT NULL DEFAULT 'countdown'");
    }
    const questionCols = sqliteDb.prepare('PRAGMA table_info(questions)').all();
    if (!questionCols.some((c) => c.name === 'circuit_spec')) {
      sqliteDb.exec("ALTER TABLE questions ADD COLUMN circuit_spec TEXT NOT NULL DEFAULT ''");
    }
    const participantCols = sqliteDb.prepare('PRAGMA table_info(participants)').all();
    if (!participantCols.some((c) => c.name === 'contact')) {
      sqliteDb.exec("ALTER TABLE participants ADD COLUMN contact TEXT NOT NULL DEFAULT ''");
    }
    if (!participantCols.some((c) => c.name === 'email')) {
      sqliteDb.exec("ALTER TABLE participants ADD COLUMN email TEXT NOT NULL DEFAULT ''");
    }
    if (!participantCols.some((c) => c.name === 'department')) {
      sqliteDb.exec("ALTER TABLE participants ADD COLUMN department TEXT NOT NULL DEFAULT ''");
    }
    if (!participantCols.some((c) => c.name === 'device_info')) {
      sqliteDb.exec("ALTER TABLE participants ADD COLUMN device_info TEXT NOT NULL DEFAULT ''");
    }
  }

  await seedIfEmpty();
}

const LOGIC_CIRCUIT_QUESTIONS = [
  {
    q: 'Predict the final output (0 or 1): AND gate followed by a NOT gate.',
    correct: 'B',
    exp: '1 AND 0 = 0; NOT(0) = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 0, y: 145 }],
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'], x: 210, y: 105 },
        { id: 'OUT', type: 'NOT', in: ['G1'], x: 375, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Single OR gate evaluating A and B.',
    correct: 'A',
    exp: '0 OR 0 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 0, y: 145 }],
      gates: [{ id: 'OUT', type: 'OR', in: ['A', 'B'], x: 280, y: 105, isOutput: true }],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Input A is inverted via NOT, then fed into an XOR gate with B.',
    correct: 'B',
    exp: 'NOT(A=1) gives 0; 0 XOR 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['A'], x: 195, y: 65 },
        { id: 'OUT', type: 'XOR', in: ['G1', 'B'], x: 365, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Two parallel AND gates (G1: A·B, G2: B·C) feeding a final OR gate.',
    correct: 'B',
    exp: 'G1 = (1 AND 1) = 1; G2 = (1 AND 0) = 0; 1 OR 0 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'], x: 215, y: 70 },
        { id: 'G2', type: 'AND', in: ['B', 'C'], x: 215, y: 150 },
        { id: 'OUT', type: 'OR', in: ['G1', 'G2'], x: 380, y: 110, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): NAND gate followed by a NOT gate (equivalent to an AND gate).',
    correct: 'B',
    exp: '1 NAND 1 = 0; NOT(0) = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'NAND', in: ['A', 'B'], x: 210, y: 105 },
        { id: 'OUT', type: 'NOT', in: ['G1'], x: 375, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Input B is inverted, then ORed with input A.',
    correct: 'A',
    exp: 'NOT(B=1) = 0; 0 OR 0 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['B'], x: 195, y: 145 },
        { id: 'OUT', type: 'OR', in: ['A', 'G1'], x: 365, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): NOR gate followed by a NOT gate.',
    correct: 'B',
    exp: '0 NOR 1 = 0; NOT(0) = 1.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'NOR', in: ['A', 'B'], x: 210, y: 105 },
        { id: 'OUT', type: 'NOT', in: ['G1'], x: 375, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Single XOR (Exclusive-OR) gate.',
    correct: 'B',
    exp: 'Inputs differ (1 and 0), so 1 XOR 0 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 0, y: 145 }],
      gates: [{ id: 'OUT', type: 'XOR', in: ['A', 'B'], x: 280, y: 105, isOutput: true }],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Inputs A and B are both inverted before entering an AND gate.',
    correct: 'B',
    exp: 'NOT(0) = 1 and NOT(0) = 1; 1 AND 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 0, y: 145 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['A'], x: 195, y: 65 },
        { id: 'G2', type: 'NOT', in: ['B'], x: 195, y: 145 },
        { id: 'OUT', type: 'AND', in: ['G1', 'G2'], x: 370, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Cascaded OR gates: (A OR B) OR C.',
    correct: 'B',
    exp: '(1 OR 0) = 1; 1 OR 0 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 0, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'OR', in: ['A', 'B'], x: 210, y: 78 },
        { id: 'OUT', type: 'OR', in: ['G1', 'C'], x: 375, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Four-input circuit: (A AND B) XOR (C OR D).',
    correct: 'B',
    exp: 'G1 = (1 AND 0) = 0; G2 = (1 OR 0) = 1; 0 XOR 1 = 1.',
    spec: {
      inputs: [
        { id: 'A', val: 1, y: 40 },
        { id: 'B', val: 0, y: 90 },
        { id: 'C', val: 1, y: 145 },
        { id: 'D', val: 0, y: 195 },
      ],
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'], x: 215, y: 65 },
        { id: 'G2', type: 'OR', in: ['C', 'D'], x: 215, y: 170 },
        { id: 'OUT', type: 'XOR', in: ['G1', 'G2'], x: 380, y: 118, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Single XNOR (Equivalence) gate.',
    correct: 'A',
    exp: 'Inputs do not match (0 and 1), so 0 XNOR 1 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [{ id: 'OUT', type: 'XNOR', in: ['A', 'B'], x: 280, y: 105, isOutput: true }],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Sum-of-products style: (A AND B) OR C.',
    correct: 'B',
    exp: '(1 AND 1) = 1; 1 OR 0 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'], x: 210, y: 78 },
        { id: 'OUT', type: 'OR', in: ['G1', 'C'], x: 375, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Single NOR gate: NOT(A OR B).',
    correct: 'B',
    exp: '0 OR 0 = 0; NOT(0) = 1.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 0, y: 145 }],
      gates: [{ id: 'OUT', type: 'NOR', in: ['A', 'B'], x: 280, y: 105, isOutput: true }],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Inhibited AND gate: NOT(A) AND B.',
    correct: 'A',
    exp: 'NOT(1) = 0; 0 AND 1 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['A'], x: 195, y: 65 },
        { id: 'OUT', type: 'AND', in: ['G1', 'B'], x: 365, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Single NAND gate: NOT(A AND B).',
    correct: 'B',
    exp: '1 AND 0 = 0; NOT(0) = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 0, y: 145 }],
      gates: [{ id: 'OUT', type: 'NAND', in: ['A', 'B'], x: 280, y: 105, isOutput: true }],
    },
  },
  {
    q: 'Predict the final output (0 or 1): XOR gate followed by a NOT gate.',
    correct: 'B',
    exp: '1 XOR 1 = 0; NOT(0) = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'XOR', in: ['A', 'B'], x: 210, y: 105 },
        { id: 'OUT', type: 'NOT', in: ['G1'], x: 375, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Three-input combination: (A AND B) OR C.',
    correct: 'B',
    exp: '(1 AND 0) = 0; 0 OR 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 0, y: 110 }, { id: 'C', val: 1, y: 175 }],
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'], x: 210, y: 78 },
        { id: 'OUT', type: 'OR', in: ['G1', 'C'], x: 375, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Multi-stage: (NOT(A) NAND B) OR C.',
    correct: 'B',
    exp: 'NOT(1) = 0; 0 NAND 1 = 1; 1 OR 0 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['A'], x: 165, y: 45 },
        { id: 'G2', type: 'NAND', in: ['G1', 'B'], x: 290, y: 80 },
        { id: 'OUT', type: 'OR', in: ['G2', 'C'], x: 425, y: 128, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Tied-input AND gate acting as a buffer: A AND A.',
    correct: 'B',
    exp: '1 AND 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 105 }],
      gates: [{ id: 'OUT', type: 'AND', in: ['A', 'A'], x: 270, y: 105, isOutput: true }],
    },
  },
  {
    q: 'Predict the final output (0 or 1): XNOR gate feeding into an OR gate with input C.',
    correct: 'B',
    exp: '0 XNOR 1 = 0; 0 OR 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 1, y: 175 }],
      gates: [
        { id: 'G1', type: 'XNOR', in: ['A', 'B'], x: 210, y: 78 },
        { id: 'OUT', type: 'OR', in: ['G1', 'C'], x: 375, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Three-gate AND tree: (A AND B) AND (B AND C).',
    correct: 'A',
    exp: 'G1 = 1, G2 = (1 AND 0) = 0; 1 AND 0 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'], x: 215, y: 70 },
        { id: 'G2', type: 'AND', in: ['B', 'C'], x: 215, y: 150 },
        { id: 'OUT', type: 'AND', in: ['G1', 'G2'], x: 380, y: 110, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): 3-bit Odd Parity Checker: (A XOR B) XOR C.',
    correct: 'B',
    exp: '(1 XOR 1) = 0; 0 XOR 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 1, y: 175 }],
      gates: [
        { id: 'G1', type: 'XOR', in: ['A', 'B'], x: 210, y: 78 },
        { id: 'OUT', type: 'XOR', in: ['G1', 'C'], x: 375, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Inverted A cascaded through two OR gates: ((NOT A) OR B) OR C.',
    correct: 'A',
    exp: 'NOT(1) = 0; (0 OR 0) OR 0 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 0, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['A'], x: 165, y: 45 },
        { id: 'G2', type: 'OR', in: ['G1', 'B'], x: 290, y: 80 },
        { id: 'OUT', type: 'OR', in: ['G2', 'C'], x: 425, y: 128, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Dual NOR gates feeding an AND gate: (A NOR B) AND (B NOR C).',
    correct: 'A',
    exp: 'G1 = (0 NOR 1) = 0, G2 = (1 NOR 0) = 0; 0 AND 0 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 0, y: 175 }],
      gates: [
        { id: 'G1', type: 'NOR', in: ['A', 'B'], x: 215, y: 70 },
        { id: 'G2', type: 'NOR', in: ['B', 'C'], x: 215, y: 150 },
        { id: 'OUT', type: 'AND', in: ['G1', 'G2'], x: 380, y: 110, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Inverter on B, ANDed with A, then ORed with C.',
    correct: 'B',
    exp: 'NOT(1) = 0; 1 AND 0 = 0; 0 OR 1 = 1.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 1, y: 110 }, { id: 'C', val: 1, y: 175 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['B'], x: 165, y: 110 },
        { id: 'G2', type: 'AND', in: ['A', 'G1'], x: 290, y: 78 },
        { id: 'OUT', type: 'OR', in: ['G2', 'C'], x: 425, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): 4-input OR cascade: ((A OR B) OR C) OR D.',
    correct: 'B',
    exp: '((0 OR 0) OR 0) OR 1 = 1.',
    spec: {
      inputs: [
        { id: 'A', val: 0, y: 40 },
        { id: 'B', val: 0, y: 90 },
        { id: 'C', val: 0, y: 145 },
        { id: 'D', val: 1, y: 195 },
      ],
      gates: [
        { id: 'G1', type: 'OR', in: ['A', 'B'], x: 185, y: 65 },
        { id: 'G2', type: 'OR', in: ['G1', 'C'], x: 305, y: 105 },
        { id: 'OUT', type: 'OR', in: ['G2', 'D'], x: 425, y: 150, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Input A inverted before entering a NAND gate with B.',
    correct: 'A',
    exp: 'NOT(0) = 1; 1 NAND 1 = NOT(1 AND 1) = 0.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 65 }, { id: 'B', val: 1, y: 145 }],
      gates: [
        { id: 'G1', type: 'NOT', in: ['A'], x: 195, y: 65 },
        { id: 'OUT', type: 'NAND', in: ['G1', 'B'], x: 365, y: 105, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): NOR followed by NOT (acts as OR), then ANDed with C.',
    correct: 'A',
    exp: '0 NOR 0 = 1; NOT(1) = 0; 0 AND 1 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 0, y: 45 }, { id: 'B', val: 0, y: 110 }, { id: 'C', val: 1, y: 175 }],
      gates: [
        { id: 'G1', type: 'NOR', in: ['A', 'B'], x: 175, y: 78 },
        { id: 'G2', type: 'NOT', in: ['G1'], x: 300, y: 78 },
        { id: 'OUT', type: 'AND', in: ['G2', 'C'], x: 425, y: 125, isOutput: true },
      ],
    },
  },
  {
    q: 'Predict the final output (0 or 1): Cascaded XNOR gates: (A XNOR B) XNOR C.',
    correct: 'A',
    exp: '1 XNOR 0 = 0; 0 XNOR 1 = 0.',
    spec: {
      inputs: [{ id: 'A', val: 1, y: 45 }, { id: 'B', val: 0, y: 110 }, { id: 'C', val: 1, y: 175 }],
      gates: [
        { id: 'G1', type: 'XNOR', in: ['A', 'B'], x: 210, y: 78 },
        { id: 'OUT', type: 'XNOR', in: ['G1', 'C'], x: 375, y: 125, isOutput: true },
      ],
    },
  },
];

const EXTRA_15_QUESTIONS = [
  {
    q: 'Which hardware technique stores recently accessed memory data closer to the CPU to reduce access latency?',
    a: 'Virtual memory',
    b: 'Cache memory',
    c: 'Direct memory access',
    d: 'Register renaming',
    correct: 'B',
    exp: 'Cache memory keeps recently/frequently accessed data close to the CPU for fast retrieval.',
  },
  {
    q: 'What effect occurs in a MOSFET when increasing drain-to-source voltage in saturation shortens the effective conductive channel?',
    a: 'Avalanche breakdown',
    b: 'Subthreshold conduction',
    c: 'Channel-length modulation',
    d: 'Body effect',
    correct: 'C',
    exp: 'Channel-length modulation reduces effective channel length as V_DS increases in saturation.',
  },
  {
    q: 'Which destructive condition in a BJT occurs when rising junction temperature causes collector current to increase uncontrollably?',
    a: 'Early effect',
    b: 'Punch-through',
    c: 'Miller effect',
    d: 'Thermal runaway',
    correct: 'D',
    exp: 'Thermal runaway is a positive-feedback loop between junction temperature and collector current.',
  },
  {
    q: 'What phenomenon in a level-triggered JK flip-flop causes rapid, uncontrolled output toggling when both inputs are HIGH?',
    a: 'Race-around condition',
    b: 'Setup violation',
    c: 'Metastability',
    d: 'Clock skew',
    correct: 'A',
    exp: 'When J=K=1 and the clock stays HIGH longer than the propagation delay, the output toggles repeatedly (race-around).',
  },
  {
    q: 'According to the Maximum Power Transfer Theorem, how must load resistance relate to Thevenin resistance in a DC circuit?',
    a: 'Load resistance must be zero',
    b: 'Load resistance must be double',
    c: 'They must be equal',
    d: 'Load resistance must be infinite',
    correct: 'C',
    exp: 'Maximum power is transferred to the load when R_L equals R_Th.',
  },
  {
    q: 'Von Neumann architecture uses:',
    a: 'Separate memory for data and instructions',
    b: 'Shared memory for data and instructions',
    c: 'Separate processors for data and instructions',
    d: 'Multiple memories for instruction storage',
    correct: 'B',
    exp: 'Von Neumann architecture stores both program instructions and data in a single shared memory.',
  },
  {
    q: 'A very simple biasing method for a D-MOSFET is called:',
    a: 'Voltage-divider biasing',
    b: 'Self-biasing',
    c: 'Zero biasing',
    d: 'Fixed biasing',
    correct: 'C',
    exp: 'Because a D-MOSFET can conduct at V_GS = 0 V, zero biasing is the simplest biasing method.',
  },
  {
    q: 'What are the two types of Bipolar Junction Transistors (BJTs)?',
    a: 'N-channel and P-channel',
    b: 'Enhancement and Depletion',
    c: 'NPN and PNP',
    d: 'JFET and MOSFET',
    correct: 'C',
    exp: 'BJTs are fabricated in two complementary polarity types: NPN and PNP.',
  },
  {
    q: 'A Mod-10 counter is also commonly known as a:',
    a: 'Binary counter',
    b: 'Decade counter',
    c: 'Ring counter',
    d: 'Johnson counter',
    correct: 'B',
    exp: 'A Mod-10 counter counts 10 states (0 to 9) and is called a decade counter.',
  },
  {
    q: 'Superposition theorem is based on:',
    a: 'Reciprocity',
    b: 'Non-linearity',
    c: 'Linearity',
    d: 'Conservation of energy',
    correct: 'C',
    exp: 'The superposition theorem applies only to linear circuits obeying additivity and homogeneity.',
  },
  {
    q: 'Which component of a computer performs arithmetic and logical operations?',
    a: 'Control Unit',
    b: 'Arithmetic Logic Unit (ALU)',
    c: 'Memory Unit',
    d: 'Input Unit',
    correct: 'B',
    exp: 'The Arithmetic Logic Unit (ALU) executes arithmetic and bitwise/logical operations inside the CPU.',
  },
  {
    q: 'In a D-MOSFET, what happens when the gate-to-source voltage is zero?',
    a: 'The drain current is always zero',
    b: 'The channel is completely depleted',
    c: 'A drain current can flow',
    d: 'The gate-source junction becomes forward biased',
    correct: 'C',
    exp: 'A depletion-mode MOSFET is normally ON at V_GS = 0 V, allowing drain current (I_DSS) to flow.',
  },
  {
    q: 'In a common-emitter BJT configuration, which terminal is common to both the input and output circuits?',
    a: 'Collector',
    b: 'Base',
    c: 'Emitter',
    d: 'Substrate',
    correct: 'C',
    exp: 'In the common-emitter (CE) configuration, the emitter terminal is shared by input and output loops.',
  },
  {
    q: 'A 4-bit binary counter is designed as a Mod-10 counter. How many unused states are present in its 4-bit counting sequence?',
    a: '4',
    b: '6',
    c: '8',
    d: '10',
    correct: 'B',
    exp: 'A 4-bit counter has 2^4 = 16 possible states; using 10 states leaves 16 - 10 = 6 unused states.',
  },
  {
    q: 'A circuit contains three independent voltage sources. To calculate the contribution of one source using the superposition theorem, how should the other two ideal voltage sources be treated?',
    a: 'Replace them with open circuits',
    b: 'Replace them with short circuits',
    c: 'Replace them with their maximum voltage values',
    d: 'Keep both sources active',
    correct: 'B',
    exp: 'By the superposition theorem, deactivated ideal independent voltage sources are replaced by short circuits (0 V).',
  },
];

export async function seedIfEmpty() {
  const nowIso = new Date().toISOString();
  const mainQuizId = 'quiz-logic-circuit-30';

  await withTransaction(async (tx) => {
    await tx.run("DELETE FROM quizzes WHERE id IN ('quiz-sscs-2026', 'quiz-speed-sprint', 'quiz-sscs-tech-45')");

    const existingMain = await tx.get('SELECT id FROM quizzes WHERE id = ?', [mainQuizId]);
    if (!existingMain) {
      await tx.run(
        `INSERT INTO quizzes (
          id, code, title, description, instructions, timer_mode, time_limit_seconds,
          marks_per_correct, negative_marks, display_mode, starts_at, ends_at, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'stopwatch', 0, 1, 0, 'single', NULL, NULL, 'published', ?, ?)`,
        [
          mainQuizId,
          'SSCS-45',
          'SSCS Tech & Logic Championship (45 Questions)',
          'Complete 45-question competition combining 30 visual Logic Gate Circuits and 15 Computer Architecture, MOSFET/BJT, Flip-Flop & Circuit Theorem MCQs. Highest accuracy in the least completion time wins!',
          '1. Full Name and Phone Number are mandatory to register.\n2. Total 45 Questions (30 Digital Logic Circuits + 15 Electronics & Computer Architecture MCQs).\n3. No fixed cutoff timer: a real-time server stopwatch starts when you click "Start Exam Now" and records the exact minutes and seconds you take.\n4. Winner Rule: Highest correct answers wins first; ties are broken by the fastest completion time.',
          nowIso,
          nowIso,
        ]
      );
    } else {
      await tx.run(
        `UPDATE quizzes
         SET code = 'SSCS-45',
             title = 'SSCS Tech & Logic Championship (45 Questions)',
             description = 'Complete 45-question competition combining 30 visual Logic Gate Circuits and 15 Computer Architecture, MOSFET/BJT, Flip-Flop & Circuit Theorem MCQs. Highest accuracy in the least completion time wins!',
             instructions = '1. Full Name and Phone Number are mandatory to register.\n2. Total 45 Questions (30 Digital Logic Circuits + 15 Electronics & Computer Architecture MCQs).\n3. No fixed cutoff timer: a real-time server stopwatch starts when you click "Start Exam Now" and records the exact minutes and seconds you take.\n4. Winner Rule: Highest correct answers wins first; ties are broken by the fastest completion time.',
             updated_at = ?
         WHERE id = ?`,
        [nowIso, mainQuizId]
      );
    }

    const upsertSql = `
      INSERT INTO questions (
        id, quiz_id, sort_order, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, circuit_spec, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        quiz_id = excluded.quiz_id,
        sort_order = excluded.sort_order,
        question_text = excluded.question_text,
        option_a = excluded.option_a,
        option_b = excluded.option_b,
        option_c = excluded.option_c,
        option_d = excluded.option_d,
        correct_option = excluded.correct_option,
        explanation = excluded.explanation,
        circuit_spec = excluded.circuit_spec
    `;

    for (let idx = 0; idx < LOGIC_CIRCUIT_QUESTIONS.length; idx++) {
      const item = LOGIC_CIRCUIT_QUESTIONS[idx];
      await tx.run(upsertSql, [
        `lc-${idx + 1}`,
        mainQuizId,
        idx + 1,
        item.q,
        '0',
        '1',
        '',
        '',
        item.correct,
        item.exp,
        JSON.stringify(item.spec),
        nowIso,
      ]);
    }

    for (let idx = 0; idx < EXTRA_15_QUESTIONS.length; idx++) {
      const item = EXTRA_15_QUESTIONS[idx];
      await tx.run(upsertSql, [
        `eq-${idx + 1}`,
        mainQuizId,
        30 + idx + 1,
        item.q,
        item.a,
        item.b,
        item.c,
        item.d,
        item.correct,
        item.exp,
        '',
        nowIso,
      ]);
    }
  });
}
