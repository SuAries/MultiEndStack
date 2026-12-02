# multiendstack-electron-react-python

独立可运行 MultiEndStack 组合：**electron** + **react** + **python**（默认 UI：`ant-design`）。

## 项目结构

```text
.
├── README.md             # 本文件
├── AGENTS.md             # IDE Agent 指引（按本组合生成）
├── package.json          # 根脚本：dev / check / build
├── multiendstack.preset.json  # 组合事实（target/frontend/backend/ui）
├── .cursor/rules/        # Cursor 规则
├── frontend/             # 前端
├── backend/              # python 后端
├── desktop/            # Tauri / Electron 壳与 IPC
├── ui-packs/           # PC 离线 UI 包（set-ui）
├── scripts/with-env.mjs  # 按环境加载根/后端 ENV
├── scripts/set-ui.mjs
├── config/ docs/ deploy/
├── .env.example
├── .env.development.example
├── .env.test.example
├── .env.staging.example
└── .env.production.example
```

## 使用

本组合是聚合仓 [`SuAries/MultiEndStack`](https://github.com/SuAries/MultiEndStack.git) 下的独立工程目录 `multiendstack-electron-react-python`。

```sh
git clone https://github.com/SuAries/MultiEndStack.git
cd MultiEndStack/multiendstack-electron-react-python
cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development
pnpm install
pnpm dev
```

## 更换 UI（PC）

```sh
node scripts/set-ui.mjs --ui naive
pnpm install
```

Vue 可选：element-plus / ant-design / naive / arco / tdesign；React 可选：ant-design / arco / tdesign。仓内已含 `ui-packs/`。
## 桌面壳

```sh
pnpm desktop:dev
pnpm desktop:build
pnpm desktop:start
```

后端地址见 `config/desktop.env.example`（`MULTIENDSTACK_BACKEND_URL`）。
## ENV

按环境复制模板：`development` / `test` / `staging` / `production`（根目录、`frontend/`、`config/backend.env*.example`、`config/deploy.env*.example`）。  
开发：`pnpm dev`；预生产构建：`pnpm build:staging`。详见 `docs/environment.md`。

## 文档

- `AGENTS.md` — 本组合架构与编码规范
- `docs/` — 快速开始、API、RBAC、部署等
- `docs/backend-native.md` — 非 Java 后端补充说明

## 说明

本仓由 MultiEndStack 主仓 `scripts/sync-apps.mjs` 生成，业务真源在主仓 `shared/`。请勿期望本仓手工改动回流主仓。
