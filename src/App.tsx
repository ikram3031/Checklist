import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { ChecklistDetailPage } from './pages/ChecklistDetailPage';
import { LoginPage } from './pages/LoginPage';
import { PersonalListPage } from './pages/PersonalListPage';
import { PersonalNotePage } from './pages/PersonalNotePage';
import { TopicBoardPage } from './pages/TopicBoardPage';
import { WorkspaceIndexPage } from './pages/WorkspaceIndexPage';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { authLoading, user } = useWorkspace();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-5 w-36 rounded bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <WorkspaceProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<WorkspaceIndexPage />} />
            <Route path="/topics/:id" element={<TopicBoardPage />} />
            <Route path="/checklists/:id" element={<ChecklistDetailPage />} />
            <Route path="/notes/:id" element={<PersonalNotePage />} />
            <Route path="/personal-lists/:id" element={<PersonalListPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </WorkspaceProvider>
    </BrowserRouter>
  );
}
