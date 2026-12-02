# MultiEndStack

一体式多端管理后台工程套件：每个组合目录都是 **前端 + 后端 + 配置 + 文档** 齐套、可独立安装运行的完整应用，而不是只给脚手架半成品。

本仓库把常用技术栈的可运行组合放在同一处，方便对比选型与直接开工。

## 一体式架构是什么

每个 `multiendstack-*` 子目录都是一份完整工程：

- **同仓一体**：`frontend/` 与 `backend/` 同目录交付，一套 `pnpm dev` 同时拉起前后端
- **契约统一**：登录、RBAC、菜单、审计、会话等管理端能力按同一套 HTTP 契约实现
- **多端同构**：Web / Tauri / Electron / 微前端 Host·Child 共用同一业务与 UI 能力底座
- **后端可换**：同一前端能力可对接 Java / Node / Go / Python / Django，按目录选用即可
- **开箱可跑**：含 ENV 模板、部署示例、`docs/`、IDE 指引（`AGENTS.md`）

选型逻辑：先定端形态与前后端技术，再进入对应子目录开发，无需再拼仓库。

## 怎么选组合

目录命名：

```text
multiendstack-{target}-{frontend}-{backend}
```

| 维度 | 可选值 | 含义 |
| --- | --- | --- |
| target | `web` / `tauri` / `electron` / `micro-host` / `micro-child` | 运行形态 |
| frontend | `vue` / `react` | 前端框架 |
| backend | `java` / `node` / `go` / `python` / `django` | 后端运行时 |

示例：

| 需求 | 进入目录 |
| --- | --- |
| 浏览器管理后台，Vue + Java | `multiendstack-web-vue-java` |
| 同上，React + Node | `multiendstack-web-react-node` |
| 桌面端 Electron + Vue + Go | `multiendstack-electron-vue-go` |
| 微前端主应用 | `multiendstack-micro-host-vue-java` |
| 微前端子应用 | `multiendstack-micro-child-vue-java` |

默认 UI：Vue → Element Plus；React → Ant Design。可在组合目录内用 `set-ui` 更换。

完整矩阵约 **50** 个：`5 × 2 × 5`。

## 快速开始

环境：Node.js **22.13+**；Java 组合另需 **JDK 17+**。推荐 pnpm。

```sh
git clone https://github.com/SuAries/MultiEndStack.git
cd MultiEndStack/multiendstack-web-vue-java   # 换成你的组合

cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development

pnpm install
pnpm dev
```

浏览器打开：http://127.0.0.1:5173  
默认账号：`admin` / `123456`（可用环境变量 `MULTIENDSTACK_ADMIN_USERNAME` / `MULTIENDSTACK_ADMIN_PASSWORD` 在首次初始化前覆盖）

常用脚本（在组合目录内）：

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 开发（前后端） |
| `pnpm check` | 检查 |
| `pnpm build` | 生产构建 |
| `pnpm build:staging` | 预生产构建 |

### 更换 UI（PC）

```sh
node scripts/set-ui.mjs --ui naive   # 示例
pnpm install
```

- Vue：`element-plus` / `ant-design` / `naive` / `arco` / `tdesign`
- React：`ant-design` / `arco` / `tdesign`

### 桌面端说明

- `tauri` / `electron`：先在该组合目录 `pnpm dev` 起后端与前端，再按该目录 `README` / `package.json` 启动桌面窗口（端口约定见目录内文档，桌面默认常为 **1420**）
- `micro-host` / `micro-child`：Host 与 Child 需配对使用；Child 开发端口默认常为 **5174**

## 仓库结构

```text
MultiEndStack/
├── README.md                          # 本说明
├── multiendstack-web-vue-java/        # 完整可运行应用
├── multiendstack-web-react-java/
├── multiendstack-electron-vue-node/
├── multiendstack-micro-host-vue-java/
└── …                                  # 其余组合
```

单个组合内部（示意）：

```text
multiendstack-web-vue-java/
├── frontend/          # 前端
├── backend/           # 后端
├── config/            # 后端 / 部署 ENV 模板
├── docs/              # 快速开始、API、RBAC、部署等
├── deploy/            # 容器与部署示例
├── ui-packs/          # 可切换 UI 包
├── AGENTS.md          # 本组合架构与编码规范
└── package.json       # dev / check / build
```

## 文档与排障

进入具体组合目录后查看：

- `README.md` — 该组合专用说明
- `AGENTS.md` — 架构与编码约定（给 IDE / Agent）
- `docs/quick-start.md` — 运行与联调
- `docs/environment.md` — 环境变量
- `docs/api.md` / `docs/rbac.md` / `docs/deployment.md` — API、权限、部署

端口占用时开发脚本通常会自动顺延；后端默认常见为 `8088`，前端 `5173`（以终端输出为准）。

## 许可

Apache-2.0（见各组合目录内 `LICENSE` / `NOTICE`）。
