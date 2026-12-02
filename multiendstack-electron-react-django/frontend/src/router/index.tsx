import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { safeReturnPath } from '@/store/session';
import { useAdmin } from '@/store/app';
import { AdminLayout } from '@/layout/AdminLayout';
import { LoginPage } from '@/views/login';

export function AppRouter() {
  const state = useAdmin();
  const location = useLocation();
  return (
    <Routes>
      <Route
        path="/login"
        element={
          state.user ? (
            <Navigate to={safeReturnPath(new URLSearchParams(location.search).get('redirect'))} replace />
          ) : (
            <LoginPage />
          )
        }
      />
      <Route
        path="*"
        element={
          state.user ? (
            <AdminLayout />
          ) : (
            <Navigate to={'/login?redirect=' + encodeURIComponent(location.pathname + location.search)} replace />
          )
        }
      />
    </Routes>
  );
}
