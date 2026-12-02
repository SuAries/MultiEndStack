# multiendstack-micro-child-react-python — python 后端说明

运行时：Python 3.12+（包含 sqlite3）。后端以本仓清单为准。

独立启动后端（在 `backend/`）：

```sh
python3 server.py
```

本地开发默认库：`backend/data/multiendstack-python.sqlite`。生产请设置绝对路径 `MULTIENDSTACK_DB_FILE`。

构建产物参考：`dist/backend/server.py`。根目录执行 `pnpm build`（经 `scripts/with-env.mjs`）；后端独立构建在 `backend/` 执行 `python3 build.py`。

更多见 [快速开始](quick-start.md)、[数据库](database.md)、[部署](deployment.md)。
