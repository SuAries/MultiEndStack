# MultiEndStack

一体式多端管理后台工程套件：每个 `multiendstack-*` 目录都是 **前端 + 后端 + 配置 + 文档** 齐套、可独立安装运行的完整应用。

## 克隆（选一个组合，只拉那一个）

**不要** `git clone` 后把 50 个组合全拉下来当日常开工方式。选定目录名后，用下面任一方式**只克隆该组合**。

### 方式一：git sparse-checkout（推荐，保留 Git）

```sh
# 将 multiendstack-electron-react-django 换成你选的组合目录名
git clone --filter=blob:none --sparse https://github.com/SuAries/MultiEndStack.git
cd MultiEndStack
git sparse-checkout set multiendstack-electron-react-django
cd multiendstack-electron-react-django
```

### 方式二：degit（只取源码，无 Git 历史）

```sh
npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-django multiendstack-electron-react-django
cd multiendstack-electron-react-django
```

### 克隆后启动

环境：Node.js **22.13+**（Java 组合另需 JDK 17+），推荐 pnpm。

```sh
cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development
pnpm install
pnpm dev
```

目录命名：`multiendstack-{target}-{frontend}-{backend}`

| 维度 | 可选值 |
| --- | --- |
| target | `web` / `tauri` / `electron` / `micro-host` / `micro-child` |
| frontend | `vue` / `react` |
| backend | `java` / `node` / `go` / `python` / `django` |

默认 UI：Vue → Element Plus；React → Ant Design。可在组合目录内 `node scripts/set-ui.mjs --ui naive` 更换。

## 组合一览（共 50）

把上一节命令里的目录名换成下表任意一行即可。

### web

| 目录 | 组合 |
| --- | --- |
| `multiendstack-web-vue-java` | web + vue + java |
| `multiendstack-web-vue-node` | web + vue + node |
| `multiendstack-web-vue-go` | web + vue + go |
| `multiendstack-web-vue-python` | web + vue + python |
| `multiendstack-web-vue-django` | web + vue + django |
| `multiendstack-web-react-java` | web + react + java |
| `multiendstack-web-react-node` | web + react + node |
| `multiendstack-web-react-go` | web + react + go |
| `multiendstack-web-react-python` | web + react + python |
| `multiendstack-web-react-django` | web + react + django |

### tauri

| 目录 | 组合 |
| --- | --- |
| `multiendstack-tauri-vue-java` | tauri + vue + java |
| `multiendstack-tauri-vue-node` | tauri + vue + node |
| `multiendstack-tauri-vue-go` | tauri + vue + go |
| `multiendstack-tauri-vue-python` | tauri + vue + python |
| `multiendstack-tauri-vue-django` | tauri + vue + django |
| `multiendstack-tauri-react-java` | tauri + react + java |
| `multiendstack-tauri-react-node` | tauri + react + node |
| `multiendstack-tauri-react-go` | tauri + react + go |
| `multiendstack-tauri-react-python` | tauri + react + python |
| `multiendstack-tauri-react-django` | tauri + react + django |

### electron

| 目录 | 组合 |
| --- | --- |
| `multiendstack-electron-vue-java` | electron + vue + java |
| `multiendstack-electron-vue-node` | electron + vue + node |
| `multiendstack-electron-vue-go` | electron + vue + go |
| `multiendstack-electron-vue-python` | electron + vue + python |
| `multiendstack-electron-vue-django` | electron + vue + django |
| `multiendstack-electron-react-java` | electron + react + java |
| `multiendstack-electron-react-node` | electron + react + node |
| `multiendstack-electron-react-go` | electron + react + go |
| `multiendstack-electron-react-python` | electron + react + python |
| `multiendstack-electron-react-django` | electron + react + django |

### micro-host

| 目录 | 组合 |
| --- | --- |
| `multiendstack-micro-host-vue-java` | micro-host + vue + java |
| `multiendstack-micro-host-vue-node` | micro-host + vue + node |
| `multiendstack-micro-host-vue-go` | micro-host + vue + go |
| `multiendstack-micro-host-vue-python` | micro-host + vue + python |
| `multiendstack-micro-host-vue-django` | micro-host + vue + django |
| `multiendstack-micro-host-react-java` | micro-host + react + java |
| `multiendstack-micro-host-react-node` | micro-host + react + node |
| `multiendstack-micro-host-react-go` | micro-host + react + go |
| `multiendstack-micro-host-react-python` | micro-host + react + python |
| `multiendstack-micro-host-react-django` | micro-host + react + django |

### micro-child

| 目录 | 组合 |
| --- | --- |
| `multiendstack-micro-child-vue-java` | micro-child + vue + java |
| `multiendstack-micro-child-vue-node` | micro-child + vue + node |
| `multiendstack-micro-child-vue-go` | micro-child + vue + go |
| `multiendstack-micro-child-vue-python` | micro-child + vue + python |
| `multiendstack-micro-child-vue-django` | micro-child + vue + django |
| `multiendstack-micro-child-react-java` | micro-child + react + java |
| `multiendstack-micro-child-react-node` | micro-child + react + node |
| `multiendstack-micro-child-react-go` | micro-child + react + go |
| `multiendstack-micro-child-react-python` | micro-child + react + python |
| `multiendstack-micro-child-react-django` | micro-child + react + django |

## 说明

- 本仓库是**聚合托管**：便于浏览与对比；日常开工请用「克隆」一节只取一份。
- 每个组合目录内的 `README.md` 也写有针对该组合的完整克隆与启动说明。
- 由维护者仓 `pnpm sync:apps:push` 同步生成；业务真源在维护者仓 `shared/`。
