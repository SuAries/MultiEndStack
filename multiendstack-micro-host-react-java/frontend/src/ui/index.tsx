import zhCN from 'antd/locale/zh_CN';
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
} from 'antd';
import { createKit } from './factory';
import 'antd/dist/reset.css';
import type { ComponentType } from 'react';

export const libraryName = 'ant-design';

export function installUi(): void {}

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
  Button: Button as unknown as ComponentType<Record<string, unknown>>,
  Input: Input as unknown as ComponentType<Record<string, unknown>>,
  Select: Select as unknown as ComponentType<Record<string, unknown>>,
  Table: Table as unknown as ComponentType<Record<string, unknown>>,
  Dialog: Modal as unknown as ComponentType<Record<string, unknown>>,
  Pagination: Pagination as unknown as ComponentType<Record<string, unknown>>,
  Provider: ConfigProvider as unknown as ComponentType<Record<string, unknown>>,
  Checkbox: Checkbox as unknown as ComponentType<Record<string, unknown>>,
  Switch: Switch as unknown as ComponentType<Record<string, unknown>>,
  RadioGroup: Radio.Group as unknown as ComponentType<Record<string, unknown>>,
  Textarea: Input.TextArea as unknown as ComponentType<Record<string, unknown>>,
  Tag: Tag as unknown as ComponentType<Record<string, unknown>>,
  Alert: Alert as unknown as ComponentType<Record<string, unknown>>,
  Spin: Spin as unknown as ComponentType<Record<string, unknown>>,
  Empty: Empty as unknown as ComponentType<Record<string, unknown>>,
  Segmented: Segmented as unknown as ComponentType<Record<string, unknown>>,
  darkAlgorithm: nativeTheme.darkAlgorithm,
  locale: zhCN,
});

export type { Column, Option } from './factory';
export * from 'antd';
export * as Icons from '@ant-design/icons';
