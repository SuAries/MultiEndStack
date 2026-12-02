import type { App, Component } from 'vue';
import Antd from 'ant-design-vue';
import zhCN from 'ant-design-vue/es/locale/zh_CN';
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
  Tag,
  Alert,
  Spin,
  Empty,
  Segmented,
  theme as nativeTheme,
} from 'ant-design-vue';
import * as Icons from '@ant-design/icons-vue';
import { createKit } from './factory';
import 'ant-design-vue/dist/reset.css';

export const libraryName = 'ant-design';

export function installUi(app: App): void {
  app.use(Antd);
  for (const [name, component] of Object.entries(Icons)) {
    if (
      name === 'default' ||
      name === 'createFromIconfontCN' ||
      name === 'getTwoToneColor' ||
      name === 'setTwoToneColor'
    ) {
      continue;
    }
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
} = createKit('ant-design', {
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
  Textarea: Input.TextArea as unknown as Component,
  Tag: Tag as unknown as Component,
  Alert: Alert as unknown as Component,
  Spin: Spin as unknown as Component,
  Empty: Empty as unknown as Component,
  Segmented: Segmented as unknown as Component,
  darkAlgorithm: nativeTheme.darkAlgorithm,
  locale: zhCN,
});

export type { Column, Option } from './factory';
export { Antd };
export * from '@ant-design/icons-vue';
