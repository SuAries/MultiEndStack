import { useEffect } from 'react';
import { MultiEndStackErrorBoundary } from '@/lib/react';
import { admin, hasSessionHint } from '@/store/session';
import { useAdmin } from '@/store/app';
import { UiProvider } from '@/ui';
import { AppRouter } from '@/router';
import { AppFeedbackHost } from '@/components/AppFeedbackHost';

let bootstrap: Promise<void> | undefined;

export function App() {
  const state = useAdmin();
  useEffect(() => {
    if (admin.getSnapshot().ready) return;
    if (typeof window !== 'undefined' && window.location.pathname === '/login' && !hasSessionHint()) {
      admin.markAnonymous();
      return;
    }
    bootstrap ??= admin.bootstrap().catch(() => {
      bootstrap = undefined;
    });
  }, []);
  return (
    <UiProvider accent={state.settings.accent} theme={state.settings.theme}>
      {!state.ready ? (
        <div className="boot">
          <div className="loading-state">
            <span className="spinner" />
            正在连接工作空间…
          </div>
        </div>
      ) : (
        <MultiEndStackErrorBoundary>
          <AppRouter />
        </MultiEndStackErrorBoundary>
      )}
      <AppFeedbackHost />
    </UiProvider>
  );
}
