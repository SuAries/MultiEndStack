import type { App } from 'vue';

/** Permission / auth directive stubs (extend as needed). */
export function setupDirectives(app: App): void {
  app.directive('perms', {
    mounted() {},
  });
  app.directive('auth', {
    mounted() {},
  });
}
