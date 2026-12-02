# Micro frontend child

This application was created as a child. It builds and deploys independently and retains all existing admin pages, login, CSRF and backend permissions.

The default frontend port is 5174. Start a separately generated host on port 5173. Set MULTIENDSTACK_MICRO_HOST_ORIGIN to the exact host origin during development when changing that port. The ordinary frontend entry is also the child entry: it mounts standalone or inside the host and registers actual framework unmount and communication cleanup. No additional micro framework runtime is installed in the child.

Run the usual root dev/build commands (aliases micro:dev and micro:build are also available). For two local workspaces, use a shared externally started backend or set distinct backend ports/proxies; do not let both projects attempt to own port 8088.

Production: deploy each frontend dist with its own /api reverse proxy, and SPA index fallback for child routes. Configure the child static server to allow the exact trusted host origin for HTML/modules/styles (CORS), and CSP frame-ancestors for that host. Use HTTPS for both deployments. Keep host and child under the same site or use an explicitly designed SSO/session flow: cross-site cookie restrictions are not disabled. The host sends theme, display name and permission hints, never passwords, cookies or bearer tokens. The child authenticates its own requests and never adopts host-provided permissions as authority.

Official references: https://github.com/jd-opensource/micro-app/blob/master/docs/zh-cn/framework/vite.md and https://github.com/jd-opensource/micro-app/blob/master/docs/zh-cn/life-cycles.md .
