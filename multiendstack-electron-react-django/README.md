# multiendstack-electron-react-django

独立可运行 MultiEndStack 组合：**electron** + **react** + **django**（默认 UI：`ant-design`）。

## 克隆

本组合托管在聚合仓 [`SuAries/MultiEndStack`](https://github.com/SuAries/MultiEndStack) 的 `multiendstack-electron-react-django/` 目录。  
**请只克隆本组合，不要 `git clone` 整仓。**

### 方式一：git sparse-checkout（推荐，保留 Git）

```sh
git clone --filter=blob:none --sparse https://github.com/SuAries/MultiEndStack.git
cd MultiEndStack
git sparse-checkout set multiendstack-electron-react-django
cd multiendstack-electron-react-django
```

### 方式二：degit（只取源码，无 Git 历史）

```sh
npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-django multiendstack-electron-react-django
cd multiendstack-electron-react-django
```

浏览源码：[SuAries/MultiEndStack/multiendstack-electron-react-django](https://github.com/SuAries/MultiEndStack/tree/main/multiendstack-electron-react-django)

## 启动

环境：Node.js **22.13+**。推荐 pnpm。在**本组合目录**内执行：

```sh
cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development
pnpm install
pnpm dev
```

浏览器打开：http://127.0.0.1:5173  
默认账号：`admin` / `123456`。

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 开发（前后端） |
| `pnpm check` | 检查 |
| `pnpm build` | 生产构建 |
| `pnpm build:staging` | 预生产构建 |

## 项目结构

```text
.
├── README.md             # 本文件
├── AGENTS.md             # IDE Agent 指引（按本组合生成）
├── package.json          # 根脚本：dev / check / build
├── multiendstack.preset.json  # 组合事实（target/frontend/backend/ui）
├── .cursor/rules/        # Cursor 规则
├── frontend/             # 前端
├── backend/              # django 后端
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
详见 `docs/environment.md`。

## 文档

- `AGENTS.md` — 本组合架构与编码规范
- `docs/` — 快速开始、API、RBAC、部署等
- `docs/backend-native.md` — 非 Java 后端补充说明

## 说明

由 MultiEndStack 维护者仓 `scripts/sync-apps.mjs` 生成并同步到聚合仓；业务真源在维护者仓 `shared/`，请勿期望本目录手工改动回流。
