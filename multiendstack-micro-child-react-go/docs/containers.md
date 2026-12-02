# 原生后端容器样例

先在项目根执行 `pnpm build`（或按 Dockerfile 所需准备 `dist/`）。在项目根目录使用 `docker build -f deploy/Dockerfile -t multiendstack-micro-child-react-go-local:0.1.0 .`，只构建本机镜像，不上传 registry。在 `config/deploy.env.staging`（或 `deploy.env*.local`）设置首次管理员密码；然后 `docker compose --env-file config/deploy.env.staging -f deploy/compose.app.yml up -d --build`。浏览器访问 http://127.0.0.1:18080。本地 HTTP 保持 Secure Cookie=false；正式 HTTPS 入口应启用。

镜像使用 Go 官方固定版本 builder，在 Linux 容器内从 go.mod/go.sum 与 cmd/ 重新编译。宿主机 macOS/Windows 二进制不会进入最终运行阶段，以 UID 10001 运行。SQLite 数据保存在 /app/data 的独立命名卷，root 文件系统只读；环境密码不放镜像。普通 down 保留数据卷；不要对业务卷随意执行 down --volumes。

容器样例针对 embedded。separate 目标还需独立 Web 服务器提供 dist/frontend 并代理 /api；没有静态内容时后端页面返回 404。数据库卷权限需允许 UID 10001 写入；已有外部卷请由部署管理员预先配置。

当前只支持 SQLite，没有默认 PostgreSQL/MySQL 容器或隐式外部服务。镜像基础标签来自官方镜像目录；正式交付可进一步固定已审核 digest。Docker 构建与目标平台运行需独立验收，不能用本机脚本测试代替。官方多阶段参考：https://docs.docker.com/build/building/multi-stage/ 。
