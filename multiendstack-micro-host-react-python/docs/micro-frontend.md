# Micro frontend host

This application was created as a host. It builds and deploys independently and retains all existing admin pages, login, CSRF and backend permissions.

Open /micro-host.html after logging into the management app. Copy frontend/.env.micro.example to frontend/.env.local and set VITE_MICRO_CHILD_URL plus the exact VITE_MICRO_ALLOWED_ORIGIN for the trusted child deployment. The default child is http://127.0.0.1:5174/. The host uses @micro-zoe/micro-app in iframe sandbox mode, the official Vite integration. The workbench exposes mount, destroy/unmount, navigation to /profile, lifecycle status and scoped context communication. It cleans up the child and listeners when the page closes. Both index.html and micro-host.html are built by Vite.

## 子应用只读注册表（可选）

编辑 `frontend/public/micro-apps.json`。启用 `VITE_FEATURE_MICRO_REGISTRY=true` 与后端 `MULTIENDSTACK_FEATURE_MICRO_REGISTRY=true` 后，管理端出现「微应用注册表」菜单（`/micro-registry`）。详见 targets 文档 `README.md`（生成后见仓库说明）。

Run the usual root dev/build commands (aliases micro:dev and micro:build are also available). For two local workspaces, use a shared externally started backend or set distinct backend ports/proxies; do not let both projects attempt to own port 8088.

Production: deploy each frontend dist with its own /api reverse proxy, and SPA index fallback for child routes. Configure the child static server to allow the exact trusted host origin for HTML/modules/styles (CORS), and CSP frame-ancestors for that host. Use HTTPS for both deployments. Keep host and child under the same site or use an explicitly designed SSO/session flow: cross-site cookie restrictions are not disabled. The host sends theme, display name and permission hints, never passwords, cookies or bearer tokens. The child authenticates its own requests and never adopts host-provided permissions as authority.

Official references: https://github.com/jd-opensource/micro-app/blob/master/docs/zh-cn/framework/vite.md and https://github.com/jd-opensource/micro-app/blob/master/docs/zh-cn/life-cycles.md .
