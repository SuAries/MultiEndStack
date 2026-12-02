# SQLite 数据库设计与迁移

本后端当前只支持 SQLite。默认独立文件为 backend/data/multiendstack-go.sqlite；打包启动器默认项目 data/multiendstack-go.sqlite。MULTIENDSTACK_DB_URL 优先于 MULTIENDSTACK_DB_FILE，仅接受 SQLite 地址。设置绝对路径可避免工作目录变化引入另一份新库。数据库、密码和会话不得放进静态目录或构建产物。

结构位于 backend/internal/store/schema.sql，当前 schema_version=1。SQLite 启用外键、WAL 与忙等待；写事务串行执行，每个请求重新读取用户/角色/权限并只写回变化行。

| 表 | 关键用途 |
| --- | --- |
| os_user | 唯一账号、PBKDF2-SHA256 哈希、启用状态、auth_version |
| os_role / os_permission | 唯一角色与权限目录 |
| os_user_role / os_role_permission | 联合主键、外键、多对多授权 |
| os_menu | 唯一路径、自引用父级、权限和页面组件白名单 |
| os_page_setting | 用户级主题与布局配置，随用户删除 |
| os_audit | 操作账号、动作、目标和时间，无密码 |
| os_session | HttpOnly 会话、CSRF、认证版本与到期时间 |
| os_login_attempt | 按地址/账号哈希的持久化限流 |
| os_security_lock / os_sequence / os_schema_version | 事务协调、业务 ID 序列和结构版本 |

口令使用随机 256 位 salt、600000 次 PBKDF2-HMAC-SHA256、256 位派生密钥，恒定时间比较。Node/Go/Python 的版本 1 关系结构与口令格式相同，可停止服务后在验证过的数据库副本上切换运行时。Java 的 BCrypt/数据库结构不同，不能直接打开 Java 数据库文件。

已有账号与菜单不会因重启重建。后续结构变更应新增编号迁移、事务执行并更新版本，先在独立备份副本上验证。当前代码拒绝未知结构版本。不要修改已经使用的结构而省略迁移，也不要将备份恢复等同于结构回滚。

PostgreSQL/MySQL 驱动、SQL/锁语义及数据迁移尚未实现，相关 URL 会明确拒绝。未来需要原生驱动适配和真实登录、CRUD、权限、重启与备份恢复验收，不能只替换数据库 URL。当前串行 SQLite 实现面向小型管理服务，未宣称多节点高吞吐部署能力。见 [备份恢复](backup-restore.md)。
