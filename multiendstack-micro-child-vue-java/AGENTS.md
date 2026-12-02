# Agent instructions — multiendstack-micro-child-vue-java

本仓是 MultiEndStack **独立组合工程**：**micro-child + vue + java**（UI `element-plus`，`ts`，`pnpm`）。

> 本文件与 `.cursor/rules/` **按本组合架构生成**，不可套用其它 target/前端/后端组合的规范。

- 运行时：前端 Node 22.13+；后端 JDK 17+
- IDE：自动加载本文件；Cursor 另加载 `.cursor/rules/*.mdc`；人读长文 `docs/`

## 项目架构（本组合）

- 组合：`micro-child` + `vue` + `java` + UI `element-plus`
- 类型：`micro-child` · 前端端口 **5174** · 包管理 `pnpm`
- 前端：vue（ts）
- 后端：Java / Spring Boot — backend/admin（Maven 多模块，`./mvnw`）
- 数据：H2/本地数据目录随 backend 运行时配置；resync 会尽量保留 runtime DB
- Child 自持登录会话；Host 只传主题/展示名等提示，不传 cookie/token
- 与 Host 联调时双方不要抢占同一 backend 端口 8088
- 详见 `docs/micro-frontend.md`
- `backend/admin/` — Spring Boot 应用与 Security
- `backend/modules/` — 业务模块
- `backend/docs/sql/` — schema / changelog
- `frontend/src/micro/child.*` — 子应用连接与卸载
- `multiendstack.target.json` — microRole=child

## 硬约束

1. **零字段映射**：表单 / 请求 / 响应 / 组件 props 使用后端原字段名与层级。
2. **以本仓为准**：业务改动写在本仓；勿假设回流 MultiEndStack 主仓 `shared/`。
3. **先查再写**：读 `multiendstack.preset.json`（须为 vue/element-plus/micro-child/java）、`docs/*` 与邻接实现。
4. **命令**：pnpm dev · pnpm check · pnpm build · pnpm set-ui；后端 `cd backend && ./mvnw -q -pl admin -am spring-boot:run --batch-mode --no-transfer-progress`。
5. 默认前端端口 **5174**（`MULTIENDSTACK_FRONTEND_PORT` 可覆盖）
6. 作为子应用时须正确 `connectMicroChild` 卸载；独立打开也应可用
7. CORS/`MULTIENDSTACK_MICRO_HOST_ORIGIN` 对准 Host 源；勿把 Host 权限当成本地鉴权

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
10. Child：默认端口 5174；`connectMicroChild` 必须可卸载且无泄漏
11. 自持登录会话；不把 Host 权限提示当成本地鉴权依据

## 前端落点（vue / micro-child）

- Vue 3 **Composition API** + `<script setup>` 风格跟邻接文件
- 目录：`frontend/src/views` 页面 · `router` · `store` · `layout` · `api/<module>` · `utils/http` · `ui`
- UI 只经 `src/ui` 适配（当前 **element-plus**）；可切换 element-plus / ant-design / naive / arco / tdesign；业务页可直连当前库，禁止手写第二套皮肤
- 跨目录导入用 `@/`；同目录可用相对路径
- 微前端子应用：保留 `micro/child` 连接与卸载；默认端口 5174

## 常用命令

```sh
pnpm install
pnpm dev
pnpm check
pnpm build
pnpm micro:dev
pnpm micro:build
node scripts/set-ui.mjs --ui <library>   # 可选: element-plus | ant-design | naive | arco | tdesign
pnpm install
```

## 微前端子应用联调

1. 本仓默认端口 5174；另起 Host（5173）并配置 `VITE_MICRO_CHILD_URL`。
2. 设置 `MULTIENDSTACK_MICRO_HOST_ORIGIN` 为 Host 精确源。
3. 验证：独立打开可登录；嵌入 Host 可挂载/卸载。

完成标准：Host 销毁子应用无泄漏；子应用 API 仍走自身会话。

## 完成定义（DoD）

1. 上列硬约束与编码规范中带 MUST 的条目均满足，且符合 **micro-child + Java / Spring Boot** 专条
2. 无新增字段 remap 层；`multiendstack.preset.json` 未被误改成其它组合
3. `pnpm check` 通过（或说明等价验证）
4. 无密钥泄漏与任务外扩散改动

## 文档

- `docs/api.md` · `docs/frontend.md` · `docs/rbac.md` · `docs/environment.md`
- 组合事实：`multiendstack.preset.json` · `multiendstack.target.json`
