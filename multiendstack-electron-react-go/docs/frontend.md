# 页面、UI 库、路由与图标

## UI 选择

创建项目时选择 `--frontend vue|react --ui <名称>`：

| 选项 | Vue | React |
| --- | --- | --- |
| `element-plus` | Element Plus | 不支持 |
| `ant-design` | Ant Design Vue | Ant Design |
| `naive` | Naive UI | 不支持 |
| `arco` | Arco Design Vue | Arco Design React |
| `tdesign` | TDesign Vue Next | TDesign React |

当前项目使用 `react` / `ant-design`。`src/ui/index` 只导入所选库；`factory` 将 `UiButton` / `UiInput` / `UiSelect` / `UiTable` / `UiDialog` / `UiPagination` / `UiProvider` 映射到该库原生组件（如 Element Plus 的 `ElButton`/`ElDialog`/`ElPagination`）。弹窗与分页走库原生实现，不再使用自定义 `<dialog>` 壳。业务页面也可直接导入该库的其他组件。不会用仅更换 CSS 名称的方式假装切换库。UI 库属于创建时选择，页面设置用于外观配置，不会在运行时下载另一套框架。根节点会写入 `data-ui-library` 便于区分当前库。

## 页面结构

侧栏或顶部导航、顶栏、访问页签、内容区和页脚构成管理工作空间。默认侧栏210px、收起54px、Logo和顶栏48px、页签34px、底部折叠区40px、内容间距24px，与参考项目的桌面布局尺寸对齐。页面搜索只显示有权限的菜单；页签支持关闭、保留当前和重新加载；右上配置按钮打开保存当前用户偏好的抽屉。登录页独立于布局。页面位于 `frontend/src/views/**`，布局位于 `src/layout`，路由位于 `src/router`，状态位于 `src/store`，共享 HTTP/工具位于 `src/api` 与 `src/utils`，样式位于 `src/style`。跨目录导入统一使用 `@/`（映射到 `src/`），同目录组件可继续使用 `./`。

页面包括工作台、账号管理、角色权限、路由与菜单、页面设置、个人资料和 403/404。加载与失败状态有独立提示；读取失败时保留已读取的数据并标记，禁用基于过期数据的修改动作，提供重试。

## 路由与菜单

管理员进入“路由与菜单”维护路径、标题、图标、父级、排序、导航可见性、访问权限和页面组件。配置保存到后端数据库，重新登录或刷新后恢复；修改后当前页面立即更新导航。

页面组件是本地白名单：`dashboard`、`users`、`roles`、`menus`、`settings`、`profile`、`generic`。后端不会接受任意 JS URL、脚本表达式或组件文件路径。`generic` 是可配置的页面入口；接入实际业务内容时，在 `AdminView` 的本地组件注册表添加实现，并同步后端 `PAGE_KEYS` 和接口权限。

`/login`、`/profile`、`/403`、`/404`、`/api` 等是保留路径。父级不能指向自己或后代；含子菜单的父级需要先移除子级后才能删除。隐藏菜单仅影响导航，不会撤销已授权的路由访问。修改菜单中的权限条件不会降低后端接口原有的权限要求。

用户管理、角色权限等内置页面还校验自身固定权限；无权限的已知路径显示 403，不存在的路径显示 404。后台始终是最终授权边界。

## 页面设置

主题、主题色、导航布局、访问页签和紧凑密度按当前用户持久保存。设置页提供保存反馈，刷新或再次登录可恢复。它不修改其他用户的偏好，也不保存密码或令牌。

## HTTP 与错误处理

`src/utils/http` 使用标准 `axios.create` 封装：统一 `baseURL`、超时、`withCredentials`、请求/响应拦截器注入 CSRF（`X-CSRF-TOKEN`）、401 会话清理，以及 `HttpError` 映射。业务接口集中在 `src/api`，通过 `http.get/post/put/delete` 调用。可选 `VITE_API_BASE_URL` 覆盖接口根路径。所有用户可控参数经 `URLSearchParams` 或 JSON 传递。登录凭据和会话不写入 localStorage/sessionStorage。CSRF Token 仅存在内存，并在登录后重新获取。

新增接口应在此定义 DTO 和调用方法；页面在提交期间禁用重复操作，成功后重新读取服务端结果。不要把客户端角色、隐藏按钮或路由配置当作服务端授权。

## 独立工具库

`src/lib/kit` 提供数据处理、树、防抖节流、存储、颜色、时间、下载、剪贴板、DOM观察与水印等工具。布局使用 `createVault` 保存非敏感折叠状态，主题使用 `setDocumentAppearance`；授权信息仍由后端提供。

## 原创品牌资源

- `public/assets/avatar.svg`：原创人物头像。
- `public/assets/logo.svg`：独立设计的层叠折线标志。
- `public/assets/login-illustration.webp`：为 MultiEndStack 单独生成的登录插画（优化 WebP 格式）。
- `public/assets/dashboard-illustration.webp`：工作台卡片使用的小尺寸 WebP 缩略图。
- `src/core/icons.ts`：本地 SVG 路径集合；无需在线图标服务。

`AppIcon` 按白名单名称渲染 SVG 路径，不使用服务器返回的 HTML。新增图标时在前端集合和后端 `ICONS` 中同时登记。

Arco React 当前组合固定使用 React/React DOM 18.3.1，以匹配该库的原生 ref 接口；其余 React 组合使用 React 19。创建器同步固定对应类型包。
