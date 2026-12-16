import React, { useCallback, useEffect, useState } from 'react';
import Header from './components/Header';
import LobbyView from './components/LobbyView';
import ParticipantArena from './components/ParticipantArena';
import LeaderboardView from './components/LeaderboardView';
import AdminDashboard from './components/AdminDashboard';
import { apiRequest } from './utils/api';

const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const IS_GITHUB_PAGES = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');

function loadSessionTokens() {
  try {
    return JSON.parse(localStorage.getItem('sscs_attempt_tokens') || '{}');
  } catch {
    return {};
  }
}

function getRouteFromLocation() {
  const hash = window.location.hash || '';
  const hashRoute = hash.startsWith('#') ? hash.slice(1).split('?')[0].replace(/\/+$/, '') : '';
  if (hashRoute === '/admin') return { portal: 'admin', view: 'admin' };
  if (hashRoute === '/leaderboard') return { portal: 'exam', view: 'leaderboard' };
  if (hashRoute === '/exam') return { portal: 'exam', view: 'lobby' };

  let path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (BASE_PATH && path.startsWith(BASE_PATH)) {
    path = path.slice(BASE_PATH.length) || '/';
  }
  if (path === '/admin') return { portal: 'admin', view: 'admin' };
  if (path === '/leaderboard') return { portal: 'exam', view: 'leaderboard' };
  return { portal: 'exam', view: 'lobby' };
}

function getCodeParamFromLocation() {
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('code')) return searchParams.get('code');
  const hash = window.location.hash || '';
  const qIdx = hash.indexOf('?');
  if (qIdx !== -1) {
    return new URLSearchParams(hash.slice(qIdx + 1)).get('code');
  }
  return null;
}

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('sscs_theme');
    return saved ? saved === 'dark' : false;
  });

  const initialRoute = getRouteFromLocation();
  const [portalMode, setPortalMode] = useState(initialRoute.portal);
  const [activeView, setActiveView] = useState(initialRoute.view);
  const [quizzes, setQuizzes] = useState([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [selectedQuizId, setSelectedQuizId] = useState(null);
  const [attemptTokens, setAttemptTokens] = useState(loadSessionTokens);
  const [isQuizLocked, setIsQuizLocked] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('sscs_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    const syncRoute = () => {
      const next = getRouteFromLocation();
      setPortalMode(next.portal);
      setActiveView(next.view);
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const navigateTo = useCallback((view) => {
    let subRoute = '/exam';
    let targetPortal = 'exam';
    if (view === 'admin') {
      subRoute = '/admin';
      targetPortal = 'admin';
    } else if (view === 'leaderboard') {
      subRoute = '/leaderboard';
    }

    if (IS_GITHUB_PAGES) {
      window.location.hash = `#${subRoute}`;
    } else {
      const targetPath = `${BASE_PATH}${subRoute}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    setPortalMode(targetPortal);
    setActiveView(view);
  }, []);

  const fetchQuizzes = useCallback(async () => {
    try {
      const data = await apiRequest('/api/quizzes');
      const list = data.quizzes || [];
      setQuizzes(list);
      if (!selectedQuizId && list.length > 0) {
        setSelectedQuizId(list[0].id);
      }

      const codeParam = getCodeParamFromLocation();
      if (codeParam) {
        const match = list.find((q) => q.code.toUpperCase() === codeParam.trim().toUpperCase());
        if (match) {
          setSelectedQuizId(match.id);
          setPortalMode('exam');
          setActiveView('arena');
        }
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingQuizzes(false);
    }
  }, [selectedQuizId]);

  useEffect(() => {
    fetchQuizzes();
  }, [fetchQuizzes]);

  function handleTokenChange(quizId, token) {
    setAttemptTokens((prev) => {
      const next = { ...prev };
      if (token) next[quizId] = token;
      else delete next[quizId];
      localStorage.setItem('sscs_attempt_tokens', JSON.stringify(next));
      return next;
    });
  }

  function handleJoinQuiz(quizId) {
    setSelectedQuizId(quizId);
    setPortalMode('exam');
    setActiveView('arena');
    if (IS_GITHUB_PAGES) {
      window.location.hash = '#/exam';
    } else if (window.location.pathname !== `${BASE_PATH}/exam`) {
      window.history.pushState({}, '', `${BASE_PATH}/exam`);
    }
  }

  function handleOpenLeaderboard(quizId) {
    if (quizId) setSelectedQuizId(quizId);
    navigateTo('leaderboard');
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        portalMode={portalMode}
        activeView={activeView}
        onNavigate={(view) => {
          navigateTo(view);
          if (view === 'lobby' || view === 'leaderboard') fetchQuizzes();
        }}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        isQuizLocked={isQuizLocked}
      />

      <main className="flex-1 pb-12">
        {activeView === 'lobby' && (
          <LobbyView
            quizzes={quizzes}
            loading={loadingQuizzes}
            onJoinQuiz={handleJoinQuiz}
            onOpenLeaderboard={handleOpenLeaderboard}
          />
        )}

        {activeView === 'arena' && selectedQuizId && (
          <ParticipantArena
            quizId={selectedQuizId}
            initialToken={attemptTokens[selectedQuizId] || null}
            onTokenChange={handleTokenChange}
            onExitToLobby={() => {
              fetchQuizzes();
              navigateTo('lobby');
            }}
            onOpenLeaderboard={handleOpenLeaderboard}
            onLockChange={setIsQuizLocked}
          />
        )}

        {activeView === 'leaderboard' && (
          <LeaderboardView
            quizzes={quizzes}
            selectedQuizId={selectedQuizId}
            onSelectQuiz={(id) => setSelectedQuizId(id)}
            onJoinQuiz={handleJoinQuiz}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            onQuizzesChanged={fetchQuizzes}
            onOpenLeaderboard={handleOpenLeaderboard}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>SSCS Examination Portal &bull; Online Timed Assessment System</span>
          <span>All examination timestamps are recorded and verified by the server.</span>
        </div>
      </footer>
    </div>
  );
}
