import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import { Toaster } from 'react-hot-toast';

import { AuthProvider } from '@/contexts/AuthContext';
import { Layout } from '@/components/Layout';
import { ProtectedRoute } from '@/components/ProtectedRoute';

// Pages
import LoginPage from '@/pages/LoginPage';
import RegisterPage from '@/pages/RegisterPage';
import DashboardPage from '@/pages/DashboardPage';
import WorkflowsPage from '@/pages/WorkflowsPage';
import WorkflowRunsPage from '@/pages/WorkflowRunsPage';
import NodesPage from '@/pages/NodesPage';
import DependenciesPage from '@/pages/DependenciesPage';
import WorkflowCanvasPage from '@/pages/WorkflowCanvasPage';
import ChatPage from '@/pages/ChatPage';
import LibraryPage from '@/pages/LibraryPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Router>
          <div className="min-h-screen bg-background">
            <Routes>
              {/* Public routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              {/* Protected routes */}
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/chat" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="workflows" element={<WorkflowsPage />} />
                <Route path="workflows/:workflowId/runs" element={<WorkflowRunsPage />} />
                <Route path="nodes" element={<NodesPage />} />
                <Route path="dependencies" element={<DependenciesPage />} />
                <Route path="library" element={<LibraryPage />} />
                {/* Full-screen AI Workspace routes */}
                <Route path="chat" element={<ChatPage />} />
                <Route path="chat/:threadId" element={<ChatPage />} />
              </Route>

              {/* Full-screen canvas route (no layout wrapper) */}
              <Route
                path="/canvas"
                element={
                  <ProtectedRoute>
                    <WorkflowCanvasPage />
                  </ProtectedRoute>
                }
              />

              {/* Catch all route */}
              <Route path="*" element={<Navigate to="/chat" replace />} />
            </Routes>
          </div>
          <Toaster position="top-right" />
        </Router>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App; 
