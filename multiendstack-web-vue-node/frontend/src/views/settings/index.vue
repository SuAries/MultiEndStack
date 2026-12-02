<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { type PageSettings } from '@/api';
import { reportError } from '@/utils/feedback';
import {
  ACCENT_COLORS,
  applyAppearanceExtras,
  readAppearanceExtras,
  writeAppearanceExtras,
  type AppearanceExtras,
} from '@/utils/appearance';
import { admin, applySettings } from '@/store/session';
import { useAdmin } from '@/store/app';
import { UiSelect, libraryName } from '@/ui';

const props = defineProps<{ embedded?: boolean }>();
const emit = defineEmits<{ 'request-close': [] }>();

const state = useAdmin();
const form = ref<PageSettings>({ ...state.value.settings });
const extras = ref<AppearanceExtras>(readAppearanceExtras());
const error = ref('');
const syncing = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

watch(
  () => state.value.settings,
  (settings) => {
    form.value = { ...settings };
  },
);

async function persistServer(next: PageSettings) {
  syncing.value = true;
  error.value = '';
  try {
    await admin.saveSettings(next);
  } catch (cause) {
    error.value = reportError(cause);
    form.value = { ...state.value.settings };
    applySettings(state.value.settings);
  } finally {
    syncing.value = false;
  }
}

function patchServer(partial: Partial<PageSettings>) {
  const next = { ...form.value, ...partial };
  form.value = next;
  applySettings(next);
  clearTimeout(timer);
  timer = setTimeout(() => {
    persistServer(next);
  }, 280);
}

function patchExtras(partial: Partial<AppearanceExtras>) {
  const next = { ...extras.value, ...partial };
  extras.value = next;
  writeAppearanceExtras(next);
  applyAppearanceExtras(next);
  if (props.embedded && partial.contentWidth !== undefined) {
    // Let the select commit first, then close so the new width is visible.
    queueMicrotask(() => emit('request-close'));
  }
}

onBeforeUnmount(() => {
  clearTimeout(timer);
});
</script>
<template>
  <section class="appearance-settings" :class="{ embedded }">
    <header v-if="!embedded" class="page-heading">
      <h1>页面设置</h1>
      <p>切换后立即生效，并自动同步到当前账号。</p>
    </header>
<p v-if="syncing" class="field-hint appearance-sync" role="status">正在同步…</p>

    <div class="settings-panel appearance-panel" :class="{ embedded }">
      <section class="settings-section">
        <h2>主题</h2>
        <div class="settings-row">
          <div>主题模式<small>浅色 / 深色即时切换</small></div>
          <div class="segmented" role="group" aria-label="主题模式">
            <button
              type="button"
              class="segment"
              :class="{ selected: form.theme === 'light' }"
              :aria-pressed="form.theme === 'light'"
              @click="patchServer({ theme: 'light' })"
            >
              浅色
            </button>
            <button
              type="button"
              class="segment"
              :class="{ selected: form.theme === 'dark' }"
              :aria-pressed="form.theme === 'dark'"
              @click="patchServer({ theme: 'dark' })"
            >
              深色
            </button>
          </div>
        </div>
        <div class="settings-row">
          <div>主题颜色<small>主按钮、导航高亮</small></div>
          <div class="swatches">
            <button
              v-for="color in ACCENT_COLORS"
              :key="color"
              type="button"
              class="swatch"
              :class="{ selected: form.accent === color }"
              :style="{ background: color }"
              :aria-label="'主题色 ' + color"
              :aria-pressed="form.accent === color"
              @click="patchServer({ accent: color })"
            />
          </div>
        </div>
        <div class="settings-row">
          <div>自定义颜色<small>支持任意十六进制色值</small></div>
          <label class="color-picker">
            <input
              type="color"
              :value="form.accent"
              aria-label="自定义主题色"
              @input="patchServer({ accent: ($event.target as HTMLInputElement).value })"
            />
            <span>{{ form.accent }}</span>
          </label>
        </div>
      </section>

      <section class="settings-section">
        <h2>布局</h2>
        <div class="settings-row">
          <div>导航布局<small>侧边栏或顶部导航</small></div>
          <div class="segmented" role="group" aria-label="导航布局">
            <button
              type="button"
              class="segment"
              :class="{ selected: form.layout === 'vertical' }"
              :aria-pressed="form.layout === 'vertical'"
              @click="patchServer({ layout: 'vertical' })"
            >
              侧边
            </button>
            <button
              type="button"
              class="segment"
              :class="{ selected: form.layout === 'horizontal' }"
              :aria-pressed="form.layout === 'horizontal'"
              @click="patchServer({ layout: 'horizontal' })"
            >
              顶部
            </button>
          </div>
        </div>
        <div class="settings-row">
          <div>内容宽度<small>工作区最大宽度</small></div>
          <div class="control">
            <UiSelect
              :model-value="extras.contentWidth"
              aria-label="内容宽度"
              :options="[
                { label: '标准', value: 'regular' },
                { label: '加宽', value: 'wide' },
                { label: '铺满', value: 'fluid' },
              ]"
              @update:model-value="
                patchExtras({ contentWidth: $event as AppearanceExtras['contentWidth'] })
              "
            />
          </div>
        </div>
        <div class="settings-row">
          <span>显示访问页签</span>
          <label class="check-label">
            <input
              type="checkbox"
              :checked="form.tags"
              aria-label="显示访问页签"
              @change="patchServer({ tags: ($event.target as HTMLInputElement).checked })"
            />
            启用
          </label>
        </div>
        <div class="settings-row">
          <span>紧凑页面密度</span>
          <label class="check-label">
            <input
              type="checkbox"
              :checked="form.dense"
              aria-label="紧凑页面密度"
              @change="patchServer({ dense: ($event.target as HTMLInputElement).checked })"
            />
            启用
          </label>
        </div>
      </section>

      <section class="settings-section">
        <h2>可读性</h2>
        <div class="settings-row">
          <div>字号<small>全局正文字号缩放</small></div>
          <div class="segmented" role="group" aria-label="字号">
            <button
              v-for="item in [
                { label: '小', value: 'sm' },
                { label: '中', value: 'md' },
                { label: '大', value: 'lg' },
              ]"
              :key="item.value"
              type="button"
              class="segment"
              :class="{ selected: extras.fontScale === item.value }"
              :aria-pressed="extras.fontScale === item.value"
              @click="patchExtras({ fontScale: item.value as AppearanceExtras['fontScale'] })"
            >
              {{ item.label }}
            </button>
          </div>
        </div>
        <div class="settings-row">
          <div>圆角风格<small>卡片与控件圆角</small></div>
          <div class="segmented" role="group" aria-label="圆角风格">
            <button
              v-for="item in [
                { label: '直角', value: 'sharp' },
                { label: '适中', value: 'soft' },
                { label: '圆润', value: 'round' },
              ]"
              :key="item.value"
              type="button"
              class="segment"
              :class="{ selected: extras.radius === item.value }"
              :aria-pressed="extras.radius === item.value"
              @click="patchExtras({ radius: item.value as AppearanceExtras['radius'] })"
            >
              {{ item.label }}
            </button>
          </div>
        </div>
        <div class="settings-row">
          <span>色弱模式</span>
          <label class="check-label">
            <input
              type="checkbox"
              :checked="extras.colorWeak"
              aria-label="色弱模式"
              @change="patchExtras({ colorWeak: ($event.target as HTMLInputElement).checked })"
            />
            启用
          </label>
        </div>
        <div class="settings-row">
          <span>灰色模式</span>
          <label class="check-label">
            <input
              type="checkbox"
              :checked="extras.grayMode"
              aria-label="灰色模式"
              @change="patchExtras({ grayMode: ($event.target as HTMLInputElement).checked })"
            />
            启用
          </label>
        </div>
      </section>

      <section class="settings-section">
        <h2>当前环境</h2>
        <div class="settings-row">
          <div>界面组件库</div>
          <span class="tag">{{ libraryName }}</span>
        </div>
      </section>
    </div>
  </section>
</template>
