import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { AppStateProvider } from './context/AppStateContext';
import { GuestOnly, RequireAuth } from './components/auth/RouteGuards';
import { AppShell } from './components/layout/AppShell';
import { getRouteMeta } from './components/layout/nav';
import { APP_NAME, APP_TAGLINE } from './lib/brand';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { AssistantPage } from './pages/AssistantPage';
import { StandardsPage } from './pages/StandardsPage';
import { StandardDetailPage } from './pages/StandardDetailPage';
import { CertificationPage } from './pages/CertificationPage';
import { ComparePage } from './pages/ComparePage';
import { GuidesPage } from './pages/GuidesPage';
import { ServicesPage } from './pages/ServicesPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminKnowledgePage } from './pages/AdminKnowledgePage';
import { AdminStandardsPage } from './pages/AdminStandardsPage';
import { NotFoundPage } from './pages/NotFoundPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function DocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    let title = `${APP_NAME} – ${APP_TAGLINE}`;
    if (pathname === '/login') {
      title = `Sign in · ${APP_NAME}`;
    } else if (pathname === '/register') {
      title = `Create account · ${APP_NAME}`;
    } else if (pathname !== '/') {
      const meta = getRouteMeta(pathname);
      if (meta.title !== APP_NAME) {
        title = `${meta.title} · ${APP_NAME}`;
      } else if (pathname !== '/app' && pathname !== '/app/') {
        title = `Page not found · ${APP_NAME}`;
      }
    }
    document.title = title;
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <ScrollToTop />
        <DocumentTitle />
        <AuthProvider>
          <AppStateProvider>
            <Routes>
            <Route path="/" element={<LandingPage />} />

            <Route element={<GuestOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route element={<RequireAuth />}>
              <Route path="/app" element={<AppShell />}>
                <Route index element={<DashboardPage />} />
                <Route path="assistant" element={<AssistantPage />} />
                <Route path="standards" element={<StandardsPage />} />
                <Route path="standards/:standardId" element={<StandardDetailPage />} />
                <Route path="certification" element={<CertificationPage />} />
                <Route path="compare" element={<ComparePage />} />
                <Route path="guides" element={<GuidesPage />} />
                <Route path="services" element={<ServicesPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="admin/knowledge" element={<AdminKnowledgePage />} />
                <Route path="admin/standards" element={<AdminStandardsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </AppStateProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
