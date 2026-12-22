import React, { useEffect } from 'react';
import { Router } from './router';
import { useLocation, useNavigate } from './routerContext';
import { isAuthenticated } from './services/auth';
import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage';
import Dashboard from './pages/Dashboard';
import NotFoundPage from './pages/NotFoundPage';

function AppContent() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const authed = isAuthenticated();

  useEffect(() => {
    // Deterministic route protection
    if (!authed) {
      if (pathname === '/' || pathname === '/app') {
        navigate('/login', { replace: true });
      }
    } else {
      if (pathname === '/login') {
        navigate('/', { replace: true });
      }
    }
  }, [authed, pathname, navigate]);

  // If unauthenticated
  if (!authed) {
    if (pathname === '/login' || pathname === '/' || pathname === '/app') {
      return <LoginPage />;
    }
    return <NotFoundPage />;
  }

  // If authenticated
  if (pathname === '/' || pathname === '/login') {
    return <HomePage />;
  }

  if (pathname === '/app') {
    return <Dashboard />;
  }

  // 404 Fallback for any unknown route
  return <NotFoundPage />;
}

function App() {
  return (
    <Router>
      <div className="min-h-screen font-sans selection:bg-[#8C78C0]/30 selection:text-[#40355F]">
        <AppContent />
      </div>
    </Router>
  );
}

export default App;
