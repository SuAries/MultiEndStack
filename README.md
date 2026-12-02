# MultiEndStack

一体式多端管理后台工程套件：每个 `multiendstack-*` 目录都是 **前端 + 后端 + 配置 + 文档** 齐套、可独立安装运行的完整应用。

## 怎么用（选一个组合，只下载那一个）

**不要** `git clone` 整仓。选定组合后，用 `degit` **只拉取该目录**：

```sh
# 示例：Electron + React + Django
npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-django multiendstack-electron-react-django
cd multiendstack-electron-react-django

cp .env.development.example .env.development
cp config/backend.env.development.example config/backend.env.development
cp frontend/.env.development.example frontend/.env.development
pnpm install
pnpm dev
```

把路径里的组合名换成下表任意一行即可。环境：Node.js **22.13+**（Java 组合另需 JDK 17+），推荐 pnpm。

目录命名：`multiendstack-{target}-{frontend}-{backend}`

| 维度 | 可选值 |
| --- | --- |
| target | `web` / `tauri` / `electron` / `micro-host` / `micro-child` |
| frontend | `vue` / `react` |
| backend | `java` / `node` / `go` / `python` / `django` |

默认 UI：Vue → Element Plus；React → Ant Design。可在组合目录内 `node scripts/set-ui.mjs --ui naive` 更换。

## 组合一览（共 50）

### web

| 目录 | 组合 | 只下载这一份 |
| --- | --- | --- |
| `multiendstack-web-vue-java` | web + vue + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-vue-java multiendstack-web-vue-java` |
| `multiendstack-web-vue-node` | web + vue + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-vue-node multiendstack-web-vue-node` |
| `multiendstack-web-vue-go` | web + vue + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-vue-go multiendstack-web-vue-go` |
| `multiendstack-web-vue-python` | web + vue + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-vue-python multiendstack-web-vue-python` |
| `multiendstack-web-vue-django` | web + vue + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-vue-django multiendstack-web-vue-django` |
| `multiendstack-web-react-java` | web + react + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-react-java multiendstack-web-react-java` |
| `multiendstack-web-react-node` | web + react + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-react-node multiendstack-web-react-node` |
| `multiendstack-web-react-go` | web + react + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-react-go multiendstack-web-react-go` |
| `multiendstack-web-react-python` | web + react + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-react-python multiendstack-web-react-python` |
| `multiendstack-web-react-django` | web + react + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-web-react-django multiendstack-web-react-django` |

### tauri

| 目录 | 组合 | 只下载这一份 |
| --- | --- | --- |
| `multiendstack-tauri-vue-java` | tauri + vue + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-vue-java multiendstack-tauri-vue-java` |
| `multiendstack-tauri-vue-node` | tauri + vue + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-vue-node multiendstack-tauri-vue-node` |
| `multiendstack-tauri-vue-go` | tauri + vue + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-vue-go multiendstack-tauri-vue-go` |
| `multiendstack-tauri-vue-python` | tauri + vue + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-vue-python multiendstack-tauri-vue-python` |
| `multiendstack-tauri-vue-django` | tauri + vue + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-vue-django multiendstack-tauri-vue-django` |
| `multiendstack-tauri-react-java` | tauri + react + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-react-java multiendstack-tauri-react-java` |
| `multiendstack-tauri-react-node` | tauri + react + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-react-node multiendstack-tauri-react-node` |
| `multiendstack-tauri-react-go` | tauri + react + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-react-go multiendstack-tauri-react-go` |
| `multiendstack-tauri-react-python` | tauri + react + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-react-python multiendstack-tauri-react-python` |
| `multiendstack-tauri-react-django` | tauri + react + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-tauri-react-django multiendstack-tauri-react-django` |

### electron

| 目录 | 组合 | 只下载这一份 |
| --- | --- | --- |
| `multiendstack-electron-vue-java` | electron + vue + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-vue-java multiendstack-electron-vue-java` |
| `multiendstack-electron-vue-node` | electron + vue + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-vue-node multiendstack-electron-vue-node` |
| `multiendstack-electron-vue-go` | electron + vue + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-vue-go multiendstack-electron-vue-go` |
| `multiendstack-electron-vue-python` | electron + vue + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-vue-python multiendstack-electron-vue-python` |
| `multiendstack-electron-vue-django` | electron + vue + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-vue-django multiendstack-electron-vue-django` |
| `multiendstack-electron-react-java` | electron + react + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-java multiendstack-electron-react-java` |
| `multiendstack-electron-react-node` | electron + react + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-node multiendstack-electron-react-node` |
| `multiendstack-electron-react-go` | electron + react + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-go multiendstack-electron-react-go` |
| `multiendstack-electron-react-python` | electron + react + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-python multiendstack-electron-react-python` |
| `multiendstack-electron-react-django` | electron + react + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-electron-react-django multiendstack-electron-react-django` |

### micro-host

| 目录 | 组合 | 只下载这一份 |
| --- | --- | --- |
| `multiendstack-micro-host-vue-java` | micro-host + vue + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-vue-java multiendstack-micro-host-vue-java` |
| `multiendstack-micro-host-vue-node` | micro-host + vue + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-vue-node multiendstack-micro-host-vue-node` |
| `multiendstack-micro-host-vue-go` | micro-host + vue + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-vue-go multiendstack-micro-host-vue-go` |
| `multiendstack-micro-host-vue-python` | micro-host + vue + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-vue-python multiendstack-micro-host-vue-python` |
| `multiendstack-micro-host-vue-django` | micro-host + vue + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-vue-django multiendstack-micro-host-vue-django` |
| `multiendstack-micro-host-react-java` | micro-host + react + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-react-java multiendstack-micro-host-react-java` |
| `multiendstack-micro-host-react-node` | micro-host + react + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-react-node multiendstack-micro-host-react-node` |
| `multiendstack-micro-host-react-go` | micro-host + react + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-react-go multiendstack-micro-host-react-go` |
| `multiendstack-micro-host-react-python` | micro-host + react + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-react-python multiendstack-micro-host-react-python` |
| `multiendstack-micro-host-react-django` | micro-host + react + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-host-react-django multiendstack-micro-host-react-django` |

### micro-child

| 目录 | 组合 | 只下载这一份 |
| --- | --- | --- |
| `multiendstack-micro-child-vue-java` | micro-child + vue + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-vue-java multiendstack-micro-child-vue-java` |
| `multiendstack-micro-child-vue-node` | micro-child + vue + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-vue-node multiendstack-micro-child-vue-node` |
| `multiendstack-micro-child-vue-go` | micro-child + vue + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-vue-go multiendstack-micro-child-vue-go` |
| `multiendstack-micro-child-vue-python` | micro-child + vue + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-vue-python multiendstack-micro-child-vue-python` |
| `multiendstack-micro-child-vue-django` | micro-child + vue + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-vue-django multiendstack-micro-child-vue-django` |
| `multiendstack-micro-child-react-java` | micro-child + react + java | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-react-java multiendstack-micro-child-react-java` |
| `multiendstack-micro-child-react-node` | micro-child + react + node | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-react-node multiendstack-micro-child-react-node` |
| `multiendstack-micro-child-react-go` | micro-child + react + go | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-react-go multiendstack-micro-child-react-go` |
| `multiendstack-micro-child-react-python` | micro-child + react + python | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-react-python multiendstack-micro-child-react-python` |
| `multiendstack-micro-child-react-django` | micro-child + react + django | `npx --yes degit SuAries/MultiEndStack/multiendstack-micro-child-react-django multiendstack-micro-child-react-django` |

## 说明

- 本仓库是**聚合托管**：便于浏览与对比全部组合；日常开工请用上面的 `degit` 只取一份。
- 由维护者仓 `pnpm sync:apps:push` 同步生成；业务真源在维护者仓 `shared/`。
