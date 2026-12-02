# 环境变量（ENV）

生成工程按 **开发 / 测试 / 预生产 / 线上** 四套环境拆分配置，覆盖「根目录 + 前端 Vite + 后端进程 + 部署」四层。

入库的是带安全默认值的 `.env` / `.env.<env>` 等文件；**真实密钥写到 `*.local`（已 gitignore）或密钥库，勿提交。**

在 Cursor / VS Code 中，根目录的 `.env`（以及 `frontend/.env`、`config/backend.env`）默认折叠；**展开**后即可看到对应四套环境（项目已写入 `.vscode/settings.json` 的 file nesting）。

## 环境一览

| 环境 | 中文 | `MULTIENDSTACK_APP_ENV` / `VITE_APP_ENV` | 典型用途 |
| --- | --- | --- | --- |
| development | 开发 | `development` | 本地开发（默认） |
| test | 测试 | `test` | 自动化测试 / 联调隔离库 |
| staging | 预生产 | `staging` | 预生产验收 |
| production | 线上 | `production` | 正式环境 |

## 文件约定

IDE 中呈现为「总表可展开」：

```text
.env                              # 总表（展开 ↓）
├── .env.development              # 开发
├── .env.test                     # 测试
├── .env.staging                  # 预生产
└── .env.production               # 线上

frontend/.env                     # 前端总表（展开 ↓）
├── .env.development
├── .env.test
├── .env.staging
└── .env.production

config/backend.env                # 后端总表（展开 ↓）
├── backend.env.development
├── backend.env.test
├── backend.env.staging
└── backend.env.production

config/deploy.env                 # 部署总表（展开 ↓）
├── deploy.env.staging            # 预生产
└── deploy.env.production         # 线上
```

| 文件 | 用途 | 是否入库 |
| --- | --- | --- |
| `.env` | 根目录变量总表 | 是 |
| `.env.<env>` | 根目录分环境 | 是 |
| `*.local` / `.env.<env>.local` | 本机密钥覆盖 | 否 |
| `frontend/.env` | Vite `VITE_*` 总表 | 是 |
| `frontend/.env.<env>` | 前端分环境 | 是 |
| `config/backend.env` | 后端变量总表 | 是 |
| `config/backend.env.<env>` | 后端分环境 | 是 |
| `config/deploy.env` | Compose/部署总表 | 是 |
| `config/deploy.env.staging` / `deploy.env.production` | 部署分环境 | 是 |
| `config/desktop.env` | 桌面目标（Tauri/Electron） | 按目标生成 |
| `frontend/.env.micro` | 微前端 Host | 按目标生成 |

`.gitignore` 只忽略 `*.local` 覆盖文件。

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

仓内已带四套环境文件，一般直接：

```sh
pnpm install
pnpm dev
```

本机密钥覆盖示例：

```sh
# 写入后不会入库
echo 'MULTIENDSTACK_ADMIN_PASSWORD=你的强密码' >> .env.development.local
```

预生产构建：

```sh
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

桌面、微前端额外变量见对应 env 文件与 [quick-start.md](quick-start.md)。
