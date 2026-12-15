# SSCS Quiz Arena — Logic Circuit Challenge

Timed Quiz Competition Platform featuring **30 Logic Circuit Challenge** questions with visual SVG circuit diagrams, **No Time Limit (Least Time Wins)** server-synced stopwatch mode, live SSE leaderboard, and separate **Exam Portal** (`/exam`) and **Admin Portal** (`/admin`).

## Repository Setup Details (GitHub: `Shan-875`)
- **Repository Name:** `sscs-quiz-arena`
- **Visibility:** Public
- **Default Branch:** `main`
- **GitHub URL:** `https://github.com/Shan-875/sscs-quiz-arena`

### Push From Local Folder
```powershell
cd "C:\Users\USER\.gemini\antigravity\scratch\sscs-quiz-arena"
git remote add origin https://github.com/Shan-875/sscs-quiz-arena.git
git push -u origin main
```

## Public Hosting Details (Render — Node.js + SQLite)
Because this app uses a Node.js + Express + SQLite backend (`server/index.js`) for server-side timer recording and shared live leaderboards across all devices, deploy the GitHub repository on **Render** (`https://render.com` → **New +** → **Web Service** or **Blueprint**):
- **Build Command:** `npm install --include=dev && npm run build`
- **Start Command:** `npm start`
- **Environment Variable:** `ADMIN_PIN` = `sscsadmin123@12`

Once deployed, your two live links will be:
- **Exam Link:** `https://<your-service-name>.onrender.com/exam` (Direct 30-circuit form: `/exam?code=LOGIC-30`)
- **Admin Link:** `https://<your-service-name>.onrender.com/admin`
- **Live Leaderboard:** `https://<your-service-name>.onrender.com/leaderboard`
