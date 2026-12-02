# multiendstack-micro-child-react-go — go 后端说明

运行时：Go 1.26+。首次构建会下载 go.mod/go.sum 固定的纯 Go SQLite 驱动。

独立启动后端（在 `backend/`）：

```sh
go run ./cmd/server
```

本地开发默认库：`backend/data/multiendstack-go.sqlite`。生产请设置绝对路径 `MULTIENDSTACK_DB_FILE`。

构建产物参考：`dist/backend/server`。根目录执行 `pnpm build`（经 `scripts/with-env.mjs`）；后端独立构建在 `backend/` 执行 `mkdir -p dist && go build -trimpath -o dist/server ./cmd/server`。

更多见 [快速开始](quick-start.md)、[数据库](database.md)、[部署](deployment.md)。
