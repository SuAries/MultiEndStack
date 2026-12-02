<script setup lang="ts">
import { api } from '@/api';
import { admin } from '@/store/session';
import { useAdmin, useResource } from '@/store/app';
import { auditActionLabel, auditTargetLabel } from '@/utils/audit-labels';
import { UiButton } from '@/ui';
import AppIcon from '@/components/AppIcon.vue';
const state = useAdmin();
const resource = useResource(async () => ({
  stats: await api.dashboard(),
  audit: admin.can('audit:read') ? await api.audit() : [],
}));
const { data, loading, error } = resource;
</script>
<template>
  <section>
    <header class="page-heading">
      <h1>工作台</h1>
      <p>工作空间概览与最近的系统操作。</p>
    </header>
    <div class="dashboard-welcome">
      <div>
        <h2>你好，{{ state.user?.displayName }}</h2>
        <p>所有页面和数据，始于清晰可靠的连接。</p>
      </div>
      <img
        class="brand-art"
        src="/assets/dashboard-illustration.webp"
        alt="MultiEndStack 原创插画"
        width="260"
        height="195"
        decoding="async"
      />
    </div>
    <div v-if="error" class="status-line" role="status">加载失败 <UiButton @click="resource.reload">重试</UiButton></div>
    <div v-if="loading" class="status-line" role="status">正在读取工作空间数据…</div>
    <div v-if="data" class="dashboard-stats">
      <article class="stat">
        <AppIcon name="users" /><span>用户账号</span><strong>{{ data.stats.users }}</strong>
      </article>
      <article class="stat">
        <AppIcon name="shield" /><span>启用用户</span><strong>{{ data.stats.enabledUsers }}</strong>
      </article>
      <article class="stat">
        <AppIcon name="layers" /><span>系统角色</span><strong>{{ data.stats.roles }}</strong>
      </article>
      <article class="stat">
        <AppIcon name="monitor" /><span>页面入口</span><strong>{{ data.stats.menus }}</strong>
      </article>
    </div>
    <section v-if="admin.can('audit:read')" class="panel">
      <div class="toolbar">
        <h2>最近操作</h2>
        <UiButton aria-label="刷新工作台" :disabled="loading" @click="resource.reload"
          ><AppIcon name="refresh"
        /></UiButton>
      </div>
      <div class="audit-list">
        <div v-for="(item, index) in data?.audit" :key="index" class="audit-row">
          <strong>{{ item.actor }}</strong><span>{{ auditActionLabel(item.action) }}</span
          ><span class="tag" :title="item.target">{{ auditTargetLabel(item.target) }}</span
          ><time>{{ new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false }) }}</time>
        </div>
        <div v-if="data && !data.audit.length" class="empty">暂无操作记录</div>
      </div>
    </section>
  </section>
</template>
