import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MultiEndStackProvider } from '@/lib/react';
import { runtime } from '@/api';
import { App } from '@/App';
import { AppRouter } from '@/app-router';
import { installUi } from '@/plugins/ui';
import { setupDirectives } from '@/directives';
import { installMicroChild } from '@/platform/micro-bootstrap';
import { applyAppearanceExtras, readAppearanceExtras } from '@/utils/appearance';
import '@/style/index.css';
import '@/style/admin-directory.css';

applyAppearanceExtras(readAppearanceExtras());
installUi();
setupDirectives();

const root = createRoot(document.getElementById('app')!);
root.render(
  <StrictMode>
    <MultiEndStackProvider runtime={runtime}>
      <AppRouter>
        <App />
      </AppRouter>
    </MultiEndStackProvider>
  </StrictMode>,
);
installMicroChild(() => root.unmount());
