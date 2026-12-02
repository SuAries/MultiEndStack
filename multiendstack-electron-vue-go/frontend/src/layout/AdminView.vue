<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { useRoute, RouterLink, useRouter } from 'vue-router';
import { admin, allowedMenu, pagePermissions } from '@/store/session';
import { menuDestination, menuTitle, safeExternalAddress } from '@/utils/navigation';
import { pruneCachedPaths, rememberCachedPath } from '@/utils/page-cache';
import { useAdmin } from '@/store/app';
import { features } from '@/config/features';

const state = useAdmin();
const route = useRoute();
const router = useRouter();
const registry = {
  users: defineAsyncComponent(() => import('@/views/system/users/index.vue')),
  roles: defineAsyncComponent(() => import('@/views/system/roles/index.vue')),
  menus: defineAsyncComponent(() => import('@/views/system/menus/index.vue')),
  departments: defineAsyncComponent(() => import('@/views/system/departments/index.vue')),
  'database-settings': defineAsyncComponent(() => import('@/views/system/database/index.vue')),
  settings: defineAsyncComponent(() => import('@/views/settings/index.vue')),
  profile: defineAsyncComponent(() => import('@/views/profile/index.vue')),
  dashboard: defineAsyncComponent(() => import('@/views/dashboard/index.vue')),
  'ai-settings': defineAsyncComponent(() => import('@/views/ai/settings/index.vue')),
  'ai-chat': defineAsyncComponent(() => import('@/views/ai/chat/index.vue')),
  ...(features.observability
    ? {
        observability: defineAsyncComponent(() => import('@/views/observability/index.vue')),
      }
    : {}),
  ...(features.microRegistry
    ? {
        'micro-registry': defineAsyncComponent(() => import('@/views/micro-registry/index.vue')),
      }
    : {}),
  ...(features.desktopDiag
    ? {
        'desktop-diag': defineAsyncComponent(() => import('@/views/desktop-diag/index.vue')),
      }
    : {}),
  ...(features.aiStudio
    ? {
        'ai-studio': defineAsyncComponent(() => import('@/views/ai/studio/index.vue')),
      }
    : {}),
  ...(features.plugins
    ? { plugins: defineAsyncComponent(() => import('@/views/admin/plugins/index.vue')) }
    : {}),
  ...(features.webhooks
    ? { webhooks: defineAsyncComponent(() => import('@/views/admin/webhooks/index.vue')) }
    : {}),
  ...(features.messageChannel
    ? {
        'message-channels': defineAsyncComponent(
          () => import('@/views/admin/message-channels/index.vue'),
        ),
      }
    : {}),
};
const menu = computed(() => {
  const exact = state.value.menus.find((item) => item.path === route.path && item.type !== 'button');
  if (exact) return exact;
  return state.value.menus.find(
    (item) => item.type === 'page' && item.meta?.activePath === route.path,
  );
});
const knownPaths: Record<string, string> = {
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
const forbidden = computed(() => {
  const permission = pagePermissions[knownPaths[route.path] ?? ''];
  return (
    !state.value.user ||
    (menu.value ? !allowedMenu(menu.value) : !!permission && !admin.can(permission))
  );
});
const pageKey = computed(() => {
  if (route.path === '/profile') return 'profile';
  if (!menu.value || menu.value.type === 'directory' || menu.value.type === 'button' || menu.value.type === 'iframe' || menu.value.type === 'external')
    return undefined;
  return menu.value.pageKey as keyof typeof registry;
});
const component = computed(() => (pageKey.value ? registry[pageKey.value] : undefined));
const shouldCache = computed(() => !!menu.value?.meta?.keepAlive && !!component.value);
const cachedPaths = ref<string[]>([]);
const cacheEpoch = ref(0);
const isIframe = computed(() => menu.value?.type === 'iframe');
const iframeSrc = computed(() => safeExternalAddress(menu.value?.meta?.externalUrl) ?? '');
const iframeFailed = ref(false);
const iframeLoading = ref(true);
const pageMotion = computed(() => {
  const enter = menu.value?.meta?.enterTransition;
  const leave = menu.value?.meta?.leaveTransition;
  const allowed = new Set(['fade', 'slide']);
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return '';
  if (enter && allowed.has(enter)) return `page-${enter}`;
  if (leave && allowed.has(leave)) return `page-${leave}`;
  return '';
});

watch(
  () => menu.value?.id,
  () => {
    iframeFailed.value = false;
    iframeLoading.value = true;
  },
);

watch(
  () => [menu.value, route.path] as const,
  ([current]) => {
    if (!current) return;
    if (current.type === 'directory') {
      const destination = menuDestination(current, state.value.menus);
      if (destination !== route.path) void router.replace(destination);
      return;
    }
    if (current.type === 'external') {
      const href = safeExternalAddress(current.meta?.externalUrl);
      if (href) window.open(href, '_blank', 'noopener,noreferrer');
      void router.replace('/profile');
    }
  },
  { immediate: true },
);

watch(
  () => [route.path, shouldCache.value, state.value.user?.id, state.value.menus] as const,
  () => {
    const previous = cachedPaths.value;
    const remembered = rememberCachedPath(previous, route.path, shouldCache.value);
    const next = pruneCachedPaths(
      remembered,
      state.value.menus,
      (path) => {
        const item = state.value.menus.find((menuItem) => menuItem.path === path);
        return !!item && allowedMenu(item);
      },
    );
    const evicted = next.length < remembered.length || (!shouldCache.value && previous.includes(route.path));
    cachedPaths.value = next;
    if (evicted) cacheEpoch.value += 1;
  },
  { immediate: true },
);

watch(
  () => state.value.user?.id,
  (current, previous) => {
    if (previous && current !== previous) {
      cachedPaths.value = [];
      cacheEpoch.value += 1;
    }
  },
);
</script>
<template>
  <section v-if="forbidden" class="error-page">
    <div class="error-code">403</div>
    <h1>暂时没有访问权限</h1>
    <p>请联系管理员为你的角色配置访问权限。</p>
    <RouterLink to="/profile">查看个人资料 →</RouterLink>
  </section>
  <div v-else-if="component" class="page-cache-host" :class="pageMotion">
    <KeepAlive :max="8">
      <component
        :is="component"
        v-if="shouldCache"
        :key="`${cacheEpoch}:${route.path}`"
      />
    </KeepAlive>
    <component
      :is="component"
      v-if="!shouldCache"
      :key="`${cacheEpoch}:${route.path}:live`"
    />
  </div>
  <section v-else-if="isIframe" class="iframe-page">
    <header class="page-heading">
      <h1>{{ menu ? menuTitle(menu) : '嵌入页面' }}</h1>
      <p>安全嵌入外部页面，不会携带会话或 CSRF 令牌。</p>
    </header>
    <div v-if="!iframeSrc" class="panel empty" role="alert">嵌入地址无效或未在可信白名单中。</div>
    <div v-else-if="iframeFailed" class="panel empty" role="alert">
      嵌入页面加载失败。
      <button type="button" class="text-button" @click="iframeFailed = false; iframeLoading = true">重试</button>
    </div>
    <div v-else class="iframe-shell">
      <div v-if="iframeLoading && menu?.meta?.frameLoading !== false" class="status-line" role="status">正在加载嵌入页面…</div>
      <iframe
        :key="iframeSrc"
        class="iframe-frame"
        :src="iframeSrc"
        title="嵌入页面"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        referrerpolicy="no-referrer"
        @load="iframeLoading = false"
        @error="iframeFailed = true; iframeLoading = false"
      />
    </div>
  </section>
  <section v-else-if="menu?.pageKey === 'generic'">
    <header class="page-heading">
      <h1>{{ menu.title }}</h1>
      <p>这是通过菜单配置创建的页面入口。</p>
    </header>
    <div class="panel empty">在页面组件注册表中添加业务组件，即可接入此路由。</div>
  </section>
  <section v-else-if="menu?.type === 'directory'" class="status-line" role="status">正在跳转到授权子页面…</section>
  <section v-else class="error-page">
    <div class="error-code">404</div>
    <h1>页面不存在</h1>
    <p>页面地址可能已更新，请从导航重新进入。</p>
    <RouterLink to="/">返回工作空间 →</RouterLink>
  </section>
</template>
