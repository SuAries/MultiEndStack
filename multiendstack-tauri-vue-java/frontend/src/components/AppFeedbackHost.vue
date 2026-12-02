<script setup lang="ts">
import { onScopeDispose, shallowRef } from 'vue';
import { feedback, type FeedbackNotice } from '@/utils/feedback';

const notices = shallowRef<FeedbackNotice[]>(feedback.getNotices());
const unsubscribe = feedback.subscribe(() => {
  notices.value = feedback.getNotices();
});
onScopeDispose(unsubscribe);
</script>
<template>
  <div v-if="notices.length" class="feedback-toast-stack" aria-label="系统通知">
    <div
      v-for="item in notices"
      :key="item.id"
      class="feedback-toast"
      :data-tone="item.tone"
      :role="item.tone === 'error' || item.tone === 'warning' ? 'alert' : 'status'"
      :aria-live="item.tone === 'error' || item.tone === 'warning' ? 'assertive' : 'polite'"
    >
      <div class="feedback-toast-content">
        <strong class="feedback-toast-title">{{ item.title }}</strong>
        <p class="feedback-toast-message">{{ item.message }}</p>
      </div>
      <button
        type="button"
        class="icon-button feedback-toast-close"
        aria-label="关闭提示"
        @click="feedback.dismiss(item.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>
