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
} from 'tdesign-react';
import { createKit } from './factory';
import 'tdesign-react/es/style/index.css';
import type { ComponentType } from 'react';

export const libraryName = 'tdesign';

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
} = createKit('tdesign', {
  Button: Button as unknown as ComponentType<Record<string, unknown>>,
  Input: Input as unknown as ComponentType<Record<string, unknown>>,
  Select: Select as unknown as ComponentType<Record<string, unknown>>,
  Table: PrimaryTable as unknown as ComponentType<Record<string, unknown>>,
  Dialog: Dialog as unknown as ComponentType<Record<string, unknown>>,
  Pagination: Pagination as unknown as ComponentType<Record<string, unknown>>,
  Provider: ConfigProvider as unknown as ComponentType<Record<string, unknown>>,
  Checkbox: Checkbox as unknown as ComponentType<Record<string, unknown>>,
  Switch: Switch as unknown as ComponentType<Record<string, unknown>>,
  RadioGroup: RadioGroup as unknown as ComponentType<Record<string, unknown>>,
  Textarea: Textarea as unknown as ComponentType<Record<string, unknown>>,
  Tag: Tag as unknown as ComponentType<Record<string, unknown>>,
  Alert: Alert as unknown as ComponentType<Record<string, unknown>>,
  Spin: Loading as unknown as ComponentType<Record<string, unknown>>,
  Empty: Empty as unknown as ComponentType<Record<string, unknown>>,
});

export type { Column, Option } from './factory';
export * from 'tdesign-react';
export * as Icons from 'tdesign-icons-react';
