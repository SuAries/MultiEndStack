<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import { api } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin, allowedMenu } from '@/store/session';
import { menuTitle, resolveShellTitle, safeExternalAddress, visibleNavigation } from '@/utils/navigation';
import { closeVisit, readSidebarCollapsed, toggleFullscreen, visitPage, writeSidebarCollapsed, type PageVisit } from '@/utils/layout';
import {
  emitOpenSearch,
  onCloseShellOverlays,
  onOpenSearch,
} from '@/utils/shell-overlays';
import { useAdmin } from '@/store/app';
import AppIcon from '@/components/AppIcon.vue';
import AppDialog from '@/components/AppDialog.vue';
import AppearanceDock from '@/components/AppearanceDock.vue';
import { UiInput, libraryName } from '@/ui';
const state = useAdmin();
const route = useRoute();
const router = useRouter();
const mobileOpen = ref(false);
const collapsed = ref(readSidebarCollapsed());
const closedGroups = ref<number[]>([]);
const error = ref('');
const searchOpen = ref(false);
const query = ref('');
const visits = ref<PageVisit[]>([]);
let stopCloseOverlays: (() => void) | undefined;
let stopOpenSearch: (() => void) | undefined;
const activeMenu = computed(() => {
  const exact = state.value.menus.find((item) => item.path === route.path && item.type !== 'button');
  if (exact) return exact;
  return state.value.menus.find(
    (item) => item.type === 'page' && item.meta?.activePath === route.path,
  );
});
const title = computed(() => resolveShellTitle(route.path, activeMenu.value));
const visibleMenus = computed(() =>
  visibleNavigation(state.value.menus, admin.can, closedGroups.value).filter((item) => item.path !== '/settings'),
);
const searchResults = computed(() =>
  visibleNavigation(state.value.menus, admin.can)
    .filter((item) => item.type !== 'directory' && item.type !== 'external' && item.path !== '/settings')
    .filter((item) => item.title.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())),
);
function openSearch() {
  emitOpenSearch();
  searchOpen.value = true;
}
watch(() => [route.path, title.value, state.value.menus], () => {
  mobileOpen.value = false;
  searchOpen.value = false;
  visits.value = visits.value.filter((tab) => {
    if (tab.path === '/profile') return true;
    if (tab.path === '/settings') return false;
    const item = state.value.menus.find((menu) => menu.path === tab.path);
    return !!item && !item.meta?.hiddenTag && allowedMenu(item);
  });
  if (
    (activeMenu.value || route.path === '/profile') &&
    !activeMenu.value?.meta?.hiddenTag &&
    route.path !== '/settings'
  ) {
    visits.value = visitPage(visits.value, route.path, title.value, !!activeMenu.value?.meta?.fixedTag);
  }
  document.title = `${title.value} | MultiEndStack`;
}, { immediate: true });
watch(() => state.value.user, user => {
  if (!user) {
    visits.value = [];
    void router.replace({ path: '/login', query: { redirect: route.fullPath } });
  }
});
watch(collapsed, writeSidebarCollapsed);
onMounted(() => {
  stopCloseOverlays = onCloseShellOverlays((except) => {
    if (except !== 'search') searchOpen.value = false;
  });
  stopOpenSearch = onOpenSearch(() => {
    searchOpen.value = true;
  });
});
onBeforeUnmount(() => {
  stopCloseOverlays?.();
  stopOpenSearch?.();
});
async function logout() {
  try { await api.logout(); admin.clear(); await router.replace('/login'); }
  catch (cause) { error.value = reportError(cause); }
}
async function theme() {
  try { await admin.saveSettings({ ...state.value.settings, theme: state.value.settings.theme === 'light' ? 'dark' : 'light' }); }
  catch (cause) { error.value = reportError(cause); }
}
async function fullscreen() {
  try { await toggleFullscreen(); } catch (cause) { error.value = reportError(cause); }
}
function toggleNav() {
  if (window.innerWidth <= 760) mobileOpen.value = !mobileOpen.value;
  else collapsed.value = !collapsed.value;
}
function closeTab(path: string) {
  const result = closeVisit(visits.value, path, route.path);
  visits.value = result.visits;
  if (result.next !== route.path) void router.push(result.next);
}
</script>
<template>
  <div class="app-shell" :class="{ horizontal: state.settings.layout === 'horizontal', collapsed: collapsed && state.settings.layout !== 'horizontal', 'mobile-open': mobileOpen }">
    <a class="skip-link" href="#workspace">跳至页面内容</a>
    <button v-if="mobileOpen" class="mobile-backdrop" aria-label="关闭导航" @click="mobileOpen = false" />
    <aside class="sidebar" aria-label="工作空间导航">
      <RouterLink class="brand" to="/"><img src="/assets/logo.svg" alt="" /><span>MultiEndStack</span></RouterLink>
      <nav id="primary-navigation" class="side-nav" aria-label="主导航">
        <template v-for="item in visibleMenus" :key="item.id"><button v-if="item.type==='directory'" class="nav-link" :title="menuTitle(item)" :aria-expanded="!closedGroups.includes(item.id)" @click="closedGroups = closedGroups.includes(item.id) ? closedGroups.filter(id=>id!==item.id) : [...closedGroups,item.id]"><AppIcon :name="item.icon" /><span>{{ menuTitle(item) }}</span><AppIcon class="nav-arrow" name="arrow" /></button><a v-else-if="item.type==='external' && safeExternalAddress(item.meta?.externalUrl)" class="nav-link" :href="safeExternalAddress(item.meta?.externalUrl)" target="_blank" rel="noopener noreferrer"><AppIcon :name="item.icon" /><span>{{ menuTitle(item) }}</span></a><RouterLink v-else :to="item.path" :title="menuTitle(item)" :style="state.settings.layout === 'vertical' && !collapsed ? { paddingLeft: 20 + item.depth * 18 + 'px' } : undefined" class="nav-link" :class="{ selected: (activeMenu?.meta?.activePath || route.path) === item.path, 'depth-1': !!item.parentId }" :aria-current="route.path === item.path ? 'page' : undefined"><AppIcon :name="item.icon" /><span>{{ menuTitle(item) }}</span></RouterLink></template>
      </nav>
      <div class="sidebar-bottom"><button class="icon-button" :aria-label="collapsed ? '展开侧栏' : '折叠侧栏'" :aria-expanded="!collapsed" aria-controls="primary-navigation" @click="collapsed = !collapsed"><AppIcon name="fold" /></button></div>
    </aside>
    <div class="main-shell">
      <header class="topbar">
        <button class="icon-button nav-toggle" aria-label="切换导航" :aria-expanded="mobileOpen" aria-controls="primary-navigation" @click="toggleNav"><AppIcon name="menu" /></button>
        <nav class="breadcrumb" aria-label="当前位置"><RouterLink to="/">首页</RouterLink><span>/</span><strong>{{ title }}</strong></nav>
        <div class="top-actions">
          <button class="icon-button" aria-label="搜索页面" @click="openSearch"><AppIcon name="search" /></button>
          <button class="icon-button fullscreen-button" aria-label="切换全屏" @click="fullscreen"><AppIcon name="expand" /></button>
          <button class="icon-button theme-button" aria-label="切换深浅主题" @click="theme"><AppIcon name="sun" /></button>
          <RouterLink
            class="avatar"
            to="/profile"
            :aria-label="`个人资料：${state.user?.displayName || '当前用户'}`"
            ><img class="avatar-circle" src="/assets/avatar.svg" alt="" /><span class="user-name">{{
              state.user?.displayName
            }}</span></RouterLink
          >
          <button class="icon-button" aria-label="退出登录" @click="logout"><AppIcon name="logout" /></button>
        </div>
      </header>
      <div v-if="state.settings.tags" class="tabs-bar">
        <nav class="tabs" aria-label="已访问页面"><div v-for="tab in visits" :key="tab.path" class="tab" :class="{ selected: tab.path === route.path }"><RouterLink :to="tab.path" :aria-current="tab.path === route.path ? 'page' : undefined">{{ state.menus.find(item => item.path === tab.path)?.title ?? tab.title }}</RouterLink><button v-if="visits.length > 1 && !tab.fixed" class="tab-close" :aria-label="'关闭页签 ' + tab.title" @click="closeTab(tab.path)"><AppIcon name="close" /></button></div></nav>
        <div class="tab-actions"><button class="icon-button" aria-label="重新加载当前页面" @click="router.go(0)"><AppIcon name="refresh" /></button><button class="icon-button" aria-label="关闭其他页签" @click="visits = visits.filter(tab => tab.path === route.path || tab.fixed)"><AppIcon name="layers" /></button></div>
      </div>
      <main id="workspace" class="workspace" tabindex="-1">
<RouterView /></main>
      <footer class="app-footer">© 2026 MultiEndStack</footer>
    </div>
    <AppDialog v-if="searchOpen" title="搜索页面" @close="searchOpen = false"><div class="modal-body"><label class="field"><span>页面名称</span><UiInput v-model="query" type="search" placeholder="输入页面名称" aria-label="页面名称" /></label><nav class="search-results" aria-label="搜索结果"><RouterLink v-for="item in searchResults" :key="item.id" :to="item.path" @click="searchOpen = false"><AppIcon :name="item.icon" />{{ item.title }}<small>{{ item.path }}</small></RouterLink><p v-if="!searchResults.length" role="status">没有匹配的页面</p></nav><p class="field-hint">当前界面组件库：{{ libraryName }}</p></div></AppDialog>
    <AppearanceDock />
  </div>
</template>
