import type { App, Component } from 'vue';
import ElementPlus from 'element-plus';
import zhCN from 'element-plus/es/locale/lang/zh-cn';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import {
  ElButton,
  ElInput,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElOption,
  ElDialog,
  ElPagination,
  ElConfigProvider,
  ElCheckbox,
  ElSwitch,
  ElRadio,
  ElRadioGroup,
  ElTag,
  ElAlert,
  ElEmpty,
  ElSegmented,
} from 'element-plus';
import { createKit } from './factory';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';

export const libraryName = 'element-plus';

/** Full Element Plus + icons. Call once from main.ts. */
export function installUi(app: App): void {
  app.use(ElementPlus, { locale: zhCN });
  for (const [name, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(name, component);
  }
}

export const {
  UiButton,
  UiInput,
  UiSelect,
  UiTable,
  UiDialog,
  UiPagination,
  UiProvider,
  UiCheckbox,
  UiSwitch,
  UiRadioGroup,
  UiTextarea,
  UiTag,
  UiAlert,
  UiSpin,
  UiEmpty,
  UiSegmented,
} = createKit('element-plus', {
  Button: ElButton as unknown as Component,
  Input: ElInput as unknown as Component,
  Select: ElSelect as unknown as Component,
  Table: ElTable as unknown as Component,
  Column: ElTableColumn as unknown as Component,
  Option: ElOption as unknown as Component,
  Dialog: ElDialog as unknown as Component,
  Pagination: ElPagination as unknown as Component,
  Provider: ElConfigProvider as unknown as Component,
  Checkbox: ElCheckbox as unknown as Component,
  Switch: ElSwitch as unknown as Component,
  Radio: ElRadio as unknown as Component,
  RadioGroup: ElRadioGroup as unknown as Component,
  Textarea: ElInput as unknown as Component,
  Tag: ElTag as unknown as Component,
  Alert: ElAlert as unknown as Component,
  Empty: ElEmpty as unknown as Component,
  Segmented: ElSegmented as unknown as Component,
  locale: zhCN,
});

export type { Column, Option } from './factory';
export { ElementPlus };
export * from '@element-plus/icons-vue';
