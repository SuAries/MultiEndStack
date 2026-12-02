# 本地容器部署与 HTTPS 验证

需要 Docker Engine/Desktop、Docker Compose v2、OpenSSL，以及已安装的项目依赖。操作均在生成项目根目录执行，不推送镜像。

## 构建并配置

```sh
pnpm build --target embedded
```

在 `config/deploy.env.staging` / `config/deploy.env.production`（或 `config/deploy.env*.local`）填写数据库密码和首次管理员密码；管理员密码至少 6 字符、UTF-8 最多 72 字节。这些文件不会被 Spring Boot 自动读取；下面的 Compose 命令显式 `--env-file` 加载。真实密码用 `*.local`，不要提交。数据库已有管理员时，启动变量不会重置其密码。

默认选择 PostgreSQL，地址为 `jdbc:postgresql://db:5432/multiendstack`。选择 MySQL 时改为 `jdbc:mysql://db:3306/multiendstack?allowPublicKeyRetrieval=true&useSSL=false`，并填写独立的 `MYSQL_ROOT_PASSWORD`。这里关闭 JDBC TLS 仅用于此本地容器网络；外部数据库应使用数据库服务器的可信 TLS 配置。

生成仅用于本地验收的证书：

```sh
mkdir -p deploy/tls
openssl req -x509 -nodes -newkey rsa:2048 -days 30 \
  -keyout deploy/tls/server.key -out deploy/tls/server.crt \
  -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1'
chmod 600 deploy/tls/server.key
```

Windows 可以用 Git Bash 执行这些命令；PowerShell 用 `Copy-Item` 复制环境文件，并确保 OpenSSL 可用。证书文件名固定为 `server.crt` / `server.key`。浏览器会提示本地自签名证书未受信任；核对证书后仅为本地地址继续访问。正式域名使用可信证书。

## 启动完整服务

PostgreSQL：

```sh
docker compose --project-name my-admin --env-file config/deploy.env \
  -f deploy/compose.app.yml -f deploy/compose.postgres.yml up -d --build --wait
```

MySQL 将第二个文件替换为 `deploy/compose.mysql.yml`，使用独立项目名，例如 `my-admin-mysql`，也可将 HTTPS 端口改为 18444。

访问 <https://127.0.0.1:18443/login>，使用 `admin` 和自己设置的初始化密码。`MULTIENDSTACK_HTTPS_PORT` 可以更改回环端口。只有 Nginx HTTPS 端口映射到本机，Java 和数据库不暴露到宿主机端口。

服务启动顺序为数据库健康 → Java 就绪 → Nginx；应用以 UID 10001 运行，根文件系统只读，临时目录单独挂载。`prod` 启用 Secure 会话 Cookie，需经 HTTPS 操作页面。镜像构建上下文只包含 JAR 和 Dockerfile，不把数据库、密码文件、证书、备份或源码送入镜像。

## 查看与停止

后续命令保持相同项目名、环境文件和两个 Compose 文件。例如：

```sh
docker compose --project-name my-admin --env-file config/deploy.env \
  -f deploy/compose.app.yml -f deploy/compose.postgres.yml ps
docker compose --project-name my-admin --env-file config/deploy.env \
  -f deploy/compose.app.yml -f deploy/compose.postgres.yml logs --tail 100 app
docker compose --project-name my-admin --env-file config/deploy.env \
  -f deploy/compose.app.yml -f deploy/compose.postgres.yml down
```

普通 `down` 保留数据库卷，再次启动仍有数据。不要给业务环境随意添加 `--volumes`，该选项会删除所选项目的数据卷。更换数据库引擎必须使用新的项目名和空数据卷，不能把 PostgreSQL 的卷交给 MySQL 使用。

检查健康、匿名接口 401、登录、用户操作、权限拒绝、退出、静态资源和深链接。重启后验证用户、角色、菜单和设置；此生产配置默认使用 JDBC 共享会话，正常重启仍可使用已有登录。

需要两个应用实例时，先按上面的命令启动一个实例，完成新数据库的首次迁移；随后用相同命令添加 `--scale app=2`，再执行同一项目的 `exec edge nginx -s reload`。Nginx 重新解析应用地址并分配请求，数据库会话与限流供实例共享。首次迁移前不要同时启动多个实例，避免 Liquibase 自身跟踪表首次创建发生竞争。应用管理员初始化另外受数据库锁保护。重启所有应用会短暂中断请求，应等待两个应用健康且 HTTPS 健康请求成功再验收；生产无中断更新需要实际编排平台的滚动发布配置。

备份恢复见 [备份与恢复](backup-restore.md)。原 `compose.databases.yml` 仅用于“本机 Java + 数据库容器”，完整部署使用本页的 app + 数据库文件组合。
