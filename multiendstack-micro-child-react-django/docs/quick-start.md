# 运行与连接后端

安装 Node.js 22.13+（前端和统一命令）及 Python 3.12+ 与 Django 5.x（后端）。在项目根目录安装依赖，设置首次管理员密码后运行 pnpm run dev。也可在 backend/ 直接执行 `python3 server.py`，前端另开终端运行 dev；统一入口可使用 --backend=attach 观察外部服务。

首次管理员默认账号 admin、密码 123456（可用 MULTIENDSTACK_ADMIN_PASSWORD 覆盖）；密码至少 6 字符、最多 72 UTF-8 字节。已有库不因环境密码改变而重置。设置 MULTIENDSTACK_DB_FILE 为私有绝对路径；开发默认 backend/data/multiendstack-django.sqlite，打包启动默认项目 data/multiendstack-django.sqlite，两者不是自动迁移关系。

| 变量 | 用途 |
| --- | --- |
| MULTIENDSTACK_DB_FILE / MULTIENDSTACK_DB_URL | 独立 SQLite 文件；URL 优先，其他引擎拒绝 |
| MULTIENDSTACK_ADMIN_USERNAME / MULTIENDSTACK_ADMIN_PASSWORD | 仅新数据库首次初始化 |
| MULTIENDSTACK_BIND_ADDRESS | 默认 127.0.0.1 |
| SERVER_PORT / MULTIENDSTACK_BACKEND_PORT | 默认 8088；后者优先 |
| MULTIENDSTACK_STATIC_DIR | 可选前端静态目录 |
| MULTIENDSTACK_COOKIE_SECURE | HTTPS 部署设 true；本地 HTTP 保持 false |
| MULTIENDSTACK_COOKIE_NAME | 默认 JSESSIONID；本机多个项目可设置不同名称避免同域 Cookie 冲突 |

分环境文件为 `config/backend.env.<env>`（development / test / staging / production），由 `scripts/with-env.mjs` 注入进程；真实密码写 `*.local`，不放前端、Git 或产物中。PowerShell 使用 $env:变量名 设置环境。

浏览器开发始终通过 /api 同域代理。外部服务使用配置中的 dev.backendMode=attach 与 dev.proxy['/api']，并保持正确端口。生产使用同域反向代理或嵌入式静态服务；本机不同端口仍共享 Cookie 域，请给独立后端设置不同 MULTIENDSTACK_COOKIE_NAME。不要结束其他项目占用端口的进程。

出现 401 时检查登录、Cookie 和是否连接正确数据库；403 时刷新 CSRF/当前权限；出现新初始化状态时检查绝对数据路径。会话持久保存在 SQLite，密码变化会使所有旧会话失效。见 [部署](deployment.md) 与 [数据库](database.md)。
