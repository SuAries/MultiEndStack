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
  Input as ArcoInput,
  Tag,
  Alert,
  Spin,
  Empty,
} from '@arco-design/web-react';
import { createKit } from './factory';
import '@arco-design/web-react/dist/css/arco.css';
import type { ComponentType } from 'react';

export const libraryName = 'arco';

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
} = createKit('arco', {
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
  Textarea: ArcoInput.TextArea as unknown as ComponentType<Record<string, unknown>>,
  Tag: Tag as unknown as ComponentType<Record<string, unknown>>,
  Alert: Alert as unknown as ComponentType<Record<string, unknown>>,
  Spin: Spin as unknown as ComponentType<Record<string, unknown>>,
  Empty: Empty as unknown as ComponentType<Record<string, unknown>>,
});

export type { Column, Option } from './factory';
export * from '@arco-design/web-react';
export * as Icons from '@arco-design/web-react/icon';
