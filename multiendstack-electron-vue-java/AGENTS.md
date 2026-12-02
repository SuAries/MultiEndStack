# Agent instructions — multiendstack-electron-vue-java

本仓是 MultiEndStack **独立组合工程**：**electron + vue + java**（UI `element-plus`，`ts`，`pnpm`）。

> 本文件与 `.cursor/rules/` **按本组合架构生成**，不可套用其它 target/前端/后端组合的规范。

- 运行时：前端 Node 22.13+；后端 JDK 17+
- IDE：自动加载本文件；Cursor 另加载 `.cursor/rules/*.mdc`；人读长文 `docs/`

## 项目架构（本组合）

- 组合：`electron` + `vue` + `java` + UI `element-plus`
- 类型：`desktop` · 前端端口 **5173** · 包管理 `pnpm`
- 前端：vue（ts）
- 后端：Java / Spring Boot — backend/admin（Maven 多模块，`./mvnw`）
- 数据：H2/本地数据目录随 backend 运行时配置；resync 会尽量保留 runtime DB
- 主进程代理 `/api/`；渲染进程走桌面 fetch/adapter
- 构建产物在 `desktop/release/`（以本仓脚本为准）
- 详见 `docs/desktop.md`
- `backend/admin/` — Spring Boot 应用与 Security
- `backend/modules/` — 业务模块
- `backend/docs/sql/` — schema / changelog
- `desktop/` — Electron main/preload/runner
- `config/desktop.env.example`

## 硬约束

1. **零字段映射**：表单 / 请求 / 响应 / 组件 props 使用后端原字段名与层级。
2. **以本仓为准**：业务改动写在本仓；勿假设回流 MultiEndStack 主仓 `shared/`。
3. **先查再写**：读 `multiendstack.preset.json`（须为 vue/element-plus/electron/java）、`docs/*` 与邻接实现。
4. **命令**：pnpm dev · pnpm check · pnpm build · pnpm set-ui；后端 `cd backend && ./mvnw -q -pl admin -am spring-boot:run --batch-mode --no-transfer-progress`。
5. Hash 路由 + contextIsolation/sandbox；生产资源来自 `frontend/dist`
6. 后端经桌面代理；设置 `MULTIENDSTACK_BACKEND_URL`，勿在渲染进程持久化会话密钥

## 编码规范（本组合）

1. **零字段映射（MUST）**：`v-model`/表单 state/请求体/响应读取/组件 props 一律后端原字段名与层级；禁止 alias→remap
2. **类型（MUST）**：本仓语言 ts；公共 API 显式类型；拒绝 `any` 绕过，未知用 `unknown` 收窄
3. **质量（MUST）**：不关闭 strict/lint/类型检查；不提交密钥；改动限于任务范围
4. **命名**：文件/符号跟邻接模块；新增管理页同步组件白名单与后端 PAGE_KEYS/权限
5. Vue：组合式逻辑可抽 composable；页面保持薄，请求进 `api/`，横切进 `utils/http`
6. 样式跟 `src/style` 与当前 UI token；不大面积引入无关设计系统
7. Java：新接口放既有 admin/modules 分层；Security + CSRF 与邻接 Controller 一致
8. SSE/异步须保留 Security 异步上下文；JSON 字段即契约，改名同步前端与 `docs/api.md`
9. Maven：优先 `./mvnw`；勿随意改 wrapper/坐标 unless 任务要求
10. Electron：改 UI 业务在 frontend；改壳/IPC 在 `desktop/`
11. 只用 `desktop:*` 与 `MULTIENDSTACK_BACKEND_URL`；渲染进程不持久化会话密钥
12. 保持最小能力集；不新增随意 shell/文件系统暴露 unless 任务明确

## 前端落点（vue / electron）

- Vue 3 **Composition API** + `<script setup>` 风格跟邻接文件
- 目录：`frontend/src/views` 页面 · `router` · `store` · `layout` · `api/<module>` · `utils/http` · `ui`
- UI 只经 `src/ui` 适配（当前 **element-plus**）；可切换 element-plus / ant-design / naive / arco / tdesign；业务页可直连当前库，禁止手写第二套皮肤
- 跨目录导入用 `@/`；同目录可用相对路径
- 桌面端路由为 **Hash**；HTTP 经 desktop 桥，勿改回纯浏览器 CORS 方案

## 常用命令

```sh
pnpm install
pnpm dev
pnpm check
pnpm build
pnpm desktop:dev
pnpm desktop:build
pnpm desktop:start
node scripts/set-ui.mjs --ui <library>   # 可选: element-plus | ant-design | naive | arco | tdesign
pnpm install
```

## 桌面开发（Electron）

1. 后端就绪后执行 `pnpm desktop:dev`。
2. 打包：`pnpm desktop:build` 再 `pnpm desktop:start`。
3. 环境变量见 `config/desktop.env.example`。

完成标准：沙箱窗口内登录成功，网络面板无绕过代理的裸后端跨域方案。

## 完成定义（DoD）

1. 上列硬约束与编码规范中带 MUST 的条目均满足，且符合 **desktop + Java / Spring Boot** 专条
2. 无新增字段 remap 层；`multiendstack.preset.json` 未被误改成其它组合
3. `pnpm check` 通过（或说明等价验证）
4. 无密钥泄漏与任务外扩散改动

## 文档

- `docs/api.md` · `docs/frontend.md` · `docs/rbac.md` · `docs/environment.md`
- 组合事实：`multiendstack.preset.json` · `multiendstack.target.json`
