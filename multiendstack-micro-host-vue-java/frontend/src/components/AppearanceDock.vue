<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import {
  emitOpenAppearance,
  onCloseShellOverlays,
  onOpenAppearance,
} from '@/utils/shell-overlays';

const SettingsPage = defineAsyncComponent(() => import('@/views/settings/index.vue'));

const open = ref(false);
const mounted = ref(false);
const panel = ref<HTMLElement | null>(null);
let stopCloseOverlays: (() => void) | undefined;
let stopOpenAppearance: (() => void) | undefined;

function toggle() {
  if (open.value) {
    close();
    return;
  }
  emitOpenAppearance();
  open.value = true;
}

function close() {
  open.value = false;
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault();
    close();
  }
}

function isSelectPopup(target: HTMLElement | null): boolean {
  return !!target?.closest?.(
    [
      '.el-select-dropdown',
      '.el-popper',
      '.ant-select-dropdown',
      '.arco-select-popup',
      '.n-base-select-menu',
      '.t-popup',
      '.t-select__dropdown',
      '[role="listbox"]',
    ].join(','),
  );
}

function onPointerDown(event: PointerEvent) {
  if (!open.value || !panel.value) return;
  const target = event.target as HTMLElement | null;
  if (target && panel.value.contains(target)) return;
  if (target?.closest?.('.appearance-fab')) return;
  if (isSelectPopup(target)) return;
  close();
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('pointerdown', onPointerDown, true);
  stopCloseOverlays = onCloseShellOverlays((except) => {
    if (except !== 'appearance') close();
  });
  stopOpenAppearance = onOpenAppearance(() => {
    open.value = true;
  });
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('pointerdown', onPointerDown, true);
  stopCloseOverlays?.();
  stopOpenAppearance?.();
});

watch(open, (value) => {
  if (value) mounted.value = true;
  document.documentElement.dataset.appearanceOpen = String(value);
});
</script>
<template>
  <div class="appearance-dock" data-appearance-dock>
    <button
      type="button"
      class="appearance-fab"
      :aria-expanded="open"
      aria-controls="appearance-panel"
      aria-label="打开页面设置"
      @click="toggle"
    >
      <AppIcon name="settings" />
    </button>
    <aside
      v-if="mounted"
      v-show="open"
      id="appearance-panel"
      ref="panel"
      class="appearance-panel-shell"
      role="complementary"
      aria-label="页面设置"
    >
      <header class="appearance-panel-header">
        <div>
          <strong>页面设置</strong>
          <p>切换即生效，账号设置会自动同步</p>
        </div>
        <button type="button" class="icon-button" aria-label="关闭页面设置" @click="close">
          <AppIcon name="close" />
        </button>
      </header>
      <div class="appearance-panel-body">
        <SettingsPage embedded @request-close="close" />
      </div>
    </aside>
  </div>
</template>
