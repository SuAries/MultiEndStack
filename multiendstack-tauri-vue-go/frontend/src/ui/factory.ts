import { defineComponent, h, onBeforeUnmount, onMounted, onUpdated, ref, watchEffect, type Component, type PropType, type VNodeChild } from 'vue';
export interface Column {
  key: string;
  title: string;
  width?: number;
  fixed?: 'left' | 'right';
}
export interface Option {
  label: string;
  value: string;
}
interface NativeKit {
  Button: Component;
  Input: Component;
  Select: Component;
  Table: Component;
  Column?: Component;
  Option?: Component;
  Dialog?: Component;
  Pagination?: Component;
  Provider?: Component;
  Checkbox?: Component;
  Switch?: Component;
  Radio?: Component;
  RadioGroup?: Component;
  Textarea?: Component;
  Tag?: Component;
  Alert?: Component;
  Spin?: Component;
  Empty?: Component;
  Segmented?: Component;
  darkTheme?: unknown;
  darkAlgorithm?: unknown;
  locale?: unknown;
}
export function createKit(kind: string, native: NativeKit) {
  const UiButton = defineComponent({
    inheritAttrs: false,
    props: {
      kind: { type: String, default: 'default' },
      loading: Boolean,
      disabled: Boolean,
      htmlType: { type: String, default: 'button' },
    },
    setup(p, { slots, attrs }) {
      return () =>
        h(
          native.Button,
          {
            ...attrs,
            loading: p.loading,
            disabled: p.disabled,
            ...(kind === 'element-plus'
              ? {
                  type:
                    p.kind === 'primary' ? 'primary' : p.kind === 'danger' ? 'danger' : undefined,
                  link: p.kind === 'text',
                  nativeType: p.htmlType,
                }
              : kind === 'naive'
                ? {
                    type:
                      p.kind === 'primary' ? 'primary' : p.kind === 'danger' ? 'error' : 'default',
                    text: p.kind === 'text',
                    attrType: p.htmlType,
                  }
                : kind === 'tdesign'
                  ? {
                      theme:
                        p.kind === 'danger'
                          ? 'danger'
                          : p.kind === 'primary'
                            ? 'primary'
                            : 'default',
                      variant:
                        p.kind === 'text'
                          ? 'text'
                          : p.kind === 'primary' || p.kind === 'danger'
                            ? 'base'
                            : 'outline',
                      type: p.htmlType,
                    }
                  : {
                      type:
                        p.kind === 'primary' ? 'primary' : p.kind === 'text' ? 'text' : 'default',
                      danger: p.kind === 'danger',
                      status: p.kind === 'danger' ? 'danger' : undefined,
                      htmlType: p.htmlType,
                    }),
          },
          slots,
        );
    },
  });
  const UiInput = defineComponent({
    inheritAttrs: false,
    props: {
      modelValue: { type: String, default: '' },
      type: { type: String, default: 'text' },
      disabled: Boolean,
      placeholder: String,
    },
    emits: ['update:modelValue'],
    setup(p, { attrs, emit }) {
      return () => {
        const inputAttributes = Object.fromEntries(
          Object.entries(attrs).filter(
            ([key]) =>
              key.startsWith('aria-') ||
              ['id', 'autocomplete', 'required', 'min', 'max', 'step', 'inputmode'].includes(key),
          ),
        );
        const outerAttributes = ['arco', 'tdesign', 'naive'].includes(kind)
          ? Object.fromEntries(Object.entries(attrs).filter(([key]) => !(key in inputAttributes)))
          : attrs;
        // TDesign exposes its native input ref instead of an input-attributes property.
        const inputRef =
          kind === 'tdesign'
            ? (instance: unknown) => {
                const element = (instance as { inputRef?: HTMLInputElement } | null)?.inputRef;
                if (element)
                  for (const [key, value] of Object.entries(inputAttributes))
                    element.setAttribute(key, String(value));
              }
            : undefined;
        return h(native.Input, {
          ...outerAttributes,
          ...(kind === 'arco' ? { inputAttrs: inputAttributes } : {}),
          ...(kind === 'tdesign' ? { ref: inputRef, autocomplete: attrs.autocomplete } : {}),
          ...(kind === 'naive' ? { inputProps: inputAttributes } : {}),
          type: ['arco', 'naive', 'tdesign'].includes(kind) && p.type === 'email' ? 'text' : p.type,
          disabled: p.disabled,
          placeholder: p.placeholder,
          ...(kind === 'element-plus' || kind === 'arco'
            ? {
                modelValue: p.modelValue,
                'onUpdate:modelValue': (value: string) => emit('update:modelValue', value),
              }
            : {
                value: p.modelValue,
                'onUpdate:value': (value: string) => emit('update:modelValue', value),
                ...(kind === 'tdesign'
                  ? { onChange: (value: string) => emit('update:modelValue', value) }
                  : {}),
              }),
        });
      };
    },
  });
  const UiSelect = defineComponent({
    inheritAttrs: false,
    props: {
      modelValue: { type: String, default: '' },
      options: { type: Array as PropType<Option[]>, required: true },
      disabled: Boolean,
    },
    emits: ['update:modelValue'],
    setup(p, { attrs, emit }) {
      const update = (value: string | number) => emit('update:modelValue', String(value ?? ''));
      const wrapperRef = ref<HTMLElement | null>(null);
      const syncComboboxLabel = () => {
        const label = typeof attrs['aria-label'] === 'string' ? attrs['aria-label'].trim() : '';
        if (!label || !wrapperRef.value) return;
        wrapperRef.value
          .querySelectorAll<HTMLElement>('input[role="combobox"], [role="combobox"]')
          .forEach((element) => {
            if (!element.getAttribute('aria-label') && !element.getAttribute('aria-labelledby')) {
              element.setAttribute('aria-label', label);
            }
          });
      };
      onMounted(syncComboboxLabel);
      onUpdated(syncComboboxLabel);
      return () => {
        const accessibleLabel =
          typeof attrs['aria-label'] === 'string' && attrs['aria-label'].trim()
            ? attrs['aria-label'].trim()
            : undefined;
        return h(
          'div',
          {
            ref: wrapperRef,
            class: 'os-select',
            onClick: (event: Event) => event.preventDefault(),
            'data-select-label': accessibleLabel ?? '',
          },
          [
            h(
              native.Select,
              {
                ...attrs,
                disabled: p.disabled,
                ...(kind === 'element-plus' || kind === 'arco'
                  ? { modelValue: p.modelValue, 'onUpdate:modelValue': update }
                  : {
                      value: p.modelValue,
                      'onUpdate:value': update,
                      ...(kind === 'tdesign' ? { onChange: update } : {}),
                    }),
                options: p.options,
                placeholder: '请选择',
                ...(kind === 'element-plus'
                  ? {
                      emptyValues: [null, undefined],
                      ariaLabel: accessibleLabel,
                      teleported: attrs.teleported ?? false,
                    }
                  : {}),
              },
              native.Option
                ? {
                    default: () =>
                      p.options.map((option) =>
                        h(
                          native.Option!,
                          { key: option.value, label: option.label, value: option.value },
                          () => option.label,
                        ),
                      ),
                  }
                : undefined,
            ),
          ],
        );
      };
    },
  });
  const UiTable = defineComponent({
    props: {
      rows: { type: Array as PropType<object[]>, required: true },
      columns: { type: Array as PropType<Column[]>, required: true },
      loading: Boolean,
    },
    setup(p, { slots }) {
      const cell = (column: Column, row: Record<string, unknown>): VNodeChild =>
        slots[column.key]?.({ row }) ?? String(row[column.key] ?? '—');
      const fixedClass = (column: Column) =>
        column.fixed === 'right'
          ? 'is-fixed-right'
          : column.fixed === 'left'
            ? 'is-fixed-left'
            : undefined;
      return () => {
        // Element Plus uses split header/body tables that fail axe td-has-header;
        // render one semantic table with scope="col" instead.
        if (kind === 'element-plus') {
          const rows = p.rows as Record<string, unknown>[];
          return h('div', { class: 'ui-native-table', 'aria-busy': p.loading ? 'true' : undefined }, [
            h('table', { class: 'data-table' }, [
              h(
                'thead',
                {},
                h(
                  'tr',
                  {},
                  p.columns.map((column) =>
                    h(
                      'th',
                      {
                        key: column.key,
                        scope: 'col',
                        class: fixedClass(column),
                        style: column.width ? { minWidth: `${column.width}px` } : undefined,
                      },
                      column.title,
                    ),
                  ),
                ),
              ),
              h(
                'tbody',
                {},
                rows.length
                  ? rows.map((row, index) =>
                      h(
                        'tr',
                        { key: String(row.id ?? index) },
                        p.columns.map((column) =>
                          h('td', { key: column.key, class: fixedClass(column) }, [cell(column, row)]),
                        ),
                      ),
                    )
                  : [
                      h('tr', { key: 'empty' }, [
                        h(
                          'td',
                          { colspan: p.columns.length, class: 'table-empty' },
                          p.loading ? '正在加载…' : '暂无数据',
                        ),
                      ]),
                    ],
              ),
            ]),
          ]);
        }
        if (kind === 'naive')
          return h(native.Table, {
            data: p.rows,
            loading: p.loading,
            bordered: false,
            rowKey: (row: { id: number }) => row.id,
            columns: p.columns.map((column) => ({
              key: column.key,
              title: column.title,
              minWidth: column.width,
              fixed: column.fixed,
              render: (row: Record<string, unknown>) => cell(column, row),
            })),
          });
        if (kind === 'tdesign')
          return h(native.Table, {
            data: p.rows,
            loading: p.loading,
            rowKey: 'id',
            bordered: false,
            columns: p.columns.map((column) => ({
              colKey: column.key,
              title: column.title,
              minWidth: column.width,
              fixed: column.fixed,
              cell: (_h: unknown, { row }: { row: Record<string, unknown> }) => cell(column, row),
            })),
          });
        return h(native.Table, {
          ...(kind === 'ant-design' ? { dataSource: p.rows } : { data: p.rows }),
          rowKey: 'id',
          loading: p.loading,
          pagination: false,
          columns: p.columns.map((column) => ({
            key: column.key,
            dataIndex: column.key,
            title: column.title,
            width: column.width,
            fixed: column.fixed,
            customRender: ({ record }: { record: Record<string, unknown> }) => cell(column, record),
            render: ({ record }: { record: Record<string, unknown> }) => cell(column, record),
          })),
        });
      };
    },
  });
  const UiDialog = defineComponent({
    inheritAttrs: false,
    props: {
      title: { type: String, required: true },
      busy: Boolean,
      width: { type: String, default: '560px' },
    },
    emits: ['close'],
    setup(p, { slots, attrs, emit }) {
      const close = () => {
        if (!p.busy) emit('close');
      };
      return () => {
        if (!native.Dialog) {
          return h('dialog', { open: true, class: ['modal', attrs.class], onCancel: (event: Event) => { event.preventDefault(); close(); } }, [
            h('header', { class: 'modal-head' }, [h('h2', p.title), h('button', { type: 'button', class: 'icon-button', disabled: p.busy, 'aria-label': '关闭弹窗', onClick: close }, '×')]),
            slots.default?.(),
          ]);
        }
        if (kind === 'element-plus') {
          return h(
            native.Dialog,
            {
              ...attrs,
              modelValue: true,
              title: p.title,
              width: p.width,
              appendToBody: true,
              closeOnClickModal: !p.busy,
              closeOnPressEscape: !p.busy,
              showClose: !p.busy,
              destroyOnClose: true,
              class: attrs.class,
              'onUpdate:modelValue': (open: boolean) => {
                if (!open) close();
              },
              onClose: close,
            },
            { default: () => slots.default?.() },
          );
        }
        if (kind === 'naive') {
          return h(
            native.Dialog,
            {
              ...attrs,
              show: true,
              preset: 'card',
              title: p.title,
              style: { width: p.width },
              maskClosable: !p.busy,
              closable: !p.busy,
              autoFocus: false,
              'onUpdate:show': (open: boolean) => {
                if (!open) close();
              },
            },
            { default: () => slots.default?.() },
          );
        }
        if (kind === 'tdesign') {
          return h(
            native.Dialog,
            {
              ...attrs,
              visible: true,
              header: p.title,
              width: p.width,
              attach: 'body',
              dialogClassName: 'multiendstack-ui-dialog',
              'aria-label': p.title,
              closeOnOverlayClick: !p.busy,
              closeOnEscKeydown: !p.busy,
              destroyOnClose: true,
              footer: false,
              onClose: close,
              'onUpdate:visible': (open: boolean) => {
                if (!open) close();
              },
            },
            { body: () => slots.default?.() },
          );
        }
        // ant-design / arco
        return h(
          native.Dialog,
          {
            ...attrs,
            ...(kind === 'arco'
              ? {
                  visible: true,
                  modalClass: 'multiendstack-ui-dialog',
                  'onUpdate:visible': (open: boolean) => {
                    if (!open) close();
                  },
                }
              : {
                  open: true,
                  'onUpdate:open': (open: boolean) => {
                    if (!open) close();
                  },
                }),
            title: p.title,
            width: p.width,
            footer: null,
            maskClosable: !p.busy,
            closable: !p.busy,
            destroyOnClose: true,
            unmountOnClose: true,
            onCancel: close,
            onClose: close,
          },
          { default: () => slots.default?.() },
        );
      };
    },
  });
  const UiPagination = defineComponent({
    props: {
      total: { type: Number, required: true },
      page: { type: Number, required: true },
      pageSize: { type: Number, required: true },
      disabled: Boolean,
      pageSizes: { type: Array as PropType<number[]>, default: () => [10, 20, 50, 100] },
    },
    emits: ['update:page', 'update:pageSize'],
    setup(p, { emit }) {
      const navRef = ref<HTMLElement | null>(null);
      const syncPaginationCombobox = () => {
        if (!navRef.value) return;
        navRef.value
          .querySelectorAll<HTMLElement>('input[role="combobox"], [role="combobox"]')
          .forEach((element) => {
            if (!element.getAttribute('aria-label') && !element.getAttribute('aria-labelledby')) {
              element.setAttribute('aria-label', '每页显示条数');
            }
          });
      };
      onMounted(syncPaginationCombobox);
      onUpdated(syncPaginationCombobox);
      return () => {
        if (!native.Pagination) {
          return h('div', { class: 'pagination' }, `共 ${p.total} 条`);
        }
        if (kind === 'element-plus') {
          return h(
            'nav',
            { ref: navRef, class: 'os-pagination', 'aria-label': '分页' },
            [
              h(native.Pagination, {
                background: true,
                layout: 'total, sizes, prev, pager, next, jumper',
                total: p.total,
                currentPage: p.page,
                pageSize: p.pageSize,
                pageSizes: p.pageSizes,
                disabled: p.disabled,
                popperClass: 'os-pagination-size-popper',
                'onUpdate:currentPage': (value: number) => emit('update:page', value),
                'onUpdate:pageSize': (value: number) => emit('update:pageSize', value),
              }),
            ],
          );
        }
        if (kind === 'naive') {
          return h(native.Pagination, {
            page: p.page,
            pageSize: p.pageSize,
            itemCount: p.total,
            pageSizes: p.pageSizes,
            showSizePicker: true,
            showQuickJumper: true,
            disabled: p.disabled,
            'onUpdate:page': (value: number) => emit('update:page', value),
            'onUpdate:pageSize': (value: number) => emit('update:pageSize', value),
          });
        }
        if (kind === 'tdesign') {
          return h(native.Pagination, {
            total: p.total,
            current: p.page,
            pageSize: p.pageSize,
            pageSizeOptions: p.pageSizes,
            showPageSize: true,
            showJumper: true,
            disabled: p.disabled,
            onChange: (value: { current: number; pageSize: number }) => {
              emit('update:page', value.current);
              emit('update:pageSize', value.pageSize);
            },
            'onUpdate:current': (value: number) => emit('update:page', value),
            'onUpdate:pageSize': (value: number) => emit('update:pageSize', value),
          });
        }
        if (kind === 'arco') {
          return h(native.Pagination, {
            total: p.total,
            current: p.page,
            pageSize: p.pageSize,
            pageSizeOptions: p.pageSizes.map(String),
            showTotal: true,
            showPageSize: true,
            showJumper: true,
            disabled: p.disabled,
            onChange: (page: number) => emit('update:page', page),
            onPageSizeChange: (size: number) => {
              emit('update:pageSize', size);
              emit('update:page', 1);
            },
          });
        }
        return h(native.Pagination, {
          total: p.total,
          current: p.page,
          pageSize: p.pageSize,
          pageSizeOptions: p.pageSizes,
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total: number) => `共 ${total} 条`,
          disabled: p.disabled,
          onChange: (page: number, pageSize: number) => {
            emit('update:page', page);
            emit('update:pageSize', pageSize);
          },
          onShowSizeChange: (_page: number, size: number) => {
            emit('update:pageSize', size);
            emit('update:page', 1);
          },
        });
      };
    },
  });
  const UiProvider = defineComponent({
    props: { accent: String, theme: String },
    setup(p, { slots }) {
      let dialogObserver: MutationObserver | undefined;
      const ensureDialogRoles = () => {
        // Some library modals omit role=dialog in the a11y tree; keep Playwright and AT consistent.
        document.querySelectorAll('.arco-modal, .t-dialog, .t-dialog__modal').forEach((element) => {
          if (!element.getAttribute('role')) element.setAttribute('role', 'dialog');
          if (!element.getAttribute('aria-modal')) element.setAttribute('aria-modal', 'true');
        });
      };
      onMounted(() => {
        document.documentElement.dataset.uiLibrary = kind;
        if (kind === 'arco' || kind === 'tdesign') {
          ensureDialogRoles();
          dialogObserver = new MutationObserver(ensureDialogRoles);
          dialogObserver.observe(document.body, { childList: true, subtree: true });
        }
      });
      onBeforeUnmount(() => {
        dialogObserver?.disconnect();
        if (document.documentElement.dataset.uiLibrary === kind) delete document.documentElement.dataset.uiLibrary;
        if (kind === 'arco') document.body.removeAttribute('arco-theme');
      });
      // Arco applies dark mode via body attribute, not ConfigProvider.theme.
      watchEffect(() => {
        if (kind !== 'arco') return;
        if (p.theme === 'dark') document.body.setAttribute('arco-theme', 'dark');
        else document.body.removeAttribute('arco-theme');
      });
      return () =>
        native.Provider
          ? h(
              native.Provider,
              kind === 'ant-design'
                ? {
                    locale: native.locale,
                    // Decorative wave containers can intercept submit activation in WebKit.
                    wave: { disabled: true },
                    theme: {
                      algorithm: p.theme === 'dark' ? native.darkAlgorithm : undefined,
                      token: { colorPrimary: p.accent, borderRadius: 5 },
                    },
                  }
                : kind === 'naive'
                  ? {
                      theme: p.theme === 'dark' ? native.darkTheme : null,
                      themeOverrides: {
                        common: {
                          primaryColor: p.accent,
                          primaryColorHover: p.accent,
                          primaryColorPressed: p.accent,
                        },
                      },
                    }
                  : kind === 'arco'
                    ? {}
                    : kind === 'tdesign'
                      ? {
                          globalConfig: { classPrefix: 't' },
                        }
                      : native.locale
                        ? {
                            locale: native.locale,
                            namespace: 'el',
                            button: { autoInsertSpace: false },
                          }
                        : {},
              slots,
            )
          : slots.default?.();
    },
  });

  const bindBool = (value: boolean, update: (next: boolean) => void) => {
    if (kind === 'element-plus') return { modelValue: value, 'onUpdate:modelValue': update };
    if (kind === 'arco') return { modelValue: value, 'onUpdate:modelValue': update, checked: value, 'onUpdate:checked': update };
    if (kind === 'tdesign') return { value, checked: value, onChange: update };
    if (kind === 'naive') return { value, 'onUpdate:value': update };
    return {
      checked: value,
      'onUpdate:checked': update,
      onChange: (next: boolean | { target?: { checked?: boolean } }) =>
        update(typeof next === 'boolean' ? next : !!next?.target?.checked),
    };
  };

  const UiCheckbox = defineComponent({
    inheritAttrs: false,
    props: {
      modelValue: { type: [Boolean, Array] as PropType<boolean | string[]>, default: false },
      value: { type: String, default: '' },
      disabled: Boolean,
    },
    emits: ['update:modelValue'],
    setup(p, { slots, attrs, emit }) {
      return () => {
        const isGroup = Array.isArray(p.modelValue);
        const checked = isGroup ? p.modelValue.includes(p.value) : !!p.modelValue;
        const update = (next: boolean) => {
          if (isGroup) {
            const current = p.modelValue as string[];
            emit('update:modelValue', next ? [...new Set([...current, p.value])] : current.filter((item) => item !== p.value));
          } else emit('update:modelValue', next);
        };
        if (!native.Checkbox) {
          return h('label', { class: 'check-label', ...attrs }, [
            h('input', { type: 'checkbox', checked, disabled: p.disabled, onChange: (event: Event) => update((event.target as HTMLInputElement).checked) }),
            slots.default?.(),
          ]);
        }
        const checkboxBind =
          kind === 'naive'
            ? { checked, 'onUpdate:checked': update }
            : { value: p.value || undefined, ...bindBool(checked, update) };
        return h(native.Checkbox, { ...attrs, disabled: p.disabled, ...checkboxBind }, { default: () => slots.default?.() });
      };
    },
  });

  const UiSwitch = defineComponent({
    inheritAttrs: false,
    props: { modelValue: Boolean, disabled: Boolean },
    emits: ['update:modelValue'],
    setup(p, { attrs, emit }) {
      return () => {
        const update = (next: boolean) => emit('update:modelValue', next);
        if (!native.Switch) {
          return h('label', { class: 'check-label', ...attrs }, [
            h('input', { type: 'checkbox', role: 'switch', checked: p.modelValue, disabled: p.disabled, onChange: (event: Event) => update((event.target as HTMLInputElement).checked) }),
          ]);
        }
        return h(native.Switch, { ...attrs, disabled: p.disabled, ...bindBool(!!p.modelValue, update) });
      };
    },
  });

  const UiRadioGroup = defineComponent({
    inheritAttrs: false,
    props: {
      modelValue: { type: String, default: '' },
      options: { type: Array as PropType<Option[]>, required: true },
      disabled: Boolean,
    },
    emits: ['update:modelValue'],
    setup(p, { attrs, emit }) {
      const update = (value: string) => emit('update:modelValue', String(value ?? ''));
      return () => {
        if (!native.RadioGroup) {
          return h(
            'div',
            { class: 'os-radio-group', role: 'radiogroup', ...attrs },
            p.options.map((option) =>
              h('label', { class: 'check-label', key: option.value }, [
                h('input', {
                  type: 'radio',
                  name: String(attrs['aria-label'] ?? 'os-radio'),
                  value: option.value,
                  checked: p.modelValue === option.value,
                  disabled: p.disabled,
                  onChange: () => update(option.value),
                }),
                option.label,
              ]),
            ),
          );
        }
        const groupProps =
          kind === 'element-plus' || kind === 'arco'
            ? { modelValue: p.modelValue, 'onUpdate:modelValue': update }
            : kind === 'tdesign'
              ? { value: p.modelValue, onChange: update, 'onUpdate:value': update }
              : { value: p.modelValue, 'onUpdate:value': update, onChange: (event: string | { target?: { value?: string } }) => update(typeof event === 'string' ? event : String(event?.target?.value ?? '')) };
        return h(
          native.RadioGroup,
          { ...attrs, disabled: p.disabled, options: kind === 'naive' || kind === 'ant-design' || kind === 'arco' || kind === 'tdesign' ? p.options.map((o) => ({ ...o, label: o.label })) : undefined, ...groupProps },
          native.Radio && (kind === 'element-plus' || !['naive', 'ant-design', 'arco', 'tdesign'].includes(kind))
            ? {
                default: () =>
                  p.options.map((option) =>
                    h(native.Radio!, { key: option.value, label: option.value, value: option.value }, () => option.label),
                  ),
              }
            : undefined,
        );
      };
    },
  });

  const UiTextarea = defineComponent({
    inheritAttrs: false,
    props: {
      modelValue: { type: String, default: '' },
      rows: { type: Number, default: 4 },
      placeholder: String,
      disabled: Boolean,
      maxlength: Number,
    },
    emits: ['update:modelValue'],
    setup(p, { attrs, emit }) {
      return () => {
        const update = (value: string) => emit('update:modelValue', value);
        if (!native.Textarea) {
          return h('textarea', {
            ...attrs,
            class: ['os-textarea', attrs.class],
            value: p.modelValue,
            rows: p.rows,
            placeholder: p.placeholder,
            disabled: p.disabled,
            maxlength: p.maxlength,
            onInput: (event: Event) => update((event.target as HTMLTextAreaElement).value),
          });
        }
        const valueProps =
          kind === 'element-plus' || kind === 'arco'
            ? { modelValue: p.modelValue, 'onUpdate:modelValue': update }
            : { value: p.modelValue, 'onUpdate:value': update, onChange: (value: string) => update(value) };
        return h(native.Textarea, {
          ...attrs,
          ...valueProps,
          rows: p.rows,
          autosize: kind === 'element-plus' ? { minRows: p.rows } : undefined,
          type: kind === 'element-plus' || kind === 'naive' ? 'textarea' : undefined,
          placeholder: p.placeholder,
          disabled: p.disabled,
          maxlength: p.maxlength,
          maxLength: p.maxlength,
        });
      };
    },
  });

  const UiTag = defineComponent({
    inheritAttrs: false,
    setup(_, { slots, attrs }) {
      return () => (native.Tag ? h(native.Tag, { ...attrs }, { default: () => slots.default?.() }) : h('span', { class: 'tag', ...attrs }, slots.default?.()));
    },
  });

  const UiAlert = defineComponent({
    inheritAttrs: false,
    props: {
      type: { type: String as PropType<'error' | 'success' | 'info' | 'warning'>, default: 'info' },
      closable: Boolean,
    },
    setup(p, { slots, attrs }) {
      return () => {
        if (!native.Alert) {
          return h('div', { class: ['notice', p.type === 'error' ? 'error' : p.type === 'success' ? '' : p.type], role: p.type === 'error' ? 'alert' : 'status', ...attrs }, slots.default?.());
        }
        const tone = kind === 'naive' && p.type === 'error' ? 'error' : kind === 'tdesign' && p.type === 'error' ? 'error' : p.type === 'error' ? (kind === 'ant-design' || kind === 'arco' ? 'error' : 'error') : p.type;
        return h(
          native.Alert,
          {
            ...attrs,
            type: tone === 'error' && kind === 'element-plus' ? 'error' : tone,
            theme: kind === 'tdesign' ? (p.type === 'error' ? 'error' : p.type) : undefined,
            status: kind === 'arco' ? (p.type === 'error' ? 'error' : p.type) : undefined,
            closable: p.closable,
            showIcon: true,
          },
          { default: () => slots.default?.(), message: () => slots.default?.() },
        );
      };
    },
  });

  const UiSpin = defineComponent({
    props: { spinning: Boolean },
    setup(p, { slots }) {
      return () => {
        if (!native.Spin) return h('div', { class: p.spinning ? 'os-spinning' : undefined, 'aria-busy': p.spinning || undefined }, slots.default?.());
        if (kind === 'element-plus') return h('div', { class: 'os-spin-wrap', 'v-loading': p.spinning, elementLoading: p.spinning }, slots.default?.());
        return h(native.Spin, { spinning: p.spinning, loading: p.spinning, show: p.spinning }, { default: () => slots.default?.() });
      };
    },
  });

  const UiEmpty = defineComponent({
    props: { description: { type: String, default: '暂无数据' } },
    setup(p) {
      return () => (native.Empty ? h(native.Empty, { description: p.description, descriptionText: p.description }) : h('p', { class: 'empty' }, p.description));
    },
  });

  const UiSegmented = defineComponent({
    inheritAttrs: false,
    props: {
      modelValue: { type: String, default: '' },
      options: { type: Array as PropType<Option[]>, required: true },
      disabled: Boolean,
    },
    emits: ['update:modelValue'],
    setup(p, { attrs, emit }) {
      const update = (value: string) => emit('update:modelValue', String(value ?? ''));
      return () => {
        if (native.Segmented) {
          const valueProps =
            kind === 'element-plus' || kind === 'arco'
              ? { modelValue: p.modelValue, 'onUpdate:modelValue': update }
              : { value: p.modelValue, 'onUpdate:value': update, onChange: update };
          return h(native.Segmented, {
            ...attrs,
            ...valueProps,
            disabled: p.disabled,
            options: p.options.map((option) => (kind === 'ant-design' ? { label: option.label, value: option.value } : option)),
          });
        }
        return h(
          'div',
          { class: 'segmented', role: 'group', ...attrs },
          p.options.map((option) =>
            h(
              'button',
              {
                key: option.value,
                type: 'button',
                class: ['segment', p.modelValue === option.value ? 'selected' : ''],
                disabled: p.disabled,
                'aria-pressed': p.modelValue === option.value,
                onClick: () => update(option.value),
              },
              option.label,
            ),
          ),
        );
      };
    },
  });

  return {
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
  };
}
