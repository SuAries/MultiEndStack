# 打包、部署与备份恢复

当前默认只进行本地构建，命令不会发布 npm 包或上传服务器。准备生产部署时使用自己的数据库与 HTTPS 入口。

## 原生检查

```sh
pnpm doctor
pnpm run check
```

完整检查调用 Java 原生验证、前端类型检查、Lint、测试和构建。仅看配置可使用 `pnpm check --structural`，它不会代替编译与接口验收。

## 前后端分离

```sh
pnpm build --target=separate
```

产物：

- `dist/backend/app.jar`：后端。
- `dist/frontend/`：静态前端。
- `dist/multiendstack-build.json`：工具版本、锁文件和产物 SHA-256。

把静态前端放在 Web 服务器根目录，`/api` 同域反向代理到 Java 服务。`deploy/nginx.conf` 是放入现有 Nginx `http` 段中的配置片段。部署前替换静态目录、域名和后端地址，并在实际服务器验证 `nginx -t`。Nginx 的 SPA 回退只用于页面路径，API 和资源不存在时仍应返回错误。

后端示例：

```sh
export SPRING_PROFILES_ACTIVE=prod
export MULTIENDSTACK_DB_URL='jdbc:postgresql://db.internal:5432/multiendstack?sslmode=verify-full'
export MULTIENDSTACK_DB_USERNAME='multiendstack'
export MULTIENDSTACK_DB_PASSWORD='由部署环境提供的数据库密码'
export MULTIENDSTACK_ADMIN_PASSWORD='123456'
java -jar dist/backend/app.jar
```

`prod` 配置要求显式数据库连接变量，并启用 Secure 会话 Cookie；浏览器应经 HTTPS 访问。密码通过受控环境或部署平台密钥设置提供，不放在前端 `.env`、HTML、Git 或构建产物中。

## 单个嵌入式 JAR

```sh
pnpm build --target=embedded
java -jar dist/app.jar
```

此 JAR 同时提供页面和 API。独立部署时同样配置数据库、生产环境和 TLS 入口。该目标支持 SPA，不提供 React/Vue 服务端渲染。`/system/users` 等深链接回退到首页，不存在的 `/api/*` 或静态资源保留 404。

两种目标安全替换同一 `dist/`；切换目标会替换旧目标产物，需要同时保留时复制到按版本区分的发布目录。原生构建失败保留此前完整 `dist/`，诊断日志留在构建暂存目录。

## 容器样例

完整的本地 HTTPS 容器启动、健康检查和数据库选择见 [容器部署](containers.md)，可执行的备份恢复流程见 [备份与恢复](backup-restore.md)。

先完成嵌入式构建，再在项目根目录执行：

```sh
docker build -f deploy/Dockerfile -t multiendstack-local:0.1.0 .
```

该命令只构建本机镜像，不推送 registry。`deploy/Dockerfile` 以非 root 用户运行 JAR。运行时传入生产数据库与初始化管理员变量，并置于 HTTPS 反向代理之后；数据库在其他容器时，JDBC 主机名应为容器网络中的服务名，而不是容器自身的 `127.0.0.1`。

`deploy/compose.databases.yml` 提供本机数据库容器样例，可选 PostgreSQL 或 MySQL，不会默认同时启动。先设置所需密码，再启动选定 profile：

```sh
export MULTIENDSTACK_DB_PASSWORD='本地数据库的自定义长密码'
docker compose -f deploy/compose.databases.yml --profile postgres up -d
# 或设置独立 MYSQL_ROOT_PASSWORD，再选择 --profile mysql
```

示例仅绑定回环端口并使用独立数据卷。容器样例需要在目标环境安装 Docker；它不代表已经完成公开部署。

## 备份与回滚

- H2：停止应用，复制完整数据文件及相关元数据到带日期的备份目录，记录当前 JAR 哈希；恢复前确认没有 Java 进程占用该文件。
- PostgreSQL：使用 `pg_dump -Fc` 生成备份，在独立数据库中用 `pg_restore` 验证恢复；凭据使用受控环境或权限受限的客户端配置。
- MySQL：使用适合当前版本的逻辑/物理备份工具；逻辑备份可使用 `mysqldump --single-transaction`，在独立库验证恢复，确保关联表、迁移记录和字符集一致。
- 升级：先备份并验证恢复，保留旧 JAR/前端与 `multiendstack-build.json`，在独立副本应用新增 changeSet 并运行登录、角色、菜单检查。
- 回滚：停止新版本，恢复验证过的数据库备份与匹配的旧产物，再验证健康检查、登录和 RBAC。不要只回退 JAR 而忽略不兼容的数据迁移。

`prod` 默认启用 JDBC 共享会话，登录尝试也保存在数据库，多个实例使用同一数据库即可共享登录、CSRF、退出和限流状态。开发默认使用内存会话；`MULTIENDSTACK_SESSION_STORE` 可显式选择 `memory` 或 `jdbc`。多实例不能使用 H2 文件库或内存会话。升级时保持实例版本兼容，数据库备份恢复后要求所有用户重新登录。生产还应按业务配置日志保留、备份周期、连接池与可用性监测。

页面和公共依赖已按需拆分，六个业务页面在访问时加载。分离产物的 `dist/frontend/.vite/manifest.json` 可用于检查依赖关系。拆分减少单个缓存块大小，不保证全部文件之和或首次加载字节数减少。

## 部署验收

确认 `/api/health` 正常、匿名业务 API 返回 401、合法登录成功、只读角色写入返回 403、修改密码后旧会话失效、深链接与静态资源正确、数据库重启后数据保留。真实账号密码不应进入日志、源代码和前端构建。
