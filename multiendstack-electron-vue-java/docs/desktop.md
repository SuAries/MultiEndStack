# Electron desktop

This project was created for electron. The bundled frontend is the same MultiEndStack admin application with hash routing.

1. Install the project dependencies using the selected package manager.
2. Start the generated backend using its documented development command (or run the root `dev` command in a separate terminal).
3. Run `npm run desktop:dev` for a native window with Vite hot reload, or `npm run desktop:build` then `npm run desktop:start` for bundled frontend assets. The equivalent pnpm/yarn script commands also work.

`desktop:dev` starts its own Vite on `MULTIENDSTACK_DESKTOP_PORT` (fallback `MULTIENDSTACK_FRONTEND_PORT`, default **1420**) and sets `MULTIENDSTACK_DESKTOP_DEV_URL` accordingly. Keep that distinct from the ordinary web `pnpm dev` frontend port (5173) when both run locally. Set `MULTIENDSTACK_BACKEND_URL=https://api.example.com` in the desktop process environment to use a remote backend. The default is `http://127.0.0.1:8088` (or whatever `SERVER_PORT` / `MULTIENDSTACK_BACKEND_PORT` the backend is using). Only HTTPS origins or loopback HTTP origins are accepted; URL paths, embedded credentials, redirects, and TLS bypasses are rejected. The backend runs independently; it is not secretly installed or spawned as a bundled service. A customer deployment must provide this service or arrange its OS lifecycle separately.

Desktop HTTP has a single transport module `frontend/src/desktop/transport.ts`: `desktopFetch` for the runtime client and `desktopAxiosAdapter` (thin wrapper over the same fetch) for axios. Overlays wire both into `http-options.ts` / `client-options.ts` — do not reintroduce string replacement into `api/index.ts`.

The native process owns an isolated cookie jar and proxies only canonical `/api/` requests, a small header allowlist, JSON/text bodies up to 2 MiB, and a 15 second deadline. Cookies are not exposed to the frontend. Existing CSRF tokens and backend RBAC remain active. This transport intentionally does not implement arbitrary downloads, multipart uploads, filesystem access, shell execution or arbitrary IPC.

## 桌面自检（可选）

在 `frontend/.env.local` 设置 `VITE_FEATURE_DESKTOP_DIAG=true`，后端 `MULTIENDSTACK_FEATURE_DESKTOP_DIAG=true`，重启后出现 `/desktop-diag` 菜单；通过只读 IPC 展示版本、数据目录与后端代理地址。

Electron uses a sandboxed renderer with context isolation, web security, denied popups/permissions and a local secure custom protocol. Production assets are served from frontend/dist inside the packaged app, never from a remote admin website. Build output is under desktop/release/. The example uses Electron Builder directory targets; add platform installers and your own signing configuration for distribution.

Builds are local development artifacts. Apple Developer ID signing, notarization, Windows signing and public release are not configured.
