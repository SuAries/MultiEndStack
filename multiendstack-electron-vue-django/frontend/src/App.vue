<script setup lang="ts">
  import { RouterView } from 'vue-router';
  import { MultiEndStackErrorBoundary } from '@/lib/vue';
  import { UiProvider } from '@/ui';
  import { useAdmin } from '@/store/app';
  import AppFeedbackHost from '@/components/AppFeedbackHost.vue';
  const state = useAdmin();
</script>
<template>
  <UiProvider :accent="state.settings.accent" :theme="state.settings.theme">
    <div v-if="!state.ready" class="boot">
      <div class="loading-state"><span class="spinner" />正在连接工作空间…</div>
    </div>
    <MultiEndStackErrorBoundary v-else>
      <RouterView />
    </MultiEndStackErrorBoundary>
    <AppFeedbackHost />
  </UiProvider>
</template>
