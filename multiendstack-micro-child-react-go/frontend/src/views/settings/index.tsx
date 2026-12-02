import { useEffect, useRef, useState } from 'react';
import { type PageSettings } from '@/api';
import { reportError } from '@/utils/feedback';
import {
  ACCENT_COLORS,
  applyAppearanceExtras,
  readAppearanceExtras,
  writeAppearanceExtras,
  type AppearanceExtras,
} from '@/utils/appearance';
import { admin, applySettings } from '@/store/session';
import { useAdmin } from '@/store/app';
import { UiSelect, libraryName } from '@/ui';

export function SettingsPage({
  embedded = false,
  onRequestClose,
}: {
  embedded?: boolean;
  onRequestClose?: () => void;
}) {
  const state = useAdmin();
  const [form, setForm] = useState<PageSettings>({ ...state.settings });
  const [extras, setExtras] = useState<AppearanceExtras>(() => readAppearanceExtras());
  const [syncing, setSyncing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    setForm({ ...state.settings });
  }, [state.settings]);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function persistServer(next: PageSettings) {
    setSyncing(true);
    try {
      await admin.saveSettings(next);
    } catch (cause) {
      reportError(cause);
      setForm({ ...state.settings });
      applySettings(state.settings);
    } finally {
      setSyncing(false);
    }
  }

  function patchServer(partial: Partial<PageSettings>) {
    const next = { ...form, ...partial };
    setForm(next);
    applySettings(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      persistServer(next);
    }, 280);
  }

  function patchExtras(partial: Partial<AppearanceExtras>) {
    const next = { ...extras, ...partial };
    setExtras(next);
    writeAppearanceExtras(next);
    applyAppearanceExtras(next);
    if (embedded && partial.contentWidth !== undefined) {
      // Let the select commit first, then close so the new width is visible.
      queueMicrotask(() => onRequestClose?.());
    }
  }

  return (
    <section className={`appearance-settings${embedded ? ' embedded' : ''}`}>
      {!embedded && (
        <header className="page-heading">
          <h1>页面设置</h1>
          <p>切换后立即生效，并自动同步到当前账号。</p>
        </header>
      )}
      
      {syncing && (
        <p className="field-hint appearance-sync" role="status">
          正在同步…
        </p>
      )}

      <div className={`settings-panel appearance-panel${embedded ? ' embedded' : ''}`}>
        <section className="settings-section">
          <h2>主题</h2>
          <div className="settings-row">
            <div>
              主题模式<small>浅色 / 深色即时切换</small>
            </div>
            <div className="segmented" role="group" aria-label="主题模式">
              <button
                type="button"
                className={`segment${form.theme === 'light' ? ' selected' : ''}`}
                aria-pressed={form.theme === 'light'}
                onClick={() => patchServer({ theme: 'light' })}
              >
                浅色
              </button>
              <button
                type="button"
                className={`segment${form.theme === 'dark' ? ' selected' : ''}`}
                aria-pressed={form.theme === 'dark'}
                onClick={() => patchServer({ theme: 'dark' })}
              >
                深色
              </button>
            </div>
          </div>
          <div className="settings-row">
            <div>
              主题颜色<small>主按钮、导航高亮</small>
            </div>
            <div className="swatches">
              {ACCENT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`swatch${form.accent === color ? ' selected' : ''}`}
                  style={{ background: color }}
                  aria-label={'主题色 ' + color}
                  aria-pressed={form.accent === color}
                  onClick={() => patchServer({ accent: color })}
                />
              ))}
            </div>
          </div>
          <div className="settings-row">
            <div>
              自定义颜色<small>支持任意十六进制色值</small>
            </div>
            <label className="color-picker">
              <input
                type="color"
                value={form.accent}
                aria-label="自定义主题色"
                onChange={(event) => patchServer({ accent: event.target.value })}
              />
              <span>{form.accent}</span>
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h2>布局</h2>
          <div className="settings-row">
            <div>
              导航布局<small>侧边栏或顶部导航</small>
            </div>
            <div className="segmented" role="group" aria-label="导航布局">
              <button
                type="button"
                className={`segment${form.layout === 'vertical' ? ' selected' : ''}`}
                aria-pressed={form.layout === 'vertical'}
                onClick={() => patchServer({ layout: 'vertical' })}
              >
                侧边
              </button>
              <button
                type="button"
                className={`segment${form.layout === 'horizontal' ? ' selected' : ''}`}
                aria-pressed={form.layout === 'horizontal'}
                onClick={() => patchServer({ layout: 'horizontal' })}
              >
                顶部
              </button>
            </div>
          </div>
          <div className="settings-row">
            <div>
              内容宽度<small>工作区最大宽度</small>
            </div>
            <div className="control">
              <UiSelect
                value={extras.contentWidth}
                aria-label="内容宽度"
                options={[
                  { label: '标准', value: 'regular' },
                  { label: '加宽', value: 'wide' },
                  { label: '铺满', value: 'fluid' },
                ]}
                onChange={(value) =>
                  patchExtras({ contentWidth: value as AppearanceExtras['contentWidth'] })
                }
              />
            </div>
          </div>
          <div className="settings-row">
            <span>显示访问页签</span>
            <label className="check-label">
              <input
                type="checkbox"
                checked={form.tags}
                aria-label="显示访问页签"
                onChange={(event) => patchServer({ tags: event.target.checked })}
              />
              启用
            </label>
          </div>
          <div className="settings-row">
            <span>紧凑页面密度</span>
            <label className="check-label">
              <input
                type="checkbox"
                checked={form.dense}
                aria-label="紧凑页面密度"
                onChange={(event) => patchServer({ dense: event.target.checked })}
              />
              启用
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h2>可读性</h2>
          <div className="settings-row">
            <div>
              字号<small>全局正文字号缩放</small>
            </div>
            <div className="segmented" role="group" aria-label="字号">
              {(
                [
                  { label: '小', value: 'sm' },
                  { label: '中', value: 'md' },
                  { label: '大', value: 'lg' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`segment${extras.fontScale === item.value ? ' selected' : ''}`}
                  aria-pressed={extras.fontScale === item.value}
                  onClick={() => patchExtras({ fontScale: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="settings-row">
            <div>
              圆角风格<small>卡片与控件圆角</small>
            </div>
            <div className="segmented" role="group" aria-label="圆角风格">
              {(
                [
                  { label: '直角', value: 'sharp' },
                  { label: '适中', value: 'soft' },
                  { label: '圆润', value: 'round' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`segment${extras.radius === item.value ? ' selected' : ''}`}
                  aria-pressed={extras.radius === item.value}
                  onClick={() => patchExtras({ radius: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="settings-row">
            <span>色弱模式</span>
            <label className="check-label">
              <input
                type="checkbox"
                checked={extras.colorWeak}
                aria-label="色弱模式"
                onChange={(event) => patchExtras({ colorWeak: event.target.checked })}
              />
              启用
            </label>
          </div>
          <div className="settings-row">
            <span>灰色模式</span>
            <label className="check-label">
              <input
                type="checkbox"
                checked={extras.grayMode}
                aria-label="灰色模式"
                onChange={(event) => patchExtras({ grayMode: event.target.checked })}
              />
              启用
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h2>当前环境</h2>
          <div className="settings-row">
            <div>界面组件库</div>
            <span className="tag">{libraryName}</span>
          </div>
        </section>
      </div>
    </section>
  );
}
