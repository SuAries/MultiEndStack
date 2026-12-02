# 本地构建与部署

构建调用 go 原生 check/test/build 和前端已配置的检查、测试、构建。Java 构建器不会参与此后端。独立后端构建：在 backend/ 执行 `mkdir -p dist && go build -trimpath -o dist/server ./cmd/server`。

```sh
pnpm build
export MULTIENDSTACK_ADMIN_PASSWORD='123456'
# 若本仓含 start.mjs 启动器：
# node dist/start.mjs
```

分离目标发布 backend/server、frontend/；嵌入式目标发布 backend/server 与 backend/static/。Node/Python 附 schema.sql；Go 为本机平台可执行文件。两者都含 start.mjs 与 multiendstack-build.json，记录实际后端运行时、前端包管理器、检查和文件哈希。start.mjs 需要 Node.js 22.13+，并启动本语言后端；Python 还需要 Python 运行时。没有后台代理到其他语言。

只收集声明的运行文件，不打包源码目录、环境文件或数据库。先暂存完整产物，成功才原子替换输出；失败保留旧产物和诊断日志。默认数据库位于项目 data/ 而非可替换输出；设置绝对 MULTIENDSTACK_DB_FILE 或 SQLite MULTIENDSTACK_DB_URL 会覆盖默认值。自定义嵌套输出目录整体搬迁时，应显式配置数据库路径。

切换 separate/embedded 会替换旧输出；不得把唯一数据库放进 dist。frontend/ 的 Web 服务器应同域转发 /api，并仅对页面做 SPA 回退。deploy/nginx.conf 是外部 Nginx 配置片段，请调整路径/域名/上游并执行 nginx -t。嵌入式由本后端服务静态页面；缺失文件/API 不应回退为首页。

HTTPS 入口部署启用 MULTIENDSTACK_COOKIE_SECURE=true。多项目同域时使用各自 MULTIENDSTACK_COOKIE_NAME；同一个微前端共享后端则保持同名。数据库和初始化密码通过受控环境提供，不加载前端 .env。容器见 [样例](containers.md)，升级前先验证 [备份恢复](backup-restore.md)。本地构建不代表容器、目标 Linux 平台、公开部署或 PostgreSQL/MySQL 已验收。
