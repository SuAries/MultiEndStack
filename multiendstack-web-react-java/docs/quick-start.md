# 下载后如何运行与连接后端

本工程为独立组合仓，用根目录脚本启停（无需 MultiEndStack CLI）。

| 操作 | pnpm | Yarn | npm |
| --- | --- | --- | --- |
| 安装 | `pnpm install` | `yarn install` | `npm install` |
| 开发 | `pnpm run dev` | `yarn run dev` | `npm run dev` |
| 检查 | `pnpm run check` | `yarn run check` | `npm run check` |
| 构建 | `pnpm run build` | `yarn run build` | `npm run build` |

## 本地运行

准备 Node.js 22.13+（Java 后端另需 JDK 17+）。推荐先按环境复制模板（详见 [environment.md](environment.md)）：

```sh
cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development
pnpm install
export MULTIENDSTACK_ADMIN_PASSWORD='123456'  # 可省略
pnpm run dev
```

另有 `test` / `staging` / `production` 对应 `*.example`。根脚本经 `scripts/with-env.mjs` 注入后端变量；Vite 按 `--mode` 读取 `frontend/.env*`。

PowerShell：

```powershell
$env:MULTIENDSTACK_ADMIN_PASSWORD="123456"  # 可省略
pnpm run dev
```

浏览器打开 <http://127.0.0.1:5173>。账号默认 `admin`，密码默认 `123456`。也可在第一次初始化前设置 `MULTIENDSTACK_ADMIN_USERNAME` / `MULTIENDSTACK_ADMIN_PASSWORD`。密码至少 6 个字符，UTF-8 编码最多 72 字节。首次写入数据库后，再改环境变量不会重置已有密码。

默认数据库是 `backend/data/multiendstack.mv.db`（Java/H2）。数据库路径与后端工作目录有关：请固定工作目录，或设置绝对库路径。

## 独立启动前后端

后端在 IDE 中作为普通 Maven/Spring Boot 项目打开，也可：

```sh
cd backend
./mvnw -pl admin -am spring-boot:run
```

另开终端：

```sh
cd frontend
pnpm run dev
```

前端通过 Vite `/api` 代理访问 `http://127.0.0.1:8088`。可用 `MULTIENDSTACK_BACKEND_URL` 覆盖代理目标。

## 更换 UI（PC Vue / React）

```sh
node scripts/set-ui.mjs --ui naive
pnpm install
```

## 环境变量摘要

| 变量 | 说明 |
| --- | --- |
| `MULTIENDSTACK_DB_URL` | JDBC 连接地址；缺省为本地 H2 文件库 |
| `MULTIENDSTACK_DB_USERNAME` / `MULTIENDSTACK_DB_PASSWORD` | 数据库账号 |
| `MULTIENDSTACK_ADMIN_USERNAME` / `MULTIENDSTACK_ADMIN_PASSWORD` | 仅用于首次初始化 |
| `MULTIENDSTACK_BIND_ADDRESS` | Java 绑定地址，开发缺省 127.0.0.1 |
| `MULTIENDSTACK_COOKIE_SECURE` | 开发 HTTP 保持 false |

`config/backend.env.example` 提供字段示例。不要把填写真实密码的文件提交到代码仓库。
