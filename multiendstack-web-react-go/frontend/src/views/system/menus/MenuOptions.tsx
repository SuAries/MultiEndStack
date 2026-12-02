import type { MenuInput, MenuMeta, MenuType, Permission } from '@/api';
import { UiInput, UiSelect, UiCheckbox } from '@/ui';

const fields = [
  { key: 'routeName', label: '路由名称' },
  { key: 'redirect', label: '重定向路径' },
  { key: 'activePath', label: '激活菜单路径' },
  { key: 'extraIcon', label: '附加图标' },
] as const;
const switches = [
  { key: 'keepAlive', label: '缓存页面' },
  { key: 'hiddenTag', label: '隐藏页签' },
  { key: 'fixedTag', label: '固定页签' },
  { key: 'showParent', label: '显示父级菜单' },
  { key: 'frameLoading', label: '内嵌页加载提示' },
] as const;

export function MenuOptions({
  value,
  permissions,
  disabled,
  onChange,
}: {
  value: MenuInput;
  permissions: Permission[];
  disabled: boolean;
  onChange: (value: MenuInput) => void;
}) {
  const type = value.type ?? 'page';
  const meta = value.meta ?? {};
  const set = (key: keyof MenuMeta, next: string | boolean) => onChange({ ...value, meta: { ...meta, [key]: next } });
  return (
    <section className="menu-options">
      <h3>菜单类型与路由行为</h3>
      <div className="form-grid">
        <label className="field wide">
          <span>菜单类型</span>
          <UiSelect
            value={type}
            disabled={disabled}
            aria-label="菜单类型"
            options={[
              { label: '目录', value: 'directory' },
              { label: '页面', value: 'page' },
              { label: '内嵌页面', value: 'iframe' },
              { label: '外部链接', value: 'external' },
              { label: '按钮权限', value: 'button' },
            ]}
            onChange={(next) => onChange({ ...value, type: next as MenuType })}
          />
        </label>
        {['iframe', 'external'].includes(type) && (
          <label className="field wide">
            <span>目标地址</span>
            <UiInput
              value={meta.externalUrl ?? ''}
              disabled={disabled}
              aria-label="目标地址"
              placeholder="https://example.com"
              onChange={(url) => set('externalUrl', url)}
            />
          </label>
        )}
        {type === 'button' && (
          <label className="field wide">
            <span>按钮权限标识</span>
            <UiSelect
              value={meta.authCode ?? ''}
              disabled={disabled}
              aria-label="按钮权限标识"
              options={[
                { label: '请选择权限', value: '' },
                ...permissions.map((item) => ({ label: item.name + ' · ' + item.code, value: item.code })),
              ]}
              onChange={(code) => set('authCode', code)}
            />
          </label>
        )}
        {fields.map((field) => (
          <label key={field.key} className="field">
            <span>{field.label}</span>
            <UiInput
              value={meta[field.key] ?? ''}
              disabled={disabled}
              aria-label={field.label}
              onChange={(next) => set(field.key, next)}
            />
          </label>
        ))}
        {(['enterTransition', 'leaveTransition'] as const).map((key, index) => (
          <label key={key} className="field">
            <span>{index ? '离开动画' : '进入动画'}</span>
            <UiSelect
              value={meta[key] ?? ''}
              disabled={disabled}
              aria-label={index ? '离开动画' : '进入动画'}
              options={[
                { label: '无动画', value: '' },
                { label: index ? '淡出' : '淡入', value: 'fade' },
                { label: index ? '滑出' : '滑入', value: 'slide' },
              ]}
              onChange={(next) => set(key, next)}
            />
          </label>
        ))}
      </div>
      <div className="checkboxes">
        {switches.map((field) => (
          <UiCheckbox
            key={field.key}
            checked={field.key === 'showParent' ? meta[field.key] !== false : !!meta[field.key]}
            disabled={disabled}
            onChange={(checked) => set(field.key, checked)}
          >
            {field.label}
          </UiCheckbox>
        ))}
      </div>
      <p className="field-hint">目录和按钮不会成为可执行组件。页面组件和按钮权限使用本地白名单，外链只接受安全地址。</p>
    </section>
  );
}