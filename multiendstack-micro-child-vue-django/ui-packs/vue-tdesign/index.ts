import type { App, Component } from 'vue';
import TDesign from 'tdesign-vue-next';
import * as TdesignIcons from 'tdesign-icons-vue-next';
import {
  Button,
  Input,
  Select,
  PrimaryTable,
  Dialog,
  Pagination,
  ConfigProvider,
  Checkbox,
  Switch,
  RadioGroup,
  Textarea,
  Tag,
  Alert,
  Loading,
  Empty,
} from 'tdesign-vue-next';
import { createKit } from './factory';
import 'tdesign-vue-next/es/style/index.css';

export const libraryName = 'tdesign';

export function installUi(app: App): void {
  app.use(TDesign);
  for (const [name, component] of Object.entries(TdesignIcons)) {
    if (name === 'default') continue;
    if (typeof component === 'object' || typeof component === 'function') {
      app.component(name, component as Component);
    }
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
} = createKit('tdesign', {
  Button: Button as unknown as Component,
  Input: Input as unknown as Component,
  Select: Select as unknown as Component,
  Table: PrimaryTable as unknown as Component,
  Dialog: Dialog as unknown as Component,
  Pagination: Pagination as unknown as Component,
  Provider: ConfigProvider as unknown as Component,
  Checkbox: Checkbox as unknown as Component,
  Switch: Switch as unknown as Component,
  RadioGroup: RadioGroup as unknown as Component,
  Textarea: Textarea as unknown as Component,
  Tag: Tag as unknown as Component,
  Alert: Alert as unknown as Component,
  Spin: Loading as unknown as Component,
  Empty: Empty as unknown as Component,
});

export type { Column, Option } from './factory';
export { TDesign };
export * from 'tdesign-icons-vue-next';
