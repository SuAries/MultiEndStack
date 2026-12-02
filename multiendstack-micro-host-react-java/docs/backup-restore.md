# 数据库备份与恢复演练

备份包含账号密码哈希、权限和审计数据，保存目录应限制访问，并根据实际部署选择加密与离线存放方式。这里的恢复流程使用全新数据库，不覆盖已有业务表。

## PostgreSQL / MySQL 容器

本工具针对 [完整容器部署](containers.md) 中的 `db` 服务；外部数据库应使用其管理员提供的原生备份工具。备份前记录版本和 `dist/multiendstack-build.json`，暂停写入及迁移，并停止所选项目的 app、edge。保留 db 运行：

```sh
docker compose --project-name my-admin --env-file config/deploy.env \
  -f deploy/compose.app.yml -f deploy/compose.postgres.yml stop edge app
node deploy/database-backup.mjs backup --engine postgresql \
  --project my-admin --file backups/multiendstack-2026-11-13.dump
```

工具显式要求项目名；app 或 edge 仍运行时拒绝操作。PostgreSQL 使用 `pg_dump` 自定义格式；MySQL 使用事务一致性导出，并包括触发器、事件和例程。备份及旁边的 `.json` 清单记录时间、引擎、大小和 SHA-256，文件权限为 0600；同名备份不会被覆盖。

备份后可用相同 Compose 参数 `up -d --wait` 恢复源服务。

### 向全新项目恢复

1. 使用相同数据库主版本与匹配的应用产物，准备一个新项目名，例如 `my-admin-restore`。保持数据库名与用户名一致，HTTPS 端口使用未占用值。
2. 使用相同两个 Compose 文件和新项目名，执行 `up -d --wait db`，仅创建新的空数据库卷。
3. 把备份和配套 `.json` 文件放在可读位置，执行：

```sh
node deploy/database-backup.mjs restore --engine postgresql \
  --project my-admin-restore --file backups/multiendstack-2026-11-13.dump
```

4. 用新项目名启动完整服务：`up -d --no-build --wait`。
5. 用备份中的原密码登录，核对用户、角色关联、权限、菜单、个人设置与审计，并实际执行一次允许的写操作和一次应被拒绝的越权操作。

恢复先验证备份引擎、大小和哈希，再检查目标数据库为空。任何已有表都会使恢复停止，工具不会自动删除已有表或业务数据。原生导入成功后会清除恢复副本的 `OS_SESSION`，关联会话属性随之外键级联删除，旧 Cookie 不能登录恢复后的环境；账号、密码哈希、权限和限流记录保留。PostgreSQL 恢复遇错立即停止并回滚该次导入事务；MySQL 如中途失败，保留现场用于诊断，重新演练应创建另一个空卷。

MySQL 使用 `--engine mysql`、`compose.mysql.yml` 和 `.sql` 备份名，其余流程相同。初始管理员变量不会替换备份中已有的密码。

## 本地 H2 文件库

1. 完整停止 Java 进程，确认文件不再被应用占用；不要复制运行中的 `.mv.db`。
2. 将 `backend/data/multiendstack.mv.db` 和与当前运行配置相关的文件复制到独立备份目录，记录文件 SHA-256、应用版本和 H2 驱动版本。不要省略 `dist/multiendstack-build.json`。
3. 恢复时先创建独立目录，将备份复制到尚不存在的目标文件。不要覆盖正在使用或已有数据的库。
4. 设置新的绝对连接地址，例如 `jdbc:h2:file:/absolute/recovery/multiendstack;DB_CLOSE_ON_EXIT=FALSE`。启动前检查复制文件 SHA-256 与备份一致。
5. 用备份中的原账号密码登录，执行与上面相同的数据和权限检查，再决定是否替换业务环境。

默认 H2 开发配置使用内存会话，无旧会话可恢复。如果显式选择了 JDBC 会话，在恢复副本离线且写入被暂停时，用 H2 管理工具执行 `DELETE FROM OS_SESSION` 再启动应用，避免恢复历史登录；这不修改业务账号或密码。

PowerShell 可用 `Get-FileHash -Algorithm SHA256`，macOS/Linux 可用 `shasum -a 256`。文件数据库和逻辑备份均不应跨不兼容数据库版本直接恢复。

## MultiEndStack 源码仓库中的自动演练

以下命令只在 MultiEndStack 框架源码仓库运行。先构建两个示例的嵌入式 JAR，然后执行：

```sh
node scripts/verify-backup-h2.mjs
node scripts/verify-containers.mjs
```

演练在独立临时文件、容器、网络和数据卷中完成：先写入真实业务记录，备份后再修改源库，向新库恢复，并比对业务表及迁移表的内容哈希。它还检查损坏备份拒绝、非空目标保护、原密码/RBAC 和恢复后的新增写入。结束时只移除自己创建的容器和卷，备份、日志和报告保留在打印的临时目录。
