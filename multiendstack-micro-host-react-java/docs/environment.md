# 环境变量（ENV）

生成工程按 **开发 / 测试 / 预生产 / 正式** 四套环境拆分配置，覆盖「根目录 + 前端 Vite + 后端进程 + 部署」四层。**密钥只放本机或密钥库，勿提交。**

## 环境一览

| 环境 | `MULTIENDSTACK_APP_ENV` / `VITE_APP_ENV` | 典型用途 |
| --- | --- | --- |
| development | `development` | 本地开发（默认） |
| test | `test` | 自动化测试 / 联调隔离库 |
| staging | `staging` | 预生产验收 |
| production | `production` | 正式环境 |

## 文件约定

| 文件 | 用途 | 是否入库 |
| --- | --- | --- |
| `.env.example` | 根目录变量总表 | 是 |
| `.env.<env>.example` | 根目录分环境模板 | 是 |
| `.env` / `.env.<env>` / `*.local` | 本机实际配置 | 否 |
| `frontend/.env.example` | Vite `VITE_*` 总表 | 是 |
| `frontend/.env.<env>.example` | 前端分环境模板 | 是 |
| `frontend/.env` / `.env.<env>` / `*.local` | 前端构建/开发 | 否 |
| `config/backend.env.example` | 后端变量总表 | 是 |
| `config/backend.env.<env>.example` | 后端分环境模板 | 是 |
| `config/backend.env` / `backend.env.<env>` / `*.local` | 后端密钥与库连接 | 否 |
| `config/deploy.env.example` | Compose/部署总表 | 是 |
| `config/deploy.env.staging.example` / `deploy.env.production.example` | 部署分环境 | 是 |
| `config/desktop.env.example` | 桌面目标（Tauri/Electron） | 按目标生成 |
| `frontend/.env.micro.example` | 微前端 Host | 按目标生成 |

`.gitignore` 忽略真实 `.env*` / `config/*.env*`，但保留全部 `*.example`。

## 加载方式

### 根目录 / 后端：`scripts/with-env.mjs`

```sh
node scripts/with-env.mjs --mode development -- pnpm exec concurrently ...
# 或
MULTIENDSTACK_APP_ENV=staging node scripts/with-env.mjs -- <command>
```

加载顺序（后者覆盖前者；**已在 shell / IDE 中设置的变量不会被文件覆盖**）：

1. `.env`
2. `.env.<mode>`
3. `config/backend.env`
4. `config/backend.env.<mode>`
5. `.env.local`
6. `.env.<mode>.local`
7. `config/backend.env.local`
8. `config/backend.env.<mode>.local`

根脚本已包装：

| 脚本 | 模式 |
| --- | --- |
| `pnpm dev` | development |
| `pnpm dev:test` | test |
| `pnpm dev:staging` | staging |
| `pnpm build` | production |
| `pnpm build:staging` | staging |
| `pnpm build:test` | test |

### 前端：Vite `--mode`

Vite 自行读取 `frontend/.env`、`frontend/.env.local`、`frontend/.env.[mode]`、`frontend/.env.[mode].local`。

| 脚本 | mode |
| --- | --- |
| `pnpm --dir frontend dev` | development |
| `pnpm --dir frontend build` | production |
| `pnpm --dir frontend build:staging` | staging |
| `pnpm --dir frontend build:test` | test |
| `pnpm --dir frontend build:development` | development |

## 快速开始

```sh
cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development
# 编辑密码与库连接后：
pnpm install
pnpm dev
```

预生产构建示例：

```sh
cp .env.staging.example .env.staging
cp config/backend.env.staging.example config/backend.env.staging
cp frontend/.env.staging.example frontend/.env.staging
pnpm build:staging
```

也可不建文件，直接导出：

```sh
export MULTIENDSTACK_ADMIN_PASSWORD='123456'
export MULTIENDSTACK_APP_ENV=development
pnpm dev
```

## 常用变量

| 变量 | 层 | 说明 |
| --- | --- | --- |
| `MULTIENDSTACK_APP_ENV` | 根 / 后端 | 应用环境标签 |
| `VITE_APP_ENV` | 前端 | 浏览器可见环境标签（与 Vite mode 对齐） |
| `MULTIENDSTACK_ADMIN_USERNAME` / `MULTIENDSTACK_ADMIN_PASSWORD` | 根 / 后端 | 仅空库首次初始化 |
| `MULTIENDSTACK_DB_URL` / `MULTIENDSTACK_DB_FILE` | 后端 | 数据库连接 |
| `MULTIENDSTACK_BIND_ADDRESS` / `SERVER_PORT` | 后端 | 监听地址与端口 |
| `MULTIENDSTACK_FEATURE_*` | 后端 | 特性开关，默认关 |
| `VITE_FEATURE_*` | 前端 | 浏览器侧特性开关，默认关 |
| `VITE_API_BASE_URL` | 前端 | 可选；默认走 Vite `/api` 代理 |

桌面、微前端额外变量见对应 `*.example` 与 [quick-start.md](quick-start.md)。
