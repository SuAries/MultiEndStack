import type { App, Component } from 'vue';
import ArcoVue from '@arco-design/web-vue';
import ArcoVueIcon from '@arco-design/web-vue/es/icon';
import {
  Button,
  Input,
  Select,
  Table,
  Modal,
  Pagination,
  ConfigProvider,
  Checkbox,
  Switch,
  Radio,
  Textarea,
  Tag,
  Alert,
  Spin,
  Empty,
} from '@arco-design/web-vue';
import { createKit } from './factory';
import '@arco-design/web-vue/dist/arco.css';

export const libraryName = 'arco';

export function installUi(app: App): void {
  app.use(ArcoVue);
  app.use(ArcoVueIcon);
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
} = createKit('arco', {
  Button: Button as unknown as Component,
  Input: Input as unknown as Component,
  Select: Select as unknown as Component,
  Table: Table as unknown as Component,
  Dialog: Modal as unknown as Component,
  Pagination: Pagination as unknown as Component,
  Provider: ConfigProvider as unknown as Component,
  Checkbox: Checkbox as unknown as Component,
  Switch: Switch as unknown as Component,
  RadioGroup: Radio.Group as unknown as Component,
  Textarea: Textarea as unknown as Component,
  Tag: Tag as unknown as Component,
  Alert: Alert as unknown as Component,
  Spin: Spin as unknown as Component,
  Empty: Empty as unknown as Component,
});

export type { Column, Option } from './factory';
export { ArcoVue, ArcoVueIcon };
