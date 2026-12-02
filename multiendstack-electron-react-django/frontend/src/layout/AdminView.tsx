import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { admin, allowedMenu, pagePermissions } from '@/store/session';
import { menuDestination, menuTitle, safeExternalAddress } from '@/utils/navigation';
import { pruneCachedPaths, rememberCachedPath } from '@/utils/page-cache';
import { useAdmin } from '@/store/app';
import { features } from '@/config/features';
import { UiButton } from '@/ui';

const registry = {
  users: lazy(() => import('@/views/system/users/index').then((module) => ({ default: module.UsersPage }))),
  roles: lazy(() => import('@/views/system/roles/index').then((module) => ({ default: module.RolesPage }))),
  menus: lazy(() => import('@/views/system/menus/index').then((module) => ({ default: module.MenusPage }))),
  departments: lazy(() =>
    import('@/views/system/departments/index').then((module) => ({ default: module.DepartmentsPage })),
  ),
  'database-settings': lazy(() =>
    import('@/views/system/database/index').then((module) => ({ default: module.DatabaseSettingsPage })),
  ),
  settings: lazy(() => import('@/views/settings/index').then((module) => ({ default: module.SettingsPage }))),
  profile: lazy(() => import('@/views/profile/index').then((module) => ({ default: module.ProfilePage }))),
  dashboard: lazy(() =>
    import('@/views/dashboard/index').then((module) => ({ default: module.DashboardPage })),
  ),
  'ai-settings': lazy(() =>
    import('@/views/ai/settings/index').then((module) => ({ default: module.AiSettingsPage })),
  ),
  'ai-chat': lazy(() =>
    import('@/views/ai/chat/index').then((module) => ({ default: module.AiChatPage })),
  ),
  ...(features.observability
    ? {
        observability: lazy(() =>
          import('@/views/observability/index').then((module) => ({ default: module.ObservabilityPage })),
        ),
      }
    : {}),
  ...(features.microRegistry
    ? {
        'micro-registry': lazy(() =>
          import('@/views/micro-registry/index').then((module) => ({ default: module.MicroRegistryPage })),
        ),
      }
    : {}),
  ...(features.desktopDiag
    ? {
        'desktop-diag': lazy(() =>
          import('@/views/desktop-diag/index').then((module) => ({ default: module.DesktopDiagPage })),
        ),
      }
    : {}),
  ...(features.aiStudio
    ? {
        'ai-studio': lazy(() =>
          import('@/views/ai/studio/index').then((module) => ({ default: module.AiStudioPage })),
        ),
      }
    : {}),
  ...(features.plugins
    ? {
        plugins: lazy(() =>
          import('@/views/admin/plugins/index').then((module) => ({ default: module.PluginsPage })),
        ),
      }
    : {}),
  ...(features.webhooks
    ? {
        webhooks: lazy(() =>
          import('@/views/admin/webhooks/index').then((module) => ({ default: module.WebhooksPage })),
        ),
      }
    : {}),
  ...(features.messageChannel
    ? {
        'message-channels': lazy(() =>
          import('@/views/admin/message-channels/index').then((module) => ({
            default: module.MessageChannelsPage,
          })),
        ),
      }
    : {}),
};
const ProfilePage = registry.profile;
const pageLoading = (
  <div className="status-line" role="status">
    正在加载页面…
  </div>
);
const known: Record<string, string> = {
  '/dashboard': 'dashboard',
  '/system/users': 'users',
  '/system/roles': 'roles',
  '/system/menus': 'menus',
  '/system/departments': 'departments',
  '/system/database': 'database-settings',
  ...(features.observability ? { '/observability': 'observability' } : {}),
  ...(features.microRegistry ? { '/micro-registry': 'micro-registry' } : {}),
  ...(features.desktopDiag ? { '/desktop-diag': 'desktop-diag' } : {}),
  ...(features.aiStudio ? { '/ai/studio': 'ai-studio' } : {}),
  ...(features.plugins ? { '/admin/plugins': 'plugins' } : {}),
  ...(features.webhooks ? { '/admin/webhooks': 'webhooks' } : {}),
  ...(features.messageChannel ? { '/admin/message-channels': 'message-channels' } : {}),
};

function PageShell({
  cacheKey,
  active,
  children,
}: {
  cacheKey: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div className="page-cache-host" hidden={!active} data-cache-key={cacheKey}>
      {children}
    </div>
  );
}

export function AdminView() {
  const state = useAdmin();
  const location = useLocation();
  const navigate = useNavigate();
  const menu =
    state.menus.find((item) => item.path === location.pathname && item.type !== 'button') ??
    state.menus.find((item) => item.type === 'page' && item.meta?.activePath === location.pathname);
  const [iframeFailed, setIframeFailed] = useState(false);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [cachedPaths, setCachedPaths] = useState<string[]>([]);
  const [cacheEpoch, setCacheEpoch] = useState(0);
  const [previousUserId, setPreviousUserId] = useState(state.user?.id);

  useEffect(() => {
    setIframeFailed(false);
    setIframeLoading(true);
  }, [menu?.id]);

  useEffect(() => {
    if (!menu) return;
    if (menu.type === 'directory') {
      const destination = menuDestination(menu, state.menus);
      if (destination !== location.pathname) navigate(destination, { replace: true });
      return;
    }
    if (menu.type === 'external') {
      const href = safeExternalAddress(menu.meta?.externalUrl);
      if (href) window.open(href, '_blank', 'noopener,noreferrer');
      navigate('/profile', { replace: true });
    }
  }, [menu, location.pathname, navigate, state.menus]);

  useEffect(() => {
    if (previousUserId && state.user?.id !== previousUserId) {
      setCachedPaths([]);
      setCacheEpoch((value) => value + 1);
    }
    setPreviousUserId(state.user?.id);
  }, [state.user?.id, previousUserId]);

  const shouldCache = !!menu?.meta?.keepAlive && !!menu && menu.type !== 'directory' && menu.type !== 'button' && menu.type !== 'iframe' && menu.type !== 'external';
  useEffect(() => {
    setCachedPaths((previous) =>
      pruneCachedPaths(
        rememberCachedPath(previous, location.pathname, shouldCache),
        state.menus,
        (path) => {
          const item = state.menus.find((menuItem) => menuItem.path === path);
          return !!item && allowedMenu(item);
        },
      ),
    );
  }, [location.pathname, shouldCache, state.menus]);

  const motionClass = useMemo(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return '';
    const enter = menu?.meta?.enterTransition;
    const leave = menu?.meta?.leaveTransition;
    if (enter === 'fade' || enter === 'slide') return `page-${enter}`;
    if (leave === 'fade' || leave === 'slide') return `page-${leave}`;
    return '';
  }, [menu?.meta?.enterTransition, menu?.meta?.leaveTransition]);

  if (location.pathname === '/')
    return (
      <Navigate
        to={state.menus.find((item) => item.visible && allowedMenu(item))?.path ?? '/profile'}
        replace
      />
    );

  if (location.pathname === '/profile' && !shouldCache)
    return (
      <Suspense fallback={pageLoading}>
        <ProfilePage />
      </Suspense>
    );

  const permission = pagePermissions[known[location.pathname] ?? ''];
  if (menu ? !allowedMenu(menu) : permission && !admin.can(permission))
    return (
      <section className="error-page">
        <div className="error-code">403</div>
        <h1>暂时没有访问权限</h1>
        <p>请联系管理员为你的角色配置访问权限。</p>
        <Link to="/profile">查看个人资料 →</Link>
      </section>
    );

  if (menu?.type === 'iframe') {
    const iframeSrc = safeExternalAddress(menu.meta?.externalUrl) ?? '';
    return (
      <section className="iframe-page">
        <header className="page-heading">
          <h1>{menuTitle(menu)}</h1>
          <p>安全嵌入外部页面，不会携带会话或 CSRF 令牌。</p>
        </header>
        {!iframeSrc ? (
          <div className="panel empty" role="alert">
            嵌入地址无效或未在可信白名单中。
          </div>
        ) : iframeFailed ? (
          <div className="panel empty" role="alert">
            嵌入页面加载失败。
            <UiButton
              kind="text"
              className="text-button"
              onClick={() => {
                setIframeFailed(false);
                setIframeLoading(true);
              }}
            >
              重试
            </UiButton>
          </div>
        ) : (
          <div className="iframe-shell">
            {iframeLoading && menu.meta?.frameLoading !== false ? (
              <div className="status-line" role="status">
                正在加载嵌入页面…
              </div>
            ) : null}
            <iframe
              key={iframeSrc}
              className="iframe-frame"
              src={iframeSrc}
              title="嵌入页面"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
              onLoad={() => setIframeLoading(false)}
              onError={() => {
                setIframeFailed(true);
                setIframeLoading(false);
              }}
            />
          </div>
        )}
      </section>
    );
  }

  if (menu?.type === 'directory')
    return (
      <div className="status-line" role="status">
        正在跳转到授权子页面…
      </div>
    );

  const pageComponentKey =
    location.pathname === '/profile' ? 'profile' : (menu?.pageKey as keyof typeof registry | undefined);
  const Component = pageComponentKey ? registry[pageComponentKey] : undefined;
  const cacheEntries = shouldCache
    ? Array.from(new Set([location.pathname, ...cachedPaths])).slice(0, 8)
    : [location.pathname];

  if (Component && (location.pathname === '/profile' || (menu && menu.type !== 'button' && menu.type !== 'external'))) {
    if (!shouldCache) {
      return (
        <div className={`page-cache-host ${motionClass}`}>
          <Suspense fallback={pageLoading}>
            {location.pathname === '/profile' ? <ProfilePage /> : <Component />}
          </Suspense>
        </div>
      );
    }
    return (
      <div className={motionClass}>
        {cacheEntries.map((path) => {
          const cachedMenu = state.menus.find((item) => item.path === path);
          const key = path === '/profile' ? 'profile' : (cachedMenu?.pageKey as keyof typeof registry | undefined);
          const Cached = key ? registry[key] : undefined;
          if (!Cached) return null;
          const cacheKey = `${cacheEpoch}:${path}`;
          return (
            <PageShell key={cacheKey} cacheKey={cacheKey} active={path === location.pathname}>
              <Suspense fallback={pageLoading}>{path === '/profile' ? <ProfilePage /> : <Cached />}</Suspense>
            </PageShell>
          );
        })}
      </div>
    );
  }

  if (menu?.pageKey === 'generic')
    return (
      <section>
        <header className="page-heading">
          <h1>{menu.title}</h1>
          <p>这是通过菜单配置创建的页面入口。</p>
        </header>
        <div className="panel empty">在页面组件注册表中添加业务组件，即可接入此路由。</div>
      </section>
    );
  return (
    <section className="error-page">
      <div className="error-code">404</div>
      <h1>页面不存在</h1>
      <p>页面地址可能已更新，请从导航重新进入。</p>
      <Link to="/">返回工作空间 →</Link>
    </section>
  );
}
