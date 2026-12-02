# 数据库设计与迁移

## 关系结构

```mermaid
erDiagram
  os_user ||--o{ os_user_role : has
  os_role ||--o{ os_user_role : assigned
  os_role ||--o{ os_role_permission : grants
  os_permission ||--o{ os_role_permission : contains
  os_user ||--o| os_page_setting : personalizes
  os_menu ||--o{ os_menu : parent
  OS_SESSION ||--o{ OS_SESSION_ATTRIBUTES : stores
```

| 表 | 关键字段与约束 |
| --- | --- |
| `os_user` | 自增 `id`；唯一账号 `username`；姓名、邮箱、BCrypt 密码哈希；启用状态；认证版本；创建时间 |
| `os_role` | 自增 `id`；唯一角色标识 `code`；名称；内置保护标记 |
| `os_permission` | 权限字符串主键 `code`；名称；分组 |
| `os_user_role` | `user_id + role_id` 联合主键，双外键 |
| `os_role_permission` | `role_id + permission_code` 联合主键，双外键 |
| `os_menu` | 自增 `id`；唯一 `path`；自引用 `parent_id`；标题、图标、权限、排序、导航可见性、白名单页面键 |
| `os_page_setting` | 用户 ID 主键兼外键；主题、主题色、布局、页签、密度 |
| `os_audit` | 自增 `id`；执行账号、动作、目标、时间，不保存凭据 |
| `OS_SESSION` | Spring Session JDBC 会话；唯一会话 ID、创建/访问/到期时间及到期索引 |
| `OS_SESSION_ATTRIBUTES` | 会话外键与属性名联合主键；序列化属性，随会话级联删除 |
| `os_login_attempt` | 客户端地址与账号的 SHA-256 主键；尝试次数与时间窗 |
| `os_security_lock` | 两个固定锁行；分别串行化首次初始化和登录次数预留 |

账号、角色与权限关联使用外键维护完整性。删除账号会级联移除角色关联和个人设置；已分配的角色在业务层禁止直接删除。父菜单有子级时禁止删除。密码哈希和认证版本不出现在账号查询 DTO 中。

## 迁移

`backend/src/main/resources/db/changelog.xml` 使用 Liquibase 声明表、唯一键、复合主键和外键。Spring Boot 启动时执行未应用的变更；Liquibase 自身的变更记录和锁表用于跟踪与并发控制。迁移已执行后不要直接改写已有 changeSet，应追加新 changeSet。

角色和权限目录、首个管理员及初始菜单由事务性初始化器创建。已有账号不会因重启被重建或改密，已配置菜单不会被启动逻辑覆盖。新增已登记权限会同步到内置管理员角色。

`001-admin-schema` 保留原来的八张业务表，新增 `002-shared-security` 提供四张共享安全表，已有数据库可直接追加迁移。会话二进制字段分别使用 H2 BLOB、PostgreSQL BYTEA 和 MySQL LONGBLOB。不要手动创建或修改会话属性内容；只让受信任的应用访问这些表。

初始 changeSet 提供结构回滚定义，但结构回滚会删除对应业务表，不能代替数据备份。升级前备份数据库，在独立副本测试迁移与恢复；正式回滚优先使用已验证的备份和对应应用版本，见 [部署说明](deployment.md)。

## H2 本地文件库

默认 URL 为 `jdbc:h2:file:./data/multiendstack;DB_CLOSE_ON_EXIT=FALSE`，相对 Java 工作目录保存。适合单进程本地开发。不要让两个 Java 进程同时占用同一 H2 文件，也不要将它当作多实例共享数据库。备份文件前先停止该 Java 进程。

可指定绝对路径：

```sh
export MULTIENDSTACK_DB_URL='jdbc:h2:file:/absolute/path/multiendstack-data/multiendstack;DB_CLOSE_ON_EXIT=FALSE'
```

## MySQL

在自己的服务器或数据库容器中创建独立数据库和专用应用账号。例如由数据库管理员执行：

```sql
CREATE DATABASE multiendstack CHARACTER SET utf8mb4;
CREATE USER 'multiendstack'@'localhost' IDENTIFIED BY '替换为自己的数据库密码';
GRANT ALL PRIVILEGES ON multiendstack.* TO 'multiendstack'@'localhost';
```

示例授权限定于单个数据库，包含首次迁移所需建表权限。正式环境可使用单独迁移账号，将应用运行账号收紧到业务读写权限。远程连接时按实际应用地址设置账号 host 条件，不要直接向公网开放数据库。

```sh
export MULTIENDSTACK_DB_URL='jdbc:mysql://db.internal:3306/multiendstack?sslMode=VERIFY_IDENTITY&serverTimezone=UTC'
export MULTIENDSTACK_DB_USERNAME='multiendstack'
export MULTIENDSTACK_DB_PASSWORD='替换为自己的数据库密码'
```

连接本地无 TLS 的临时开发实例时，可显式使用开发专用 URL 参数；远程部署应配置可信证书并按数据库驱动要求校验服务身份。项目已包含 MySQL JDBC 驱动，无需在前端安装数据库包。

## PostgreSQL

由数据库管理员创建专用角色和数据库：

```sql
CREATE USER multiendstack WITH PASSWORD '替换为自己的数据库密码';
CREATE DATABASE multiendstack OWNER multiendstack;
```

```sh
export MULTIENDSTACK_DB_URL='jdbc:postgresql://127.0.0.1:5432/multiendstack'
export MULTIENDSTACK_DB_USERNAME='multiendstack'
export MULTIENDSTACK_DB_PASSWORD='替换为自己的数据库密码'
```

远程生产连接可按服务器证书配置 `sslmode=verify-full` 与信任根证书。项目已包含 PostgreSQL JDBC 驱动。

如果本机 Java 设置了全局 SOCKS 代理，请将回环地址排除在代理之外，或使用已排除的本地主机名，避免数据库连接被错误交给代理。不要为修复本地连接而关闭生产网络或 TLS 防护。

## 数据迁移到另一种引擎

切换 JDBC URL 只会选择另一份数据库，不会自动搬运旧数据。先备份原库，在新库执行结构迁移，再通过经过校验的导入流程迁移账号、角色、关联和配置，核对主键、序列、数量与登录权限后再切换应用。不要直接把 H2 文件复制成 MySQL/PostgreSQL 数据目录。

## 在管理后台切换连接

Java 后端启动后，拥有数据库配置权限的管理员可打开「数据库配置」，填写目标 PostgreSQL 或 MySQL 的主机、端口、库名、应用账号和 TLS 设置。目标库需要提前创建，应用账号需要 MultiEndStack 表的迁移和读写权限。

- 「测试连接」核验当前表单，不改变后端正在使用的数据库。
- 「保存并切换」先在目标库执行迁移，再自动重启后端。应用就绪后用目标库的 MultiEndStack 管理员账号重新登录。数据库里的账号、菜单和业务数据各自保留。
- 切换失败时保留原来的连接。成功后从服务端配置文件恢复连接。默认文件为 `./data/database-connections.json`，可用 `MULTIENDSTACK_DB_CONFIG_FILE` 指定持久化文件路径。该文件包含连接凭据，应放在应用私有目录。
