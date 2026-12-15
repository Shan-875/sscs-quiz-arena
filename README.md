# SSCS Quiz Arena — Logic Circuit Challenge

Timed Quiz Competition Platform featuring **30 Logic Circuit Challenge** questions with visual SVG circuit diagrams, **No Time Limit (Least Time Wins)** server-synced stopwatch mode, live SSE leaderboard, and separate **Exam Portal** (`/exam`) and **Admin Portal** (`/admin`).

## Portals
- **Exam Portal:** `/exam` (Direct Logic Circuit Exam: `/exam?code=LOGIC-30`)
- **Live Leaderboard:** `/leaderboard`
- **Admin Portal:** `/admin`

## Local Run
```bash
npm install
npm run build
npm start
```

## Push to GitHub (`https://github.com/Shan-875`)
```bash
gh auth login
gh repo create Shan-875/sscs-quiz-arena --public --source=. --remote=origin --push
```

> **Hosting Note:** Because this platform uses a Node.js + Express + SQLite backend (`server/index.js`) for server-side timer accuracy and shared real-time leaderboards across participants, deploy the GitHub repository to a Node host such as **Render** (using the included `render.yaml`) or **Railway** to get live public `/exam` and `/admin` URLs. GitHub Pages only serves static files and cannot run Node.js/SQLite.
