import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { PublicCollectPage } from './pages/PublicCollectPage';
import { PublicCaseTrackPage } from './pages/PublicCaseTrackPage';

// Lazy-loaded modules (Wave 2)
const DashboardModule = lazy(() => import('./modules/DashboardModule.jsx'));
const ProcessesModule = lazy(() => import('./modules/ProcessesModule.jsx'));
const ClientsModule = lazy(() => import('./modules/ClientsModule.jsx'));
const DeadlinesModule = lazy(() => import('./modules/DeadlinesModule.jsx'));
const DocumentsModule = lazy(() => import('./modules/DocumentsModule.jsx'));
const FinanceModule = lazy(() => import('./modules/FinanceModule.jsx'));
const CalculationsModule = lazy(() => import('./modules/CalculationsModule.jsx'));
const TeamModule = lazy(() => import('./modules/TeamModule.jsx'));
const LegalAiModule = lazy(() => import('./modules/LegalAiModule.jsx'));
const JurisprudenceModule = lazy(() => import('./modules/JurisprudenceModule.jsx'));
const AutomationsModule = lazy(() => import('./modules/AutomationsModule.jsx'));
const AnalyticsModule = lazy(() => import('./modules/AnalyticsModule.jsx'));
const AdminFirmsModule = lazy(() => import('./modules/AdminFirmsModule.jsx'));

function PageLoader({ label = 'Carregando módulo...' }) {
  return (
    <div className="loading-state">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
        <PageLoader label="Verificando sessão..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/coleta/:token" element={<PublicCollectPage />} />
        <Route path="/acompanhar/:token" element={<PublicCaseTrackPage />} />

        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route
            index
            element={
              <Suspense fallback={<PageLoader />}>
                <DashboardModule />
              </Suspense>
            }
          />
          <Route
            path="processos"
            element={
              <Suspense fallback={<PageLoader />}>
                <ProcessesModule />
              </Suspense>
            }
          />
          <Route
            path="clientes"
            element={
              <Suspense fallback={<PageLoader />}>
                <ClientsModule />
              </Suspense>
            }
          />
          <Route
            path="prazos"
            element={
              <Suspense fallback={<PageLoader />}>
                <DeadlinesModule />
              </Suspense>
            }
          />
          <Route
            path="documentos"
            element={
              <Suspense fallback={<PageLoader />}>
                <DocumentsModule />
              </Suspense>
            }
          />
          <Route
            path="financeiro"
            element={
              <Suspense fallback={<PageLoader />}>
                <FinanceModule />
              </Suspense>
            }
          />
          <Route
            path="calculos"
            element={
              <Suspense fallback={<PageLoader />}>
                <CalculationsModule />
              </Suspense>
            }
          />
          <Route
            path="equipe"
            element={
              <Suspense fallback={<PageLoader />}>
                <TeamModule />
              </Suspense>
            }
          />
          <Route
            path="legal-ai"
            element={
              <Suspense fallback={<PageLoader />}>
                <LegalAiModule />
              </Suspense>
            }
          />
          <Route
            path="jurisprudencia"
            element={
              <Suspense fallback={<PageLoader />}>
                <JurisprudenceModule />
              </Suspense>
            }
          />
          <Route
            path="automacoes"
            element={
              <Suspense fallback={<PageLoader />}>
                <AutomationsModule />
              </Suspense>
            }
          />
          <Route
            path="analytics"
            element={
              <Suspense fallback={<PageLoader />}>
                <AnalyticsModule />
              </Suspense>
            }
          />
          <Route
            path="admin-escritorios"
            element={
              <Suspense fallback={<PageLoader />}>
                <AdminFirmsModule />
              </Suspense>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
