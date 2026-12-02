import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useMultiEndStack, useSession } from './index.js';
export function RequireSession({ children, permissions = [], loginPath = '/login', forbiddenPath = '/forbidden' }: { children?: ReactNode; permissions?: readonly string[]; loginPath?: string; forbiddenPath?: string }) {
  const session = useSession(); const runtime = useMultiEndStack(); const location = useLocation();
  if (!session.authenticated) return <Navigate to={loginPath} replace state={{ redirect: location.pathname + location.search }} />;
  if (!runtime.session.can(permissions)) return <Navigate to={forbiddenPath} replace />;
  return children ?? <Outlet />;
}
export { BrowserRouter, MemoryRouter, Navigate, Outlet, Route, Routes, Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
