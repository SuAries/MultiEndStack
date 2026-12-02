# Agent instructions — multiendstack-web-react-django

本仓是 MultiEndStack **独立组合工程**：**web + react + django**（UI `ant-design`，`ts`，`pnpm`）。

> 本文件与 `.cursor/rules/` **按本组合架构生成**，不可套用其它 target/前端/后端组合的规范。

- 运行时：前端 Node 22.13+；后端 Python 3.11+ / Django（本仓 pin）
- IDE：自动加载本文件；Cursor 另加载 `.cursor/rules/*.mdc`；人读长文 `docs/`

## 项目架构（本组合）

- 组合：`web` + `react` + `django` + UI `ant-design`
- 类型：`web` · 前端端口 **5173** · 包管理 `pnpm`
- 前端：react（ts）
- 后端：Django — backend/manage.py + apps/adminapi
- 数据：settings 在 `config/settings.py`；业务在 `apps/adminapi`
- 浏览器同域（开发态 Vite proxy）携带 Cookie；写请求带 `X-CSRF-TOKEN`
- `backend/config/` — Django 配置
- `backend/apps/adminapi/` — 管理 API
- `backend/apps/adminapi/runtime/` — 运行时服务

## 硬约束

1. **零字段映射**：表单 / 请求 / 响应 / 组件 props 使用后端原字段名与层级。
2. **以本仓为准**：业务改动写在本仓；勿假设回流 MultiEndStack 主仓 `shared/`。
3. **先查再写**：读 `multiendstack.preset.json`（须为 react/ant-design/web/django）、`docs/*` 与邻接实现。
4. **命令**：pnpm dev · pnpm check · pnpm build · pnpm set-ui；后端 `cd backend && python3 server.py（或文档所述 manage 命令）`。
5. 标准 Vite Web 管理端；开发默认 http://127.0.0.1:5173，经代理访问后端 `/api`

## 编码规范（本组合）

1. **零字段映射（MUST）**：`v-model`/表单 state/请求体/响应读取/组件 props 一律后端原字段名与层级；禁止 alias→remap
2. **类型（MUST）**：本仓语言 ts；公共 API 显式类型；拒绝 `any` 绕过，未知用 `unknown` 收窄
3. **质量（MUST）**：不关闭 strict/lint/类型检查；不提交密钥；改动限于任务范围
4. **命名**：文件/符号跟邻接模块；新增管理页同步组件白名单与后端 PAGE_KEYS/权限
5. React：状态与副作用跟现有 hooks 模式；列表 key 稳定
6. 样式跟本仓现有方案与当前 UI token
7. Django：URL 在 `apps/adminapi`/`config/urls`；runtime 逻辑在 `apps/adminapi/runtime/`
8. settings 只经本仓配置扩展；迁移/DB 跟 `docs/database.md` 与 schema
9. Web：开发态依赖 Vite `/api` 代理；生产同域反代，勿默认改成纯跨域无 Cookie 方案

## 前端落点（react / web）

- React 函数组件 + hooks；跟邻接文件，不混用 class 组件范式
- 目录：`frontend/src/views` · 路由入口 · `store` · `api/<module>` · `utils/http` · `ui`
- UI 只经 `src/ui`（当前 **ant-design**）；可切换 ant-design / arco / tdesign
- Web：Browser 路由 + Vite `/api` 代理

## 常用命令

```sh
pnpm install
pnpm dev
pnpm check
pnpm build
node scripts/set-ui.mjs --ui <library>   # 可选: ant-design | arco | tdesign
pnpm install
```

## Web 开发

1. `pnpm install` 后 `pnpm dev`。
2. 打开 http://127.0.0.1:5173 。
3. 默认账号见 README；ENV 分 development/test/staging/production，见 `docs/environment.md`。

完成标准：登录成功，侧栏菜单来自 `/api/me/menus`。

## 完成定义（DoD）

1. 上列硬约束与编码规范中带 MUST 的条目均满足，且符合 **web + Django** 专条
2. 无新增字段 remap 层；`multiendstack.preset.json` 未被误改成其它组合
3. `pnpm check` 通过（或说明等价验证）
4. 无密钥泄漏与任务外扩散改动

## 文档

- `docs/api.md` · `docs/frontend.md` · `docs/rbac.md` · `docs/environment.md`
- 组合事实：`multiendstack.preset.json`
