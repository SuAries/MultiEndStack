# 后端接口

默认前缀 `/api`，JSON 输入输出。除健康检查、CSRF Token 和登录外，API 均要求有效服务端会话。写请求附 `X-CSRF-TOKEN`；通过同域 Vite/Nginx 代理自动携带 HttpOnly 会话 Cookie。

| 方法与路径 | 行为 | 权限 |
| --- | --- | --- |
| `GET /health` | 健康状态 | 公开 |
| `GET /auth/csrf` | 返回 `{token, headerName}` | 公开，绑定会话 |
| `POST /auth/login` | `{username,password}` 登录，返回公开用户资料 | 公开，要求 CSRF |
| `POST /auth/logout` | 销毁会话，204 | 已登录 |
| `GET /auth/me` | 当前用户资料、角色与权限 | 已登录 |
| `GET /me/menus` | 当前用户获准访问的菜单/路由元数据 | 已登录 |
| `GET /me/notifications` | `{items}` 站内通知（需 `MULTIENDSTACK_FEATURE_NOTIFICATIONS`） | 已登录 |
| `GET /me/settings` | 当前用户的页面设置 | 已登录 |
| `PUT /me/settings` | 保存当前用户的页面设置 | 已登录 |
| `GET /me/ai-profiles` | 当前用户的 AI 配置列表与活动配置 | `ai:read` |
| `POST /me/ai-profiles` | 新建 AI 配置，201 | `ai:write` |
| `PUT /me/ai-profiles/{id}` | 更新 AI 配置 | `ai:write` |
| `DELETE /me/ai-profiles/{id}` | 删除 AI 配置，204 | `ai:write` |
| `PUT /me/ai-profiles/active` | `{activeProfileId}` 设置活动配置 | `ai:write` |
| `POST /me/ai-profiles/{id}/test` | 测试配置连接，返回 `{ok,latencyMs,message}` | `ai:write` |
| `GET /me/ai-studio/prompts` | Prompt 模板列表 `{items}`（需 `MULTIENDSTACK_FEATURE_AI_STUDIO`） | `ai:read` |
| `POST /me/ai-studio/prompts` | `{name,content,variablesJson}`，201 | `ai:write` |
| `PUT /me/ai-studio/prompts/{id}` | 更新 Prompt 模板 | `ai:write` |
| `DELETE /me/ai-studio/prompts/{id}` | 删除，204 | `ai:write` |
| `GET /me/ai-studio/knowledge` | 知识库挂载元数据 `{items}` | `ai:read` |
| `POST /me/ai-studio/knowledge` | `{name,sourceUri,note}`，201 | `ai:write` |
| `DELETE /me/ai-studio/knowledge/{id}` | 删除，204 | `ai:write` |
| `GET /me/ai-studio/calls?page&size` | 调用审计分页 | `ai:read` |
| `POST /me/ai-studio/calls` | 记录一次调用，201 | `ai:write` |
| `GET /me/ai-studio/tools` | Tool Calling 静态目录 | `ai:read` |
| `POST /me/copilot/chat` | `{message}` → `{reply,latencyMs}`（需 `MULTIENDSTACK_FEATURE_COPILOT`） | 已登录业务端 |
| `GET /auth/sso/providers` | `{items:[{id,name,enabled}]}`（需 `MULTIENDSTACK_FEATURE_SSO`） | 公开 |
| `PUT /me/profile` | `{displayName,email}`，204 | 当前用户 |
| `PUT /me/password` | `{currentPassword,newPassword}`，204；旧会话失效 | 当前用户 |
| `GET /admin/dashboard` | 用户、启用账号、角色和菜单总数 | `dashboard:read` |
| `GET /admin/audit` | 最近 30 条操作记录（兼容） | `audit:read` |
| `GET /admin/audit?actor&action&from&to&page&size` | 审计分页过滤 `{items,total,page,size}` | `audit:read` |
| `GET /admin/sessions` | 在线会话列表 | `sessions:read` |
| `DELETE /admin/sessions/{id}` | 强制下线，204 | `sessions:write` |
| `GET /admin/observability/health` | 详细健康探针 | `audit:read` |
| `GET /admin/plugins` | `{items:[{id,name,enabled,version}]}`（需 `MULTIENDSTACK_FEATURE_PLUGINS`） | `menus:read` |
| `GET /admin/webhooks` | 同上（需 `MULTIENDSTACK_FEATURE_WEBHOOKS`） | `audit:read` |
| `GET /admin/message-channels` | `{items:[{id,name,enabled,provider}]}`（需 `MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL`） | `menus:read` |
| `GET /admin/users` | 账号分页查询 | `users:read` |
| `POST /admin/users` | 创建账号，201 `{id}` | `users:write` |
| `PUT /admin/users/{id}` | 更新账号，204 | `users:write` |
| `DELETE /admin/users/{id}` | 删除账号，204 | `users:delete` |
| `GET /admin/role-options` | 角色标识与名称，不含完整授权配置 | `users:read` |
| `GET /admin/roles` | 角色与权限关联 | `roles:read` |
| `POST /admin/roles` | 创建角色，201 `{id}` | `roles:write` |
| `PUT /admin/roles/{id}` | 保存角色与权限，204 | `roles:write` |
| `DELETE /admin/roles/{id}` | 删除未分配的非内置角色，204 | `roles:delete` |
| `GET /admin/permissions` | 完整权限目录 | `roles:read` |
| `GET /admin/permission-options` | 菜单编辑可选权限目录 | `roles:read` 或 `menus:read` |
| `GET /admin/menus` | 完整菜单配置 | `menus:read` |
| `POST /admin/menus` | 创建菜单，201 `{id}` | `menus:write` |
| `PUT /admin/menus/{id}` | 保存菜单，204 | `menus:write` |
| `DELETE /admin/menus/{id}` | 删除无子级菜单，204 | `menus:delete` |

## 请求示例

账号创建/修改：

```json
{"username":"editor01","displayName":"内容编辑","email":"editor@example.test","password":"至少六位的自定义初始密码","enabled":true,"roles":["editor"]}
```

修改时 `password` 留空表示保留当前密码，填写时表示重置并撤销旧会话。账号标识为 3–64 位字母开头的字母、数字、下划线、点或短横线；姓名最多 80 字符，邮箱最多 160 字符。角色列表不允许为空。

角色：

```json
{"code":"content-reader","name":"内容查看","permissions":["dashboard:read","users:read"]}
```

菜单：

```json
{"parentId":null,"path":"/reports","title":"业务报表","icon":"chart","permission":"dashboard:read","sortOrder":60,"visible":true,"pageKey":"generic"}
```

个人页面设置：

```json
{"theme":"light","accent":"#065f46","layout":"vertical","tags":true,"dense":false}
```

AI 配置创建/修改（响应不含 `apiKey`，仅 `hasApiKey`）：

```json
{"name":"DeepSeek 日常","providerId":"deepseek","baseUrl":"https://api.deepseek.com/v1","apiKey":"sk-...","model":"deepseek-chat","systemPrompt":"你是有帮助的中文助手。","environmentTag":"personal","enabled":true,"isDefault":true,"note":""}
```

编辑时 `apiKey` 留空表示保留原密钥；`clearApiKey=true` 表示清除。

账号查询支持 `q`（账号或姓名，最多 80 字符）、`enabled=true|false`、`page`（从 1 开始）和 `size`（1–100）。结果为 `{items,total,page,size}`。查询结果不包含密码哈希、认证版本或数据库连接信息。

## 状态与错误

- 200：读取或返回设置成功；201：创建成功；204：更新、删除或退出成功，无响应正文。
- 400：字段或业务参数无效。
- 401：未登录、会话过期，或登录凭据错误。
- 403：权限不足或 CSRF 校验失败。
- 404：记录或接口不存在。
- 409：重复账号/角色/路径，受保护对象或关联记录冲突。
- 429：登录尝试过多，稍后重试。

业务错误使用 `{code,message}`；字段校验还可能包含 `fields` 字段名列表。框架的其他 HTTP 解析错误遵循 Spring Boot 默认错误格式，前端提供通用提示，不依赖 SQL 错误文本。

新增接口时沿用服务端权限、参数校验和事务，避免将角色、用户 ID 或密码哈希直接交给客户端决定。
