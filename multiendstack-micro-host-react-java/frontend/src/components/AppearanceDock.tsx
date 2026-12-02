import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  emitOpenAppearance,
  onCloseShellOverlays,
  onOpenAppearance,
} from '@/utils/shell-overlays';
import { AppIcon } from './AppIcon';

const SettingsPage = lazy(() =>
  import('@/views/settings/index').then((module) => ({ default: module.SettingsPage })),
);

export function AppearanceDock() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) setMounted(true);
    document.documentElement.dataset.appearanceOpen = String(open);
  }, [open]);

  useEffect(() => {
    const stopClose = onCloseShellOverlays((except) => {
      if (except !== 'appearance') setOpen(false);
    });
    const stopOpen = onOpenAppearance(() => setOpen(true));
    return () => {
      stopClose();
      stopOpen();
    };
  }, []);

  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        setOpen(false);
      }
    }
    function isSelectPopup(target: HTMLElement | null): boolean {
      return !!target?.closest?.(
        [
          '.el-select-dropdown',
          '.el-popper',
          '.ant-select-dropdown',
          '.arco-select-popup',
          '.n-base-select-menu',
          '.t-popup',
          '.t-select__dropdown',
          '[role="listbox"]',
        ].join(','),
      );
    }
    function onPointerDown(event: PointerEvent) {
      if (!open || !panelRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target && panelRef.current.contains(target)) return;
      if (target?.closest?.('.appearance-fab')) return;
      if (isSelectPopup(target)) return;
      setOpen(false);
    }
    window.addEventListener('keydown', onKeydown);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeydown);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open]);

  return (
    <div className="appearance-dock" data-appearance-dock>
      <button
        type="button"
        className="appearance-fab"
        aria-expanded={open}
        aria-controls="appearance-panel"
        aria-label="打开页面设置"
        onClick={() => {
          setOpen((value) => {
            if (value) return false;
            emitOpenAppearance();
            return true;
          });
        }}
      >
        <AppIcon name="settings" />
      </button>
      {mounted && (
        <aside
          id="appearance-panel"
          ref={panelRef}
          className="appearance-panel-shell"
          role="dialog"
          aria-modal="false"
          aria-label="页面设置"
          hidden={!open}
        >
          <header className="appearance-panel-header">
            <div>
              <strong>页面设置</strong>
              <p>切换即生效，账号设置会自动同步</p>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭页面设置"
              onClick={() => setOpen(false)}
            >
              <AppIcon name="close" />
            </button>
          </header>
          <div className="appearance-panel-body">
            <Suspense fallback={<p role="status">正在加载页面设置…</p>}>
              <SettingsPage embedded onRequestClose={() => setOpen(false)} />
            </Suspense>
          </div>
        </aside>
      )}
    </div>
  );
}
