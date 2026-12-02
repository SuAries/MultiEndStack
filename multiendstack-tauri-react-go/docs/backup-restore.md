# SQLite 备份与恢复

固定绝对 MULTIENDSTACK_DB_FILE，记录 schema_version、产物版本和 multiendstack-build.json。数据库含密码哈希、会话凭据和审计，备份也应放在私有目录并限制权限，不得进入静态目录。

1. 停止所有写入实例，保留当前数据库作为独立恢复点。优先用 SQLite backup API 或 `sqlite3 /private/app.sqlite '.backup /private/backup/app.sqlite'` 创建一致副本。
2. 对副本运行 `PRAGMA integrity_check; PRAGMA foreign_key_check;`。若直接复制文件，应停止服务并完整保留主库及仍存在的 -wal/-shm；不能只复制运行中主库。
3. 恢复前保留当前库，放入已验证副本并设受限权限，启动匹配结构版本的后端。确认健康、登录、账号角色、菜单、设置和计数。
4. 会话与限流包含在备份中。若需强制所有人重登，在离线受控事务中清空 os_session。绝不将正式库用于测试。
5. 升级先在副本执行编号迁移、验证关联与权限，再切换；回滚同时恢复匹配旧产物与数据库版本。

Node/Go/Python 版本 1 使用同一关系结构与 PBKDF2 格式；切换前复制备份并只启动一个新运行时验证。Java BCrypt 库、PostgreSQL/MySQL 的适配和导入尚未实现，不可改文件扩展名或只改 URL 当作迁移。
