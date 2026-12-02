import { createApp } from 'vue';
import { createMultiEndStackVue } from '@/lib/vue';
import { runtime } from '@/api';
import App from '@/App.vue';
import { router } from '@/router';
import { installUi } from '@/plugins/ui';
import { setupDirectives } from '@/directives';
import { installMicroChild } from '@/platform/micro-bootstrap';
import { applyAppearanceExtras, readAppearanceExtras } from '@/utils/appearance';
import '@/style/index.css';
import '@/style/admin-directory.css';

applyAppearanceExtras(readAppearanceExtras());
const app = createApp(App);
installUi(app);
setupDirectives(app);
app.use(createMultiEndStackVue({ runtime, integrations: [router] })).mount('#app');
installMicroChild(() => app.unmount());
