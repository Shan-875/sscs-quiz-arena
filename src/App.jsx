import React, { useCallback, useEffect, useState } from 'react';
import Header from './components/Header';
import LobbyView from './components/LobbyView';
import ParticipantArena from './components/ParticipantArena';
import LeaderboardView from './components/LeaderboardView';
import AdminDashboard from './components/AdminDashboard';
import { apiRequest } from './utils/api';

function loadSessionTokens() {
  try {
    return JSON.parse(localStorage.getItem('sscs_attempt_tokens') || '{}');
  } catch {
    return {};
  }
}

function getRouteFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin') return { portal: 'admin', view: 'admin' };
  if (path === '/leaderboard') return { portal: 'exam', view: 'leaderboard' };
  return { portal: 'exam', view: 'lobby' };
}

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('sscs_theme');
    return saved ? saved === 'dark' : true;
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
    const onPopState = () => {
      const next = getRouteFromLocation();
      setPortalMode(next.portal);
      setActiveView(next.view);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((view) => {
    let targetPath = '/exam';
    let targetPortal = 'exam';
    if (view === 'admin') {
      targetPath = '/admin';
      targetPortal = 'admin';
    } else if (view === 'leaderboard') {
      targetPath = '/leaderboard';
    }
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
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

      // Support ?code=LOGIC-30 deep link straight into the exam registration
      const params = new URLSearchParams(window.location.search);
      const codeParam = params.get('code');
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
    if (window.location.pathname !== '/exam') {
      window.history.pushState({}, '', '/exam');
    }
  }

  function handleOpenLeaderboard(quizId) {
    if (quizId) setSelectedQuizId(quizId);
    navigateTo('leaderboard');
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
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

      <main className="pb-16">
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
    </div>
  );
}
