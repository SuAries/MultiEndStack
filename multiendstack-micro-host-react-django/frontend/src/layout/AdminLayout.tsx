import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin, allowedMenu } from '@/store/session';
import { menuTitle, resolveShellTitle, safeExternalAddress, visibleNavigation } from '@/utils/navigation';
import { closeVisit, readSidebarCollapsed, toggleFullscreen, visitPage, writeSidebarCollapsed, type PageVisit } from '@/utils/layout';
import { emitOpenSearch, onCloseShellOverlays, onOpenSearch } from '@/utils/shell-overlays';
import { useAdmin } from '@/store/app';
import { AppIcon } from '@/components/AppIcon';
import { AppDialog } from '@/components/AppDialog';
import { AppearanceDock } from '@/components/AppearanceDock';
import { UiButton, UiInput, libraryName } from '@/ui';
import { AdminView } from '@/layout/AdminView';
export function AdminLayout() {
  const state = useAdmin();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobile, setMobile] = useState(false);
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed);
  const [closedGroups,setClosedGroups] = useState<number[]>([]);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState('');
  const [visits, setVisits] = useState<PageVisit[]>([]);
  const activeMenu =
    state.menus.find((item) => item.path === location.pathname && item.type !== 'button') ??
    state.menus.find((item) => item.type === 'page' && item.meta?.activePath === location.pathname);
  const title = resolveShellTitle(location.pathname, activeMenu);
  const visibleMenus = visibleNavigation(state.menus, admin.can,closedGroups).filter((item) => item.path !== '/settings');
  const searchResults = visibleNavigation(state.menus,admin.can)
    .filter(item=>item.type!=='directory'&&item.type!=='external'&&item.path!=='/settings')
    .filter(item => item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  useEffect(() => {
    const stopClose = onCloseShellOverlays((except) => {
      if (except !== 'search') setSearch(false);
    });
    const stopOpen = onOpenSearch(() => setSearch(true));
    return () => {
      stopClose();
      stopOpen();
    };
  }, []);
  useEffect(() => {
    setMobile(false);
    setSearch(false);
    setVisits((previous) => {
      const visible = previous.filter((tab) => {
        if (tab.path === '/profile') return true;
        if (tab.path === '/settings') return false;
        const item = state.menus.find((menu) => menu.path === tab.path);
        return !!item && !item.meta?.hiddenTag && allowedMenu(item);
      });
      return (activeMenu || location.pathname === '/profile') &&
        !activeMenu?.meta?.hiddenTag &&
        location.pathname !== '/settings'
        ? visitPage(visible, location.pathname, title, !!activeMenu?.meta?.fixedTag)
        : visible;
    });
    document.title = `${title} | MultiEndStack`;
  }, [location.pathname, title, state.menus, activeMenu]);
  useEffect(() => {
    if (!state.user) setVisits([]);
  }, [state.user]);
  useEffect(() => writeSidebarCollapsed(collapsed), [collapsed]);
  async function logout() {
    try { await api.logout(); admin.clear(); navigate('/login', { replace: true }); }
    catch (cause) { reportError(cause); }
  }
  async function theme() {
    try { await admin.saveSettings({ ...state.settings, theme: state.settings.theme === 'light' ? 'dark' : 'light' }); }
    catch (cause) { reportError(cause); }
  }
  async function fullscreen() {
    try { await toggleFullscreen(); } catch (cause) { reportError(cause); }
  }
  function closeTab(path: string) {
    const result = closeVisit(visits, path, location.pathname);
    setVisits(result.visits);
    if (result.next !== location.pathname) navigate(result.next);
  }
  return (
    <div className={`app-shell ${state.settings.layout === 'horizontal' ? 'horizontal' : ''} ${collapsed && state.settings.layout !== 'horizontal' ? 'collapsed' : ''} ${mobile ? 'mobile-open' : ''}`}>
      <a className="skip-link" href="#workspace">跳至页面内容</a>
      {mobile && <button className="mobile-backdrop" aria-label="关闭导航" onClick={() => setMobile(false)} />}
      <aside className="sidebar" aria-label="工作空间导航">
        <Link className="brand" to="/"><img src="/assets/logo.svg" alt="MultiEndStack" /><span>MultiEndStack</span></Link>
        <nav id="primary-navigation" className="side-nav" aria-label="主导航">
          {visibleMenus.map(item => item.type==='directory' ? <button key={item.id} className="nav-link" title={menuTitle(item)} aria-expanded={!closedGroups.includes(item.id)} onClick={()=>setClosedGroups(closedGroups.includes(item.id)?closedGroups.filter(id=>id!==item.id):[...closedGroups,item.id])}><AppIcon name={item.icon} /><span>{menuTitle(item)}</span><AppIcon name="arrow" className="nav-arrow" /></button> : item.type==='external' && safeExternalAddress(item.meta?.externalUrl) ? <a key={item.id} className="nav-link" href={safeExternalAddress(item.meta?.externalUrl)} target="_blank" rel="noopener noreferrer"><AppIcon name={item.icon} /><span>{menuTitle(item)}</span></a> : <Link key={item.id} to={item.path} title={menuTitle(item)} style={state.settings.layout === 'vertical' && !collapsed ? { paddingLeft: 20 + item.depth * 18 } : undefined} className={`nav-link ${(activeMenu?.meta?.activePath||location.pathname) === item.path ? 'selected' : ''} ${item.parentId ? 'depth-1' : ''}`} aria-current={location.pathname === item.path ? 'page' : undefined}><AppIcon name={item.icon} /><span>{menuTitle(item)}</span></Link>)}
        </nav>
        <div className="sidebar-bottom"><UiButton kind="text" className="icon-button" aria-label={collapsed ? '展开侧栏' : '折叠侧栏'} aria-expanded={!collapsed} aria-controls="primary-navigation" onClick={() => setCollapsed(!collapsed)}><AppIcon name="fold" /></UiButton></div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <UiButton kind="text" className="icon-button nav-toggle" aria-label="切换导航" aria-expanded={mobile} aria-controls="primary-navigation" onClick={() => window.innerWidth <= 760 ? setMobile(!mobile) : setCollapsed(!collapsed)}><AppIcon name="menu" /></UiButton>
          <nav className="breadcrumb" aria-label="当前位置"><Link to="/">首页</Link><span>/</span><strong>{title}</strong></nav>
          <div className="top-actions">
            <UiButton kind="text" className="icon-button" aria-label="搜索页面" onClick={() => { emitOpenSearch(); setSearch(true); }}><AppIcon name="search" /></UiButton>
            <UiButton kind="text" className="icon-button fullscreen-button" aria-label="切换全屏" onClick={() => void fullscreen()}><AppIcon name="expand" /></UiButton>
            <UiButton kind="text" className="icon-button theme-button" aria-label="切换深浅主题" onClick={() => void theme()}><AppIcon name="sun" /></UiButton>
            <Link className="avatar" to="/profile" aria-label="个人资料"><img className="avatar-circle" src="/assets/avatar.svg" alt="" /><span className="user-name">{state.user?.displayName}</span></Link>
            <UiButton kind="text" className="icon-button" aria-label="退出登录" onClick={() => void logout()}><AppIcon name="logout" /></UiButton>
          </div>
        </header>
        {state.settings.tags && <div className="tabs-bar"><nav className="tabs" aria-label="已访问页面">{visits.map(tab => <div key={tab.path} className={`tab ${tab.path === location.pathname ? 'selected' : ''}`}><Link to={tab.path} aria-current={tab.path === location.pathname ? 'page' : undefined}>{state.menus.find(menu => menu.path === tab.path)?.title ?? tab.title}</Link>{visits.length > 1 && !tab.fixed && <UiButton kind="text" className="tab-close" aria-label={'关闭页签 ' + tab.title} onClick={() => closeTab(tab.path)}><AppIcon name="close" /></UiButton>}</div>)}</nav><div className="tab-actions"><UiButton kind="text" className="icon-button" aria-label="重新加载当前页面" onClick={() => navigate(0)}><AppIcon name="refresh" /></UiButton><UiButton kind="text" className="icon-button" aria-label="关闭其他页签" onClick={() => setVisits(visits.filter(tab => tab.path === location.pathname || tab.fixed))}><AppIcon name="layers" /></UiButton></div></div>}
        <main id="workspace" className="workspace" tabIndex={-1}>
<AdminView /></main>
        <footer className="app-footer">© 2026 MultiEndStack</footer>
      </div>
      {search && <AppDialog title="搜索页面" onClose={() => setSearch(false)}><div className="modal-body"><label className="field"><span>页面名称</span><UiInput type="search" value={query} onChange={setQuery} placeholder="输入页面名称" aria-label="页面名称" /></label><nav className="search-results" aria-label="搜索结果">{searchResults.map(item => <Link key={item.id} to={item.path} onClick={() => setSearch(false)}><AppIcon name={item.icon} />{item.title}<small>{item.path}</small></Link>)}{!searchResults.length && <p role="status">没有匹配的页面</p>}</nav><p className="field-hint">当前界面组件库：{libraryName}</p></div></AppDialog>}
      <AppearanceDock />
    </div>
  );
}
