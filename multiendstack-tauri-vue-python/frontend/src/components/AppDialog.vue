<script setup lang="ts">
import { computed, useAttrs } from 'vue';
import { UiDialog } from '@/ui';

defineOptions({ inheritAttrs: false });

const props = defineProps({
  title: { type: String, required: true },
  busy: Boolean,
  width: { type: String, default: '' },
});
const emit = defineEmits(['close']);
const attrs = useAttrs();

const resolvedWidth = computed(() => {
  if (props.width) return props.width;
  const className = String(attrs.class ?? '');
  if (className.includes('settings-drawer')) return '420px';
  if (className.includes('menu-dialog')) return '760px';
  return '560px';
});
</script>
<template>
  <UiDialog
    :title="title"
    :busy="busy"
    :width="resolvedWidth"
    v-bind="attrs"
    @close="emit('close')"
  >
    <slot />
  </UiDialog>
</template>
