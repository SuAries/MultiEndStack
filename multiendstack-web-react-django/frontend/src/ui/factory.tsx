import { createElement as h, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
export interface Option {
  label: string;
  value: string;
}
export interface Column<T> {
  key: string;
  title: string;
  width?: number;
  fixed?: 'left' | 'right';
  render?: (row: T) => ReactNode;
}
interface NativeKit {
  Button: ComponentType<Record<string, unknown>>;
  Input: ComponentType<Record<string, unknown>>;
  Select: ComponentType<Record<string, unknown>>;
  Table: ComponentType<Record<string, unknown>>;
  Dialog?: ComponentType<Record<string, unknown>>;
  Pagination?: ComponentType<Record<string, unknown>>;
  Provider?: ComponentType<Record<string, unknown>>;
  Checkbox?: ComponentType<Record<string, unknown>>;
  Switch?: ComponentType<Record<string, unknown>>;
  RadioGroup?: ComponentType<Record<string, unknown>>;
  Textarea?: ComponentType<Record<string, unknown>>;
  Tag?: ComponentType<Record<string, unknown>>;
  Alert?: ComponentType<Record<string, unknown>>;
  Spin?: ComponentType<Record<string, unknown>>;
  Empty?: ComponentType<Record<string, unknown>>;
  Segmented?: ComponentType<Record<string, unknown>>;
  darkAlgorithm?: unknown;
  locale?: unknown;
}
export function createKit(kind: string, native: NativeKit) {
  function UiButton(p: {
    children?: ReactNode;
    kind?: string;
    loading?: boolean;
    disabled?: boolean;
    htmlType?: 'button' | 'submit';
    onClick?: () => void;
    'aria-label'?: string;
    'aria-expanded'?: boolean | string;
    'aria-controls'?: string;
    'aria-pressed'?: boolean;
    title?: string;
    className?: string;
    style?: React.CSSProperties;
  }) {
    const { kind: tone = 'default', htmlType = 'button', ...attrs } = p;
    const appearance =
      kind === 'tdesign'
        ? {
            theme: tone === 'primary' ? 'primary' : tone === 'danger' ? 'danger' : 'default',
            variant:
              tone === 'text'
                ? 'text'
                : tone === 'primary' || tone === 'danger'
                  ? 'base'
                  : 'outline',
            type: htmlType,
            // Preserve native disabled semantics; TDesign otherwise switches to a div.
            tag: 'button',
          }
        : {
            type: tone === 'primary' ? 'primary' : tone === 'text' ? 'text' : 'default',
            htmlType,
            ...(kind === 'ant-design'
              ? { danger: tone === 'danger' }
              : { status: tone === 'danger' ? 'danger' : undefined }),
          };
    // Keep decorative loading animations out of the button's accessible name.
    const loading =
      kind === 'ant-design' && p.loading
        ? { icon: h('span', { className: 'button-spinner', 'aria-hidden': true }) }
        : p.loading;
    return h(native.Button, {
      ...attrs,
      ...appearance,
      loading,
      disabled: p.disabled || p.loading,
      'aria-busy': p.loading || undefined,
    });
  }
  function UiInput(p: {
    value: string;
    onChange: (value: string) => void;
    type?: string;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
    min?: number | string;
    max?: number | string;
    step?: number | string;
    inputMode?: string;
    id?: string;
    'aria-label'?: string;
    autoComplete?: string;
  }) {
    const { 'aria-label': accessibleLabel, autoComplete, id, ...input } = p;
    const ref = (instance: { inputElement?: HTMLInputElement } | null) => {
      if (instance?.inputElement) {
        if (accessibleLabel) instance.inputElement.setAttribute('aria-label', accessibleLabel);
        if (id) instance.inputElement.id = id;
        if (p.min !== undefined) instance.inputElement.min = String(p.min);
        if (p.max !== undefined) instance.inputElement.max = String(p.max);
        if (p.step !== undefined) instance.inputElement.step = String(p.step);
      }
    };
    return h(native.Input, {
      ...input,
      ...(kind === 'tdesign'
        ? { ref, autocomplete: autoComplete }
        : { 'aria-label': accessibleLabel, autoComplete, id }),
      onChange: (value: string | { target: { value: string } }) =>
        p.onChange(typeof value === 'string' ? value : value.target.value),
    });
  }
  function UiSelect(p: {
    value: string;
    options: Option[];
    onChange: (value: string) => void;
    disabled?: boolean;
    id?: string;
    'aria-label'?: string;
  }) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const accessibleLabel = p['aria-label']?.trim();
    useEffect(() => {
      if (!accessibleLabel || !wrapperRef.current) return;
      wrapperRef.current
        .querySelectorAll<HTMLElement>('input[role="combobox"], [role="combobox"]')
        .forEach((element) => {
          if (!element.getAttribute('aria-label') && !element.getAttribute('aria-labelledby')) {
            element.setAttribute('aria-label', accessibleLabel);
          }
        });
    }, [accessibleLabel, p.value, p.disabled]);
    return h(
      'div',
      {
        ref: wrapperRef,
        className: 'os-select',
        onClick: (event: { preventDefault(): void }) => event.preventDefault(),
        'data-select-label': accessibleLabel,
      },
      h(native.Select, {
        ...p,
        ...(kind === 'ant-design' || kind === 'arco'
          ? {
              getPopupContainer: (trigger: HTMLElement) =>
                trigger.closest('.ant-modal-content, .arco-modal-content, dialog.modal, .appearance-panel-shell') ??
                document.body,
            }
          : {}),
        onChange: (value: unknown) => p.onChange(String(value ?? '')),
        style: { minWidth: 140, width: '100%' },
      }),
    );
  }
  function UiTable<T extends { id: string | number }>(p: {
    rows: T[];
    columns: Column<T>[];
    loading?: boolean;
  }) {
    const cell = (column: Column<T>, row: T) =>
      column.render?.(row) ?? String((row as Record<string, unknown>)[column.key] ?? '—');
    const columns = p.columns.map((column) =>
      kind === 'tdesign'
        ? {
            colKey: column.key,
            title: column.title,
            minWidth: column.width,
            fixed: column.fixed,
            cell: ({ row }: { row: T }) => cell(column, row),
          }
        : {
            key: column.key,
            dataIndex: column.key,
            title: column.title,
            width: column.width,
            fixed: column.fixed,
            render: (_value: unknown, row: T) => cell(column, row),
          },
    );
    const hasFixed = p.columns.some((column) => !!column.fixed);
    return h(native.Table, {
      ...(kind === 'ant-design'
        ? { dataSource: p.rows, ...(hasFixed ? { scroll: { x: 'max-content' } } : {}) }
        : { data: p.rows }),
      columns,
      rowKey: 'id',
      loading: p.loading,
      pagination: false,
      ...(kind === 'arco' ? { border: false } : { bordered: false }),
    });
  }
  function UiDialog(p: {
    title: string;
    busy?: boolean;
    width?: string | number;
    className?: string;
    onClose: () => void;
    children?: ReactNode;
  }) {
    const close = () => {
      if (!p.busy) p.onClose();
    };
    if (!native.Dialog) {
      return h('dialog', { open: true, className: `modal ${p.className ?? ''}` }, [
        h('header', { className: 'modal-head', key: 'head' }, [
          h('h2', { key: 'title' }, p.title),
          h('button', { key: 'close', type: 'button', className: 'icon-button', disabled: p.busy, 'aria-label': '关闭弹窗', onClick: close }, '×'),
        ]),
        p.children,
      ]);
    }
    const width = p.width ?? (p.className?.includes('settings-drawer') ? 420 : p.className?.includes('menu-dialog') ? 760 : 560);
    if (kind === 'tdesign') {
      return h(
        native.Dialog,
        {
          visible: true,
          header: p.title,
          width,
          className: p.className,
          attach: 'body',
          dialogClassName: 'multiendstack-ui-dialog',
          closeOnOverlayClick: !p.busy,
          closeOnEscKeydown: !p.busy,
          destroyOnClose: true,
          footer: false,
          onClose: close,
          onCloseBtnClick: close,
        },
        p.children,
      );
    }
    if (kind === 'arco') {
      return h(
        native.Dialog,
        {
          visible: true,
          title: p.title,
          style: { width },
          className: p.className,
          wrapClassName: 'multiendstack-ui-dialog',
          footer: null,
          maskClosable: !p.busy,
          closable: !p.busy,
          unmountOnExit: true,
          onCancel: close,
        },
        p.children,
      );
    }
    return h(
      native.Dialog,
      {
        open: true,
        title: p.title,
        width,
        className: p.className,
        footer: null,
        mask: { closable: !p.busy },
        closable: !p.busy,
        destroyOnHidden: true,
        onCancel: close,
      },
      p.children,
    );
  }
  function UiPagination(p: {
    total: number;
    page: number;
    pageSize: number;
    disabled?: boolean;
    pageSizes?: number[];
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
  }) {
    if (!native.Pagination) return h('div', { className: 'pagination' }, `共 ${p.total} 条`);
    const pageSizes = p.pageSizes ?? [10, 20, 50, 100];
    if (kind === 'tdesign') {
      return h(native.Pagination, {
        total: p.total,
        current: p.page,
        pageSize: p.pageSize,
        pageSizeOptions: pageSizes,
        showPageSize: true,
        showJumper: true,
        disabled: p.disabled,
        onChange: (page: number) => p.onPageChange(page),
        onPageSizeChange: (size: number) => p.onPageSizeChange(size),
      });
    }
    if (kind === 'arco') {
      return h(native.Pagination, {
        total: p.total,
        current: p.page,
        pageSize: p.pageSize,
        sizeOptions: pageSizes,
        showTotal: true,
        sizeCanChange: true,
        disabled: p.disabled,
        onChange: (page: number) => p.onPageChange(page),
        onPageSizeChange: (size: number) => p.onPageSizeChange(size),
      });
    }
    return h(native.Pagination, {
      total: p.total,
      current: p.page,
      pageSize: p.pageSize,
      pageSizeOptions: pageSizes,
      showSizeChanger: true,
      showQuickJumper: true,
      showTotal: (total: number) => `共 ${total} 条`,
      disabled: p.disabled,
      onChange: (page: number, pageSize: number) => {
        p.onPageChange(page);
        if (pageSize !== p.pageSize) p.onPageSizeChange(pageSize);
      },
      onShowSizeChange: (_page: number, size: number) => p.onPageSizeChange(size),
    });
  }
  function UiProvider({
    children,
    accent,
    theme,
  }: {
    children: ReactNode;
    accent: string;
    theme: string;
  }) {
    useEffect(() => {
      document.documentElement.dataset.uiLibrary = kind;
      let observer: MutationObserver | undefined;
      const ensureDialogRoles = () => {
        document.querySelectorAll('.arco-modal, .t-dialog, .t-dialog__modal').forEach((element) => {
          if (!element.getAttribute('role')) element.setAttribute('role', 'dialog');
          if (!element.getAttribute('aria-modal')) element.setAttribute('aria-modal', 'true');
        });
      };
      if (kind === 'arco' || kind === 'tdesign') {
        ensureDialogRoles();
        observer = new MutationObserver(ensureDialogRoles);
        observer.observe(document.body, { childList: true, subtree: true });
      }
      if (kind === 'arco') {
        if (theme === 'dark') document.body.setAttribute('arco-theme', 'dark');
        else document.body.removeAttribute('arco-theme');
      }
      return () => {
        observer?.disconnect();
        if (document.documentElement.dataset.uiLibrary === kind) delete document.documentElement.dataset.uiLibrary;
        if (kind === 'arco') document.body.removeAttribute('arco-theme');
      };
    }, [theme]);
    return native.Provider
      ? h(
          native.Provider,
          kind === 'ant-design'
            ? {
                locale: native.locale,
                theme: {
                  algorithm: theme === 'dark' ? native.darkAlgorithm : undefined,
                  token: { colorPrimary: accent, borderRadius: 5 },
                },
              }
            : {},
          children,
        )
      : children;
  }

  function UiCheckbox(p: {
    checked?: boolean;
    value?: string;
    values?: string[];
    disabled?: boolean;
    children?: ReactNode;
    onChange: (checked: boolean, values?: string[]) => void;
    'aria-label'?: string;
  }) {
    const isGroup = Array.isArray(p.values);
    const checked = isGroup ? !!p.value && p.values!.includes(p.value) : !!p.checked;
    const update = (next: boolean) => {
      if (isGroup && p.value) {
        const current = p.values ?? [];
        p.onChange(next, next ? [...new Set([...current, p.value])] : current.filter((item) => item !== p.value));
      } else p.onChange(next);
    };
    if (!native.Checkbox) {
      return h('label', { className: 'check-label' }, [
        h('input', {
          type: 'checkbox',
          checked,
          disabled: p.disabled,
          'aria-label': p['aria-label'],
          onChange: (event: { target: { checked: boolean } }) => update(event.target.checked),
        }),
        p.children,
      ]);
    }
    return h(
      native.Checkbox,
      {
        checked,
        disabled: p.disabled,
        value: p.value,
        'aria-label': p['aria-label'],
        onChange: (event: boolean | { target?: { checked?: boolean } }) =>
          update(typeof event === 'boolean' ? event : !!event?.target?.checked),
      },
      p.children,
    );
  }

  function UiSwitch(p: { checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; 'aria-label'?: string }) {
    if (!native.Switch) {
      return h('input', {
        type: 'checkbox',
        role: 'switch',
        checked: p.checked,
        disabled: p.disabled,
        'aria-label': p['aria-label'],
        onChange: (event: { target: { checked: boolean } }) => p.onChange(event.target.checked),
      });
    }
    return h(native.Switch, {
      checked: p.checked,
      disabled: p.disabled,
      'aria-label': p['aria-label'],
      onChange: (checked: boolean) => p.onChange(checked),
    });
  }

  function UiRadioGroup(p: {
    value: string;
    options: Option[];
    disabled?: boolean;
    onChange: (value: string) => void;
    'aria-label'?: string;
  }) {
    if (!native.RadioGroup) {
      return h(
        'div',
        { className: 'os-radio-group', role: 'radiogroup', 'aria-label': p['aria-label'] },
        p.options.map((option) =>
          h('label', { className: 'check-label', key: option.value }, [
            h('input', {
              type: 'radio',
              name: p['aria-label'] ?? 'os-radio',
              value: option.value,
              checked: p.value === option.value,
              disabled: p.disabled,
              onChange: () => p.onChange(option.value),
            }),
            option.label,
          ]),
        ),
      );
    }
    return h(native.RadioGroup, {
      value: p.value,
      options: p.options,
      disabled: p.disabled,
      'aria-label': p['aria-label'],
      onChange: (event: string | { target?: { value?: string } }) =>
        p.onChange(typeof event === 'string' ? event : String(event?.target?.value ?? '')),
    });
  }

  function UiTextarea(p: {
    value: string;
    onChange: (value: string) => void;
    rows?: number;
    placeholder?: string;
    disabled?: boolean;
    maxLength?: number;
    'aria-label'?: string;
  }) {
    if (!native.Textarea) {
      return h('textarea', {
        className: 'os-textarea',
        value: p.value,
        rows: p.rows ?? 4,
        placeholder: p.placeholder,
        disabled: p.disabled,
        maxLength: p.maxLength,
        'aria-label': p['aria-label'],
        onChange: (event: { target: { value: string } }) => p.onChange(event.target.value),
      });
    }
    return h(native.Textarea, {
      value: p.value,
      rows: p.rows ?? 4,
      placeholder: p.placeholder,
      disabled: p.disabled,
      maxLength: p.maxLength,
      'aria-label': p['aria-label'],
      onChange: (value: string | { target: { value: string } }) =>
        p.onChange(typeof value === 'string' ? value : value.target.value),
    });
  }

  function UiTag(p: { children?: ReactNode; className?: string }) {
    return native.Tag ? h(native.Tag, { className: p.className }, p.children) : h('span', { className: `tag ${p.className ?? ''}` }, p.children);
  }

  function UiAlert(p: { type?: 'error' | 'success' | 'info' | 'warning'; children?: ReactNode; className?: string }) {
    const type = p.type ?? 'info';
    if (!native.Alert) {
      return h('div', { className: `notice ${type === 'error' ? 'error' : ''} ${p.className ?? ''}`, role: type === 'error' ? 'alert' : 'status' }, p.children);
    }
    if (kind === 'ant-design') {
      return h(native.Alert, { type: type === 'error' ? 'error' : type, showIcon: true, className: p.className, title: p.children });
    }
    if (kind === 'arco') {
      return h(native.Alert, { type: type === 'error' ? 'error' : type, showIcon: true, className: p.className, content: p.children });
    }
    // TDesign: theme + message; no showIcon (invalid DOM prop).
    return h(native.Alert, { theme: type === 'error' ? 'error' : type, className: p.className, message: p.children });
  }

  function UiSpin(p: { spinning?: boolean; children?: ReactNode }) {
    if (!native.Spin) {
      return h(
        'div',
        { className: p.spinning ? 'os-spinning' : undefined, 'aria-busy': p.spinning || undefined },
        p.children,
      );
    }
    // antd Spin accepts `spinning`; arco/tdesign use `loading`. Never pass both.
    if (kind === 'ant-design') return h(native.Spin, { spinning: !!p.spinning }, p.children);
    if (kind === 'arco' || kind === 'tdesign') return h(native.Spin, { loading: !!p.spinning }, p.children);
    return h(native.Spin, { spinning: !!p.spinning }, p.children);
  }

  function UiEmpty(p: { description?: string; children?: ReactNode }) {
    if (native.Empty) {
      return h(native.Empty, { description: p.description ?? '暂无数据' }, p.children);
    }
    return h('div', { className: 'empty' }, p.description ?? '暂无数据', p.children);
  }

  function UiSegmented(p: {
    value: string;
    options: Option[];
    disabled?: boolean;
    onChange: (value: string) => void;
    'aria-label'?: string;
  }) {
    if (native.Segmented) {
      return h(native.Segmented, {
        value: p.value,
        options: p.options,
        disabled: p.disabled,
        'aria-label': p['aria-label'],
        onChange: (value: string | number) => p.onChange(String(value)),
      });
    }
    return h(
      'div',
      { className: 'segmented', role: 'group', 'aria-label': p['aria-label'] },
      p.options.map((option) =>
        h(
          'button',
          {
            key: option.value,
            type: 'button',
            className: `segment${p.value === option.value ? ' selected' : ''}`,
            disabled: p.disabled,
            'aria-pressed': p.value === option.value,
            onClick: () => p.onChange(option.value),
          },
          option.label,
        ),
      ),
    );
  }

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
