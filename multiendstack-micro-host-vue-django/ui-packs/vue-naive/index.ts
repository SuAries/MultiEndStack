import type { App, Component } from 'vue';
import naive, {
  NButton,
  NInput,
  NSelect,
  NDataTable,
  NModal,
  NPagination,
  NConfigProvider,
  NCheckbox,
  NSwitch,
  NRadioGroup,
  NRadio,
  NTag,
  NAlert,
  NSpin,
  NEmpty,
  darkTheme,
} from 'naive-ui';
import { createKit } from './factory';

export const libraryName = 'naive';

export function installUi(app: App): void {
  app.use(naive);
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
} = createKit('naive', {
  Button: NButton as unknown as Component,
  Input: NInput as unknown as Component,
  Select: NSelect as unknown as Component,
  Table: NDataTable as unknown as Component,
  Dialog: NModal as unknown as Component,
  Pagination: NPagination as unknown as Component,
  Provider: NConfigProvider as unknown as Component,
  Checkbox: NCheckbox as unknown as Component,
  Switch: NSwitch as unknown as Component,
  Radio: NRadio as unknown as Component,
  RadioGroup: NRadioGroup as unknown as Component,
  Textarea: NInput as unknown as Component,
  Tag: NTag as unknown as Component,
  Alert: NAlert as unknown as Component,
  Spin: NSpin as unknown as Component,
  Empty: NEmpty as unknown as Component,
  darkTheme,
});

export type { Column, Option } from './factory';
export { naive };
