# Agent instructions — multiendstack-micro-host-vue-java

本仓是 MultiEndStack **独立组合工程**：**micro-host + vue + java**（UI `element-plus`，`ts`，`pnpm`）。

> 本文件与 `.cursor/rules/` **按本组合架构生成**，不可套用其它 target/前端/后端组合的规范。

- 运行时：前端 Node 22.13+；后端 JDK 17+
- IDE：自动加载本文件；Cursor 另加载 `.cursor/rules/*.mdc`；人读长文 `docs/`

## 项目架构（本组合）

- 组合：`micro-host` + `vue` + `java` + UI `element-plus`
- 类型：`micro-host` · 前端端口 **5173** · 包管理 `pnpm`
- 前端：vue（ts）
- 后端：Java / Spring Boot — backend/admin（Maven 多模块，`./mvnw`）
- 数据：H2/本地数据目录随 backend 运行时配置；resync 会尽量保留 runtime DB
- 管理端与 `/micro-host.html` 双入口构建
- 可选微应用注册表受 feature flag 控制
- 详见 `docs/micro-frontend.md`
- `backend/admin/` — Spring Boot 应用与 Security
- `backend/modules/` — 业务模块
- `backend/docs/sql/` — schema / changelog
- `frontend/micro-host.html` + `src/micro/host.*`
- `frontend/.env.micro.example`
- `frontend/public/micro-apps.json`（可选注册表）
- `multiendstack.target.json` — microRole=host

## 硬约束

1. **零字段映射**：表单 / 请求 / 响应 / 组件 props 使用后端原字段名与层级。
2. **以本仓为准**：业务改动写在本仓；勿假设回流 MultiEndStack 主仓 `shared/`。
3. **先查再写**：读 `multiendstack.preset.json`（须为 vue/element-plus/micro-host/java）、`docs/*` 与邻接实现。
4. **命令**：pnpm dev · pnpm check · pnpm build · pnpm set-ui；后端 `cd backend && ./mvnw -q -pl admin -am spring-boot:run --batch-mode --no-transfer-progress`。
5. Host 默认端口 **5173**；Child 默认 **5174**
6. 使用 `@micro-zoe/micro-app`；配置 `VITE_MICRO_CHILD_URL` 与精确 `VITE_MICRO_ALLOWED_ORIGIN`
7. 不向 Child 下发密码、cookie 或 bearer token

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
10. Host：Child URL/Origin 白名单精确匹配；iframe/micro-app 沙箱模式保持
11. 只传主题/展示名等提示，绝不下发 cookie/token/密码

## 前端落点（vue / micro-host）

- Vue 3 **Composition API** + `<script setup>` 风格跟邻接文件
- 目录：`frontend/src/views` 页面 · `router` · `store` · `layout` · `api/<module>` · `utils/http` · `ui`
- UI 只经 `src/ui` 适配（当前 **element-plus**）；可切换 element-plus / ant-design / naive / arco / tdesign；业务页可直连当前库，禁止手写第二套皮肤
- 跨目录导入用 `@/`；同目录可用相对路径
- 微前端 Host：`micro-host.html` + `micro/host`；勿向 Child 下发凭据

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

## 微前端 Host 联调

1. 复制 `frontend/.env.micro.example` → `frontend/.env.local`，指向 Child。
2. 启动本仓（5173）与 Child 仓（5174）。
3. 登录后打开 micro-host 工作台验证挂载/通信。

完成标准：可 mount/destroy Child，并完成一次导航与上下文消息。

## 完成定义（DoD）

1. 上列硬约束与编码规范中带 MUST 的条目均满足，且符合 **micro-host + Java / Spring Boot** 专条
2. 无新增字段 remap 层；`multiendstack.preset.json` 未被误改成其它组合
3. `pnpm check` 通过（或说明等价验证）
4. 无密钥泄漏与任务外扩散改动

## 文档

- `docs/api.md` · `docs/frontend.md` · `docs/rbac.md` · `docs/environment.md`
- 组合事实：`multiendstack.preset.json` · `multiendstack.target.json`
