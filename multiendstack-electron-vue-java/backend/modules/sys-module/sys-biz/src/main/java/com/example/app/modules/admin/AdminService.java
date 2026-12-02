package com.example.app.modules.admin;

import static com.example.app.modules.admin.AdminModels.*;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminService implements UserDetailsService {

  private final JdbcTemplate db;
  private final PasswordEncoder encoder;
  private final ObjectMapper json;
  private final Set<String> trustedExternalOrigins;
  private final String sessionStore;
  private final String datasourceUrl;
  private final boolean observabilityEnabled;
  private final boolean notificationsEnabled;
  private final boolean microRegistryEnabled;
  private final boolean desktopDiagEnabled;
  private final boolean aiStudioEnabled;
  private final boolean pluginsEnabled;
  private final boolean webhooksEnabled;
  private final boolean messageChannelEnabled;
  private final boolean ssoEnabled;
  private final boolean copilotEnabled;

  private static final List<AiToolView> AI_STUDIO_TOOLS = List.of(
    new AiToolView(
      "list_recent_audit",
      "查询近期管理审计记录（只读）",
      "{\"type\":\"object\",\"properties\":{\"limit\":{\"type\":\"integer\",\"minimum\":1,\"maximum\":30}},\"required\":[]}"
    ),
    new AiToolView(
      "get_dashboard_counts",
      "读取工作台统计数字（用户/角色/菜单数量）",
      "{\"type\":\"object\",\"properties\":{},\"required\":[]}"
    )
  );

  public static final List<PermissionView> PERMISSIONS = List.of(
    new PermissionView("dashboard:read", "查看工作台", "工作台"),
    new PermissionView("users:read", "查看用户", "用户管理"),
    new PermissionView("users:write", "新增与编辑用户", "用户管理"),
    new PermissionView("users:delete", "删除用户", "用户管理"),
    new PermissionView("roles:read", "查看角色权限", "角色权限"),
    new PermissionView("roles:write", "配置角色权限", "角色权限"),
    new PermissionView("roles:delete", "删除角色", "角色权限"),
    new PermissionView("menus:read", "查看路由与菜单", "路由菜单"),
    new PermissionView("menus:write", "配置路由与菜单", "路由菜单"),
    new PermissionView("menus:delete", "删除路由与菜单", "路由菜单"),
    new PermissionView("audit:read", "查看操作记录", "操作审计"),
    new PermissionView("sessions:read", "查看在线会话", "可观测"),
    new PermissionView("sessions:write", "强制下线会话", "可观测"),
    new PermissionView("departments:read", "查看部门", "部门管理"),
    new PermissionView("departments:write", "配置部门", "部门管理"),
    new PermissionView("departments:delete", "删除部门", "部门管理"),
    new PermissionView("database:manage", "配置数据库连接", "数据库配置"),
    new PermissionView("ai:read", "查看 AI 接口", "AI 接口"),
    new PermissionView("ai:write", "配置 AI 接口", "AI 接口")
  );
  private static final Set<String> PERMISSION_CODES = new HashSet<>(
    PERMISSIONS.stream().map(PermissionView::code).toList()
  );
  private static final Pattern PHONE_PATTERN = Pattern.compile("^[0-9+(). -]*$");
  private static final Pattern AVATAR_PATTERN = Pattern.compile("^avatar-(?:[1-9]|1[0-2])$");
  private static final Pattern ROUTE_NAME_PATTERN = Pattern.compile("^[A-Za-z][A-Za-z0-9_-]{0,63}$");
  private static final Set<String> GENDERS = Set.of("unknown", "male", "female");
  private static final Set<String> MENU_TYPES = Set.of(
    "directory",
    "page",
    "iframe",
    "external",
    "button"
  );
  private static final Set<String> RESERVED_ROUTE_NAMES = Set.of(
    "login",
    "profile",
    "root",
    "forbidden",
    "not-found"
  );
  public static final Set<String> PAGE_KEYS = Set.of(
    "dashboard",
    "users",
    "roles",
    "menus",
    "departments",
    "database-settings",
    "settings",
    "profile",
    "ai-settings",
    "ai-chat",
    "observability",
    "micro-registry",
    "desktop-diag",
    "ai-studio",
    "plugins",
    "webhooks",
    "message-channels",
    "generic"
  );
  public static final Set<String> ICONS = Set.of(
    "home",
    "users",
    "shield",
    "layers",
    "monitor",
    "settings",
    "file",
    "chart",
    "folder",
    "chat"
  );

  public AdminService(
    JdbcTemplate db,
    PasswordEncoder encoder,
    ObjectMapper json,
    @Value("${MULTIENDSTACK_TRUSTED_EXTERNAL_ORIGINS:}") String trustedOrigins,
    @Value("${multiendstack.session.store:memory}") String sessionStore,
    @Value("${spring.datasource.url:}") String datasourceUrl,
    @Value("${MULTIENDSTACK_FEATURE_OBSERVABILITY:false}") String observabilityFeature,
    @Value("${MULTIENDSTACK_FEATURE_MICRO_REGISTRY:false}") String microRegistryFeature,
    @Value("${MULTIENDSTACK_FEATURE_DESKTOP_DIAG:false}") String desktopDiagFeature,
    @Value("${MULTIENDSTACK_FEATURE_NOTIFICATIONS:false}") String notificationsFeature,
    @Value("${MULTIENDSTACK_FEATURE_AI_STUDIO:false}") String aiStudioFeature,
    @Value("${MULTIENDSTACK_FEATURE_PLUGINS:false}") String pluginsFeature,
    @Value("${MULTIENDSTACK_FEATURE_WEBHOOKS:false}") String webhooksFeature,
    @Value("${MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL:false}") String messageChannelFeature,
    @Value("${MULTIENDSTACK_FEATURE_SSO:false}") String ssoFeature,
    @Value("${MULTIENDSTACK_FEATURE_COPILOT:false}") String copilotFeature
  ) {
    this.db = db;
    this.encoder = encoder;
    this.json = json;
    this.trustedExternalOrigins = new HashSet<>(
      Arrays.stream(trustedOrigins.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList()
    );
    this.sessionStore = sessionStore == null || sessionStore.isBlank() ? "memory" : sessionStore.trim();
    this.datasourceUrl = datasourceUrl == null ? "" : datasourceUrl;
    this.observabilityEnabled = "true".equalsIgnoreCase(
      observabilityFeature == null ? "" : observabilityFeature.trim()
    );
    this.microRegistryEnabled = "true".equalsIgnoreCase(
      microRegistryFeature == null ? "" : microRegistryFeature.trim()
    );
    this.desktopDiagEnabled = "true".equalsIgnoreCase(
      desktopDiagFeature == null ? "" : desktopDiagFeature.trim()
    );
    this.notificationsEnabled = "true".equalsIgnoreCase(
      notificationsFeature == null ? "" : notificationsFeature.trim()
    );
    this.aiStudioEnabled = "true".equalsIgnoreCase(
      aiStudioFeature == null ? "" : aiStudioFeature.trim()
    );
    this.pluginsEnabled = "true".equalsIgnoreCase(pluginsFeature == null ? "" : pluginsFeature.trim());
    this.webhooksEnabled = "true".equalsIgnoreCase(
      webhooksFeature == null ? "" : webhooksFeature.trim()
    );
    this.messageChannelEnabled = "true".equalsIgnoreCase(
      messageChannelFeature == null ? "" : messageChannelFeature.trim()
    );
    this.ssoEnabled = "true".equalsIgnoreCase(ssoFeature == null ? "" : ssoFeature.trim());
    this.copilotEnabled = "true".equalsIgnoreCase(
      copilotFeature == null ? "" : copilotFeature.trim()
    );
  }

  private void requireAiStudioMutate() {
    if (!aiStudioEnabled) throw missing();
  }

  private long count(String sql, Object... args) {
    return Objects.requireNonNull(db.queryForObject(sql, Long.class, args));
  }

  private long insert(String sql, Object... args) {
    GeneratedKeyHolder key = new GeneratedKeyHolder();
    db.update(connection -> {
      PreparedStatement statement = connection.prepareStatement(sql, new String[] { "id" });
      for (int index = 0; index < args.length; index++) statement.setObject(index + 1, args[index]);
      return statement;
    }, key);
    return Objects.requireNonNull(key.getKey()).longValue();
  }

  private List<String> strings(String sql, Object... args) {
    return db.query(sql, (row, ignored) -> row.getString(1), args);
  }

  private static AdminException missing() {
    return new AdminException(404, "NOT_FOUND", "记录不存在");
  }

  private static AdminException invalid(String message) {
    return new AdminException(400, "VALIDATION", message);
  }

  private static AdminException denied() {
    return new AdminException(403, "FORBIDDEN", "不能授予超出自身范围的权限");
  }

  public Actor actor() {
    Object principal = SecurityContextHolder.getContext().getAuthentication().getPrincipal();
    if (!(principal instanceof Actor value)) throw new AdminException(
      401,
      "UNAUTHENTICATED",
      "请先登录"
    );
    return value;
  }

  public Optional<Actor> findActor(long id) {
    return db
      .query(
        "select * from os_user where id=? and enabled=true",
        (row, ignored) -> mapActor(row),
        id
      )
      .stream()
      .findFirst();
  }

  private Actor mapActor(ResultSet row) throws SQLException {
    long id = row.getLong("id");
    return new Actor(
      id,
      row.getString("username"),
      row.getString("display_name"),
      row.getString("email"),
      textOrEmpty(row, "phone"),
      textOrEmpty(row, "gender", "unknown"),
      row.getObject("dept_id", Long.class),
      textOrEmpty(row, "remark"),
      textOrEmpty(row, "avatar"),
      rolesOf(id),
      permissionsOf(id),
      row.getInt("auth_version")
    );
  }

  private static String textOrEmpty(ResultSet row, String column) throws SQLException {
    return textOrEmpty(row, column, "");
  }

  private static String textOrEmpty(ResultSet row, String column, String fallback)
    throws SQLException {
    String value = row.getString(column);
    return value == null ? fallback : value;
  }

  private List<String> rolesOf(long id) {
    return strings(
      "select r.code from os_role r join os_user_role ur on ur.role_id=r.id where ur.user_id=? and r.enabled=true order by r.code",
      id
    );
  }

  private List<String> permissionsOf(long id) {
    return strings(
      "select distinct rp.permission_code from os_role_permission rp join os_user_role ur on ur.role_id=rp.role_id join os_role r on r.id=ur.role_id where ur.user_id=? and r.enabled=true order by rp.permission_code",
      id
    );
  }

  private UserView mapUser(ResultSet row) throws SQLException {
    long id = row.getLong("id");
    return new UserView(
      id,
      row.getString("username"),
      row.getString("display_name"),
      row.getString("email"),
      row.getBoolean("enabled"),
      rolesOf(id),
      textOrEmpty(row, "phone"),
      textOrEmpty(row, "gender", "unknown"),
      row.getObject("dept_id", Long.class),
      textOrEmpty(row, "remark"),
      textOrEmpty(row, "avatar"),
      row.getString("created_at")
    );
  }

  private Map<String, Object> parseMeta(String raw) {
    if (raw == null || raw.isBlank()) return Map.of();
    try {
      return json.readValue(raw, new TypeReference<>() {});
    } catch (Exception error) {
      throw invalid("菜单元数据无效");
    }
  }

  private String writeMeta(Map<String, Object> meta) {
    try {
      return json.writeValueAsString(meta == null ? Map.of() : meta);
    } catch (Exception error) {
      throw invalid("菜单元数据无效");
    }
  }

  @Override
  public UserDetails loadUserByUsername(String username) {
    return db
      .query(
        "select * from os_user where username=?",
        (row, ignored) ->
          User.withUsername(row.getString("username"))
            .password(row.getString("password_hash"))
            .disabled(!row.getBoolean("enabled"))
            .authorities(permissionsOf(row.getLong("id")).toArray(String[]::new))
            .build(),
        username
      )
      .stream()
      .findFirst()
      .orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
  }

  public Optional<Actor> authenticate(String username, String password) {
    var candidates = db.query(
      "select id,password_hash from os_user where username=? and enabled=true",
      (row, ignored) -> Map.entry(row.getLong("id"), row.getString("password_hash")),
      username
    );
    // A valid fixed work-factor hash avoids making unknown accounts a cheap timing oracle.
    String hash = candidates.isEmpty()
      ? "$2a$12$P1arN6M6dNE0ybZYnBZwneGdTcMhYXFIq8ODuMN1YoEVUD.aS6OMq"
      : candidates.get(0).getValue();
    boolean matches;
    try {
      matches = encoder.matches(password, hash);
    } catch (IllegalArgumentException error) {
      matches = false;
    }
    return !matches || candidates.isEmpty()
      ? Optional.empty()
      : findActor(candidates.get(0).getKey());
  }

  private String passwordHash(String password) {
    if (
      password == null ||
      password.length() < 6 ||
      password.getBytes(StandardCharsets.UTF_8).length > 72
    ) throw invalid("密码至少 6 个字符，UTF-8 编码最多 72 字节");
    return encoder.encode(password);
  }

  @Transactional
  public void bootstrap(String username, String password) {
    db.queryForObject("SELECT id FROM os_security_lock WHERE id=1 FOR UPDATE", Integer.class);
    for (PermissionView permission : PERMISSIONS)
      if (
        count("select count(*) from os_permission where code=?", permission.code()) == 0
      ) db.update(
        "insert into os_permission(code,name,module) values(?,?,?)",
        permission.code(),
        permission.name(),
        permission.module()
      );
    if (count("select count(*) from os_role") == 0) {
      insert("insert into os_role(code,name,built_in) values(?,?,?)", "admin", "超级管理员", true);
      long editor = insert(
        "insert into os_role(code,name,built_in) values(?,?,?)",
        "editor",
        "编辑员",
        false
      );
      long viewer = insert(
        "insert into os_role(code,name,built_in) values(?,?,?)",
        "viewer",
        "只读用户",
        false
      );
      for (String permission : List.of("dashboard:read", "users:read", "users:write"))
        db.update(
          "insert into os_role_permission(role_id,permission_code) values(?,?)",
          editor,
          permission
        );
      for (String permission : List.of("dashboard:read", "users:read"))
        db.update(
          "insert into os_role_permission(role_id,permission_code) values(?,?)",
          viewer,
          permission
        );
    }
    long admin = Objects.requireNonNull(
      db.queryForObject("select id from os_role where code='admin'", Long.class)
    );
    for (PermissionView permission : PERMISSIONS)
      if (
        count(
          "select count(*) from os_role_permission where role_id=? and permission_code=?",
          admin,
          permission.code()
        ) == 0
      ) db.update(
        "insert into os_role_permission(role_id,permission_code) values(?,?)",
        admin,
        permission.code()
      );
    ensureSeedRolePermissions(
      "editor",
      List.of("dashboard:read", "users:read", "users:write")
    );
    ensureSeedRolePermissions("viewer", List.of("dashboard:read", "users:read"));
    if (count("select count(*) from os_user") == 0) {
      if (!username.matches("[a-zA-Z][a-zA-Z0-9_.-]{2,63}")) throw new IllegalStateException(
        "MULTIENDSTACK_ADMIN_USERNAME is invalid"
      );
      String bootstrapPassword = (password == null || password.isBlank()) ? "123456" : password;
      long user = insert(
        "insert into os_user(username,display_name,email,password_hash,enabled,auth_version,created_at,phone,gender,dept_id,remark,avatar) values(?,?,?,?,?,?,?,?,?,?,?,?)",
        username,
        "系统管理员",
        "admin@example.local",
        passwordHash(bootstrapPassword),
        true,
        1,
        Instant.now().toString(),
        "",
        "male",
        null,
        "",
        "avatar-1"
      );
      db.update("insert into os_user_role(user_id,role_id) values(?,?)", user, admin);
    }
    // Seed each default menu by path. Liquibase 003 may already insert departments,
    // so an empty-table check would skip dashboard/users/roles/menus entirely.
    menuSeed("/dashboard", "工作台", "home", "dashboard:read", 10, "dashboard");
    menuSeed("/system/users", "用户管理", "users", "users:read", 20, "users");
    menuSeed("/system/roles", "角色管理", "shield", "roles:read", 30, "roles");
    menuSeed("/system/menus", "菜单管理", "layers", "menus:read", 40, "menus");
    menuSeed("/system/departments", "部门管理", "folder", "departments:read", 45, "departments");
    menuSeed("/system/database", "数据库配置", "settings", "database:manage", 49, "database-settings");
    menuSeed("/settings", "页面设置", "monitor", null, 50, "settings");
    menuSeed("/ai/settings", "AI 接口设置", "settings", "ai:read", 55, "ai-settings");
    menuSeed("/ai/chat", "AI 对话", "chat", "ai:read", 54, "ai-chat");
    if (observabilityEnabled) {
      menuSeed("/observability", "可观测中心", "monitor", "audit:read", 48, "observability");
    }
    if (microRegistryEnabled) {
      menuSeed("/micro-registry", "微应用注册表", "layers", "menus:read", 46, "micro-registry");
    }
    if (desktopDiagEnabled) {
      menuSeed("/desktop-diag", "桌面自检", "monitor", "dashboard:read", 47, "desktop-diag");
    }
    if (aiStudioEnabled) {
      menuSeed("/ai/studio", "AI Studio", "settings", "ai:read", 56, "ai-studio");
    }
    if (pluginsEnabled) {
      menuSeed("/admin/plugins", "插件管理", "layers", "menus:read", 58, "plugins");
    }
    if (webhooksEnabled) {
      menuSeed("/admin/webhooks", "Webhook", "file", "audit:read", 59, "webhooks");
    }
    if (messageChannelEnabled) {
      menuSeed("/admin/message-channels", "消息通道", "layers", "menus:read", 60, "message-channels");
    }
    ensureRoleCreatedAt();
    ensureBootstrapAdminDepartment(username);
    migrateRoleMenusIfNeeded();
    grantAdminMenusForNewEntries();
  }

  /** Re-grant seed permissions for built-in sample roles after bootstrap edits. */
  private void ensureSeedRolePermissions(String code, List<String> permissions) {
    Long roleId = db
      .query(
        "select id from os_role where code=?",
        (row, ignored) -> row.getLong("id"),
        code
      )
      .stream()
      .findFirst()
      .orElse(null);
    if (roleId == null) return;
    for (String permission : permissions) {
      if (
        count(
          "select count(*) from os_role_permission where role_id=? and permission_code=?",
          roleId,
          permission
        ) ==
        0
      ) {
        db.update(
          "insert into os_role_permission(role_id,permission_code) values(?,?)",
          roleId,
          permission
        );
      }
    }
  }

  /** Attach the bootstrap admin to the first department when still unassigned. */
  private void ensureBootstrapAdminDepartment(String username) {
    Long deptId = db
      .query(
        "select id from os_department order by sort_order,id limit 1",
        (row, ignored) -> row.getLong("id")
      )
      .stream()
      .findFirst()
      .orElse(null);
    if (deptId == null) return;
    db.update(
      "update os_user set dept_id=? where username=? and dept_id is null",
      deptId,
      username
    );
    db.update(
      "update os_user set gender=? where username=? and (gender is null or gender='' or gender='unknown')",
      "male",
      username
    );
  }

  private void ensureRoleCreatedAt() {
    String stamp = Instant.now().toString();
    db.update("update os_role set created_at=? where created_at is null or created_at=''", stamp);
  }

  private void menuSeed(
    String path,
    String title,
    String icon,
    String permission,
    int sort,
    String page
  ) {
    Long existing = db.query(
      "select id from os_menu where path=?",
      (row, ignored) -> row.getLong("id"),
      path
    )
      .stream()
      .findFirst()
      .orElse(null);
    long id;
    // AI chat should stay cached so returning to the page can restore scroll/state.
    String metaJson = "/ai/chat".equals(path) ? "{\"keepAlive\":true}" : "{}";
    if (existing == null) {
      id = insert(
        "insert into os_menu(path,title,icon,permission,sort_order,visible,page_key,type,meta) values(?,?,?,?,?,?,?,?,?)",
        path,
        title,
        icon,
        permission,
        sort,
        true,
        page,
        "page",
        metaJson
      );
    } else {
      id = existing;
      // Only rewrite stock titles so custom operator renames stay intact.
      db.update(
        "update os_menu set icon=?,permission=?,sort_order=?,visible=true,page_key=?,type=coalesce(nullif(type,''),'page'),meta=coalesce(nullif(meta,''),'{}') where id=?",
        icon,
        permission,
        sort,
        page,
        id
      );
      if ("/ai/chat".equals(path)) {
        String currentMeta = db.query(
          "select meta from os_menu where id=?",
          (row, ignored) -> row.getString("meta"),
          id
        )
          .stream()
          .findFirst()
          .orElse("{}");
        if (currentMeta == null || currentMeta.isBlank() || "{}".equals(currentMeta.trim()) || !currentMeta.contains("keepAlive")) {
          db.update("update os_menu set meta=? where id=?", metaJson, id);
        }
      }
      if (
        ("/system/roles".equals(path) &&
          count("select count(*) from os_menu where id=? and title=?", id, "角色权限") > 0) ||
        ("/system/menus".equals(path) &&
          count("select count(*) from os_menu where id=? and title=?", id, "路由与菜单") > 0)
      ) db.update("update os_menu set title=? where id=?", title, id);
      else if (
        count("select count(*) from os_menu where id=? and (title is null or title='')", id) > 0
      ) db.update("update os_menu set title=? where id=?", title, id);
    }
    long admin = Objects.requireNonNull(
      db.queryForObject("select id from os_role where code='admin'", Long.class)
    );
    db.update(
      "insert into os_role_menu(role_id,menu_id) select ?,? where not exists (select 1 from os_role_menu where role_id=? and menu_id=?)",
      admin,
      id,
      admin,
      id
    );
  }

  private void grantAdminMenusForNewEntries() {
    long admin = Objects.requireNonNull(
      db.queryForObject("select id from os_role where code='admin'", Long.class)
    );
    for (MenuView menu : menus())
      if (
        count(
          "select count(*) from os_role_menu where role_id=? and menu_id=?",
          admin,
          menu.id()
        ) == 0
      ) db.update(
        "insert into os_role_menu(role_id,menu_id) values(?,?)",
        admin,
        menu.id()
      );
  }

  private void migrateRoleMenusIfNeeded() {
    List<MenuView> menuList = menus();
    Map<Long, MenuView> byId = new HashMap<>();
    menuList.forEach(menu -> byId.put(menu.id(), menu));
    for (RoleView role : roles()) {
      // Backfill per role when that role has no menu grants yet. A partial
      // Liquibase/bootstrap insert must not skip the remaining roles.
      if (count("select count(*) from os_role_menu where role_id=?", role.id()) > 0) continue;
      List<String> permissions = role.permissions();
      for (MenuView menu : menuList) {
        if (role.code().equals("admin") || menuReachable(menu, byId, permissions))
          db.update(
            "insert into os_role_menu(role_id,menu_id) values(?,?)",
            role.id(),
            menu.id()
          );
      }
    }
  }

  private static boolean menuReachable(
    MenuView menu,
    Map<Long, MenuView> byId,
    List<String> permissions
  ) {
    Set<Long> seen = new HashSet<>();
    MenuView current = menu;
    while (current != null) {
      if (
        !seen.add(current.id()) ||
        (current.permission() != null &&
          !current.permission().isBlank() &&
          !permissions.contains(current.permission()))
      ) return false;
      current = current.parentId() == null ? null : byId.get(current.parentId());
    }
    return true;
  }

  public Map<String, Object> users(
    String search,
    Boolean enabled,
    int page,
    int size,
    String phone,
    Long deptId
  ) {
    if (page < 1 || page > 100000 || size < 1 || size > 100) throw invalid("分页参数无效");
    if (search.length() > 80) throw invalid("搜索条件过长");
    if (phone.length() > 32) throw invalid("手机筛选过长");
  if (deptId != null && deptId < 1) throw invalid("部门筛选无效");
    String pattern =
      "%" +
      search.toLowerCase(Locale.ROOT).replace("!", "!!").replace("%", "!%").replace("_", "!_") +
      "%";
    String phonePattern =
      "%" +
      phone.replace("!", "!!").replace("%", "!%").replace("_", "!_") +
      "%";
    String where =
      " where (lower(username) like ? escape '!' or lower(display_name) like ? escape '!') and phone like ? escape '!'";
    List<Object> args = new ArrayList<>(List.of(pattern, pattern, phonePattern));
    if (enabled != null) {
      where += " and enabled=?";
      args.add(enabled);
    }
    if (deptId != null) {
      where += " and dept_id=?";
      args.add(deptId);
    }
    long total = count("select count(*) from os_user" + where, args.toArray());
    args.add(size);
    args.add((page - 1) * size);
    List<UserView> items = db.query(
      "select * from os_user" + where + " order by id limit ? offset ?",
      (row, ignored) -> mapUser(row),
      args.toArray()
    );
    return Map.of("items", items, "total", total, "page", page, "size", size);
  }

  private Map<String, Object> userFieldValues(UserInput input, UserView existing) {
    String phone = optionalText(input.phone(), 32, existing == null ? "" : existing.phone());
    String gender = input.gender() == null
      ? existing == null ? "unknown" : existing.gender()
      : input.gender();
    Long deptId = input.deptId() == null
      ? existing == null ? null : existing.deptId()
      : input.deptId();
    String remark = optionalText(input.remark(), 500, existing == null ? "" : existing.remark());
    String avatar = optionalText(input.avatar(), 40, existing == null ? "avatar-1" : existing.avatar());
    if (avatar.isBlank()) avatar = "avatar-1";
    if (
      !PHONE_PATTERN.matcher(phone).matches() ||
      !GENDERS.contains(gender) ||
      (deptId != null &&
        (deptId < 1 ||
          count("select count(*) from os_department where id=?", deptId) == 0)) ||
      !AVATAR_PATTERN.matcher(avatar).matches()
    ) throw invalid("请检查用户扩展字段");
    Map<String, Object> values = new LinkedHashMap<>();
    values.put("phone", phone);
    values.put("gender", gender);
    values.put("deptId", deptId);
    values.put("remark", remark);
    values.put("avatar", avatar);
    return values;
  }

  private String optionalText(String value, int max, String fallback) {
    String actual = value == null ? fallback : value;
    if (actual.codePoints().count() > max) throw invalid("请检查表单内容");
    return actual;
  }

  private void grantPermissions(List<String> permissions) {
    if (!PERMISSION_CODES.containsAll(permissions)) throw invalid("存在未知权限标识");
    if (!actor().permissions().containsAll(permissions)) throw denied();
  }

  private List<Long> grantRoles(List<String> codes) {
    List<Long> ids = new ArrayList<>();
    for (String code : new LinkedHashSet<>(codes)) {
      RoleView role = roles()
        .stream()
        .filter(item -> item.code().equals(code))
        .findFirst()
        .orElseThrow(() -> invalid("角色不存在"));
      if (!role.enabled()) throw invalid("不能分配已停用的角色");
      if (role.builtIn() && !actor().roles().contains("admin")) throw denied();
      grantPermissions(role.permissions());
      grantMenuIds(role.menuIds());
      ids.add(role.id());
    }
    return ids;
  }

  private List<Long> grantMenuIds(List<Long> values) {
    if (values == null || values.isEmpty()) return List.of();
    if (values.size() > 1000 || values.stream().anyMatch(id -> id == null || id < 1))
      throw invalid("菜单范围无效");
    Set<Long> allowed = pcMenus(actor()).stream().map(MenuView::id).collect(Collectors.toCollection(LinkedHashSet::new));
    List<MenuView> all = menus();
    Map<Long, MenuView> byId = new HashMap<>();
    all.forEach(menu -> byId.put(menu.id(), menu));
    for (long id : new LinkedHashSet<>(values)) {
      MenuView menu = byId.get(id);
      if (menu == null) throw invalid("菜单不存在");
      if (!allowed.contains(id)) throw denied();
      List<String> required = new ArrayList<>();
      if (menu.permission() != null && !menu.permission().isBlank())
        required.add(menu.permission());
      if ("button".equals(menu.type())) {
        Object authCode = menu.meta().get("authCode");
        if (authCode instanceof String code && !code.isBlank()) required.add(code);
      }
      if (!actor().permissions().containsAll(required)) throw denied();
    }
    return new ArrayList<>(new LinkedHashSet<>(values));
  }

  @Transactional
  public long createUser(UserInput input) {
    List<Long> roles = grantRoles(input.roles());
    if (input.password() == null || input.password().isBlank()) throw invalid("创建用户必须设置密码");
    Map<String, Object> fields = userFieldValues(input, null);
    long id = insert(
      "insert into os_user(username,display_name,email,password_hash,enabled,auth_version,created_at,phone,gender,dept_id,remark,avatar) values(?,?,?,?,?,?,?,?,?,?,?,?)",
      input.username(),
      input.displayName(),
      input.email(),
      passwordHash(input.password()),
      input.enabled(),
      1,
      Instant.now().toString(),
      fields.get("phone"),
      fields.get("gender"),
      fields.get("deptId"),
      fields.get("remark"),
      fields.get("avatar")
    );
    for (long role : roles)
      db.update("insert into os_user_role(user_id,role_id) values(?,?)", id, role);
    audit("users:create", Long.toString(id));
    return id;
  }

  private UserView requireUser(long id) {
    return db
      .query("select * from os_user where id=?", (row, ignored) -> mapUser(row), id)
      .stream()
      .findFirst()
      .orElseThrow(AdminService::missing);
  }

  @Transactional
  public void updateUser(long id, UserInput input) {
    UserView existing = requireUser(id);
    List<Long> roles = grantRoles(input.roles());
    boolean protectedAdmin = rolesOf(id).contains("admin");
    if (
      protectedAdmin &&
      (!actor().roles().contains("admin") || !input.enabled() || !input.roles().contains("admin"))
    ) throw new AdminException(409, "PROTECTED_ADMIN", "不能停用超级管理员或移除其管理员角色");
    if (id == actor().id() && !input.enabled()) throw invalid("不能停用当前登录账号");
    boolean newPassword = input.password() != null && !input.password().isBlank();
    Map<String, Object> fields = userFieldValues(input, existing);
    boolean rolesChanged =
      !new HashSet<>(existing.roles()).equals(new HashSet<>(input.roles()));
    db.update(
      "update os_user set username=?,display_name=?,email=?,enabled=?,phone=?,gender=?,dept_id=?,remark=?,avatar=?,auth_version=auth_version+? where id=?",
      input.username(),
      input.displayName(),
      input.email(),
      input.enabled(),
      fields.get("phone"),
      fields.get("gender"),
      fields.get("deptId"),
      fields.get("remark"),
      fields.get("avatar"),
      (newPassword || existing.enabled() != input.enabled() || rolesChanged) ? 1 : 0,
      id
    );
    if (newPassword) db.update(
      "update os_user set password_hash=? where id=?",
      passwordHash(input.password()),
      id
    );
    db.update("delete from os_user_role where user_id=?", id);
    for (long role : roles)
      db.update("insert into os_user_role(user_id,role_id) values(?,?)", id, role);
    audit("users:update", Long.toString(id));
  }

  @Transactional
  public void updateUserRoles(long id, UserRolesInput input) {
    UserView user = requireUser(id);
    List<Long> roles = grantRoles(input.roles());
    boolean admin = user.roles().contains("admin");
    if (admin && (!actor().roles().contains("admin") || !input.roles().contains("admin")))
      throw new AdminException(409, "PROTECTED_ADMIN", "不能移除管理员角色");
    db.update("delete from os_user_role where user_id=?", id);
    for (long role : roles)
      db.update("insert into os_user_role(user_id,role_id) values(?,?)", id, role);
    db.update("update os_user set auth_version=auth_version+1 where id=?", id);
    audit("users:roles", Long.toString(id));
  }

  @Transactional
  public void updateUserStatus(long id, UserStatusInput input) {
    UserView user = requireUser(id);
    boolean admin = user.roles().contains("admin");
    if (admin && (!actor().roles().contains("admin") || !input.enabled()))
      throw new AdminException(409, "PROTECTED_ADMIN", "不能停用超级管理员");
    if (id == actor().id() && !input.enabled()) throw invalid("不能停用当前账号");
    db.update(
      "update os_user set enabled=?,auth_version=auth_version+1 where id=?",
      input.enabled(),
      id
    );
    audit("users:status", Long.toString(id));
  }

  @Transactional
  public void updateUserPassword(long id, UserPasswordInput input) {
    UserView user = requireUser(id);
    if (user.roles().contains("admin") && !actor().roles().contains("admin")) throw denied();
    db.update(
      "update os_user set password_hash=?,auth_version=auth_version+1 where id=?",
      passwordHash(input.newPassword()),
      id
    );
    audit("users:password", Long.toString(id));
  }

  @Transactional
  public void batchDeleteUsers(List<Long> ids) {
    List<Long> unique = new ArrayList<>(new LinkedHashSet<>(ids));
    for (long id : unique) {
      UserView user = requireUser(id);
      if (id == actor().id() || user.roles().contains("admin"))
        throw new AdminException(409, "PROTECTED_ADMIN", "不能删除当前账号或超级管理员");
    }
    for (long id : unique) {
      db.update("delete from os_page_setting where user_id=?", id);
      db.update("delete from os_user where id=?", id);
      audit("users:delete", Long.toString(id));
    }
  }

  @Transactional
  public void deleteUser(long id) {
    batchDeleteUsers(List.of(id));
  }

  private List<Long> menuIdsOf(long roleId) {
    return db.query(
      "select menu_id from os_role_menu where role_id=? order by menu_id",
      (row, ignored) -> row.getLong(1),
      roleId
    );
  }

  public List<RoleView> roles() {
    return db.query("select * from os_role order by id", (row, ignored) -> {
      long roleId = row.getLong("id");
      return new RoleView(
        roleId,
        row.getString("code"),
        row.getString("name"),
        row.getBoolean("built_in"),
        row.getBoolean("enabled"),
        textOrEmpty(row, "remark"),
        textOrEmpty(row, "created_at"),
        menuIdsOf(roleId),
        strings(
          "select permission_code from os_role_permission where role_id=? order by permission_code",
          roleId
        )
      );
    });
  }

  public List<RoleView> enabledRoleOptions() {
    return roles().stream().filter(RoleView::enabled).toList();
  }

  private List<Long> defaultMenuIds(List<String> permissions, List<Long> existing) {
    if (existing != null && !existing.isEmpty()) return existing;
    return menus()
      .stream()
      .filter(
        menu -> menu.permission() == null || menu.permission().isBlank() || permissions.contains(menu.permission())
      )
      .map(MenuView::id)
      .toList();
  }

  @Transactional
  public long saveRole(Long id, RoleInput input) {
    grantPermissions(input.permissions());
    if (input.code().equals("admin")) throw new AdminException(
      409,
      "PROTECTED_ROLE",
      "内置管理员角色不能修改或重复创建"
    );
    boolean enabled = input.enabled() == null || input.enabled();
    String remark = optionalText(input.remark(), 500, "");
    RoleView previous = null;
  Long requestedId = id;
    if (requestedId != null) {
      previous = roles()
        .stream()
        .filter(value -> value.id() == requestedId)
        .findFirst()
        .orElseThrow(AdminService::missing);
      if (previous.builtIn()) throw new AdminException(409, "PROTECTED_ROLE", "内置管理员角色不能修改");
      List<Long> menuIds = grantMenuIds(
        input.menuIds() == null
          ? defaultMenuIds(input.permissions(), previous.menuIds())
          : input.menuIds()
      );
      db.update(
        "update os_role set code=?,name=?,enabled=?,remark=? where id=?",
        input.code(),
        input.name(),
        enabled,
        remark,
        requestedId
      );
      replaceRoleMenus(requestedId, menuIds);
      db.update("delete from os_role_permission where role_id=?", requestedId);
      id = requestedId;
    } else {
      List<Long> menuIds = grantMenuIds(
        input.menuIds() == null ? defaultMenuIds(input.permissions(), null) : input.menuIds()
      );
      id = insert(
        "insert into os_role(code,name,built_in,enabled,remark,created_at) values(?,?,?,?,?,?)",
        input.code(),
        input.name(),
        false,
        enabled,
        remark,
        Instant.now().toString()
      );
      replaceRoleMenus(id, menuIds);
    }
    for (String permission : new LinkedHashSet<>(input.permissions()))
      db.update(
        "insert into os_role_permission(role_id,permission_code) values(?,?)",
        id,
        permission
      );
    if (previous != null && !previous.code().equals(input.code()))
      for (String username : strings(
        "select u.username from os_user u join os_user_role ur on ur.user_id=u.id where ur.role_id=?",
        id
      )) audit("roles:rename", username);
    audit("roles:save", Long.toString(id));
    return id;
  }

  private void replaceRoleMenus(long roleId, List<Long> menuIds) {
    db.update("delete from os_role_menu where role_id=?", roleId);
    for (long menuId : menuIds)
      db.update("insert into os_role_menu(role_id,menu_id) values(?,?)", roleId, menuId);
  }

  public RoleMenusView roleMenus(long id) {
    RoleView role = roles().stream().filter(item -> item.id() == id).findFirst().orElseThrow(AdminService::missing);
    List<MenuView> visible = pcMenus(actor());
    Set<Long> allowed = visible.stream().map(MenuView::id).collect(Collectors.toSet());
    List<Long> menuIds = role.menuIds().stream().filter(allowed::contains).toList();
    return new RoleMenusView(menuIds, visible);
  }

  @Transactional
  public void saveRoleMenus(long id, RoleMenusInput input) {
    RoleView role = roles().stream().filter(item -> item.id() == id).findFirst().orElseThrow(AdminService::missing);
    if (role.builtIn()) throw new AdminException(409, "PROTECTED_ROLE", "内置管理员角色不能修改");
    List<Long> menuIds = grantMenuIds(input.menuIds());
    replaceRoleMenus(id, menuIds);
    if (input.permissions() != null) {
      grantPermissions(input.permissions());
      db.update("delete from os_role_permission where role_id=?", id);
      for (String permission : new LinkedHashSet<>(input.permissions()))
        db.update(
          "insert into os_role_permission(role_id,permission_code) values(?,?)",
          id,
          permission
        );
    }
    audit("roles:menus", Long.toString(id));
  }

  @Transactional
  public void deleteRole(long id) {
    RoleView role = roles()
      .stream()
      .filter(value -> value.id() == id)
      .findFirst()
      .orElseThrow(AdminService::missing);
    if (
      role.builtIn() || count("select count(*) from os_user_role where role_id=?", id) > 0
    ) throw new AdminException(409, "ROLE_IN_USE", "内置角色或已分配的角色不能删除");
    db.update("delete from os_role where id=?", id);
    audit("roles:delete", Long.toString(id));
  }

  public List<MenuView> menus() {
    return db.query("select * from os_menu order by sort_order,id", (row, ignored) ->
      new MenuView(
        row.getLong("id"),
        row.getObject("parent_id", Long.class),
        row.getString("path"),
        row.getString("title"),
        row.getString("icon"),
        row.getString("permission"),
        row.getInt("sort_order"),
        row.getBoolean("visible"),
        row.getString("page_key"),
        textOrEmpty(row, "type", "page"),
        parseMeta(row.getString("meta"))
      )
    );
  }

  private Set<Long> menuIdsForActor(Actor value) {
    if (value.roles().isEmpty()) return Set.of();
    List<Object> args = new ArrayList<>(value.roles());
    String placeholders = value.roles().stream().map(ignored -> "?").collect(Collectors.joining(","));
    return new HashSet<>(
      db.query(
        "select distinct rm.menu_id from os_role_menu rm join os_role r on r.id=rm.role_id where r.enabled=true and r.code in ("
          + placeholders
          + ")",
        (row, ignored) -> row.getLong(1),
        args.toArray()
      )
    );
  }

  public List<MenuView> pcMenus(Actor value) {
    List<MenuView> all = menus();
    Map<Long, MenuView> byId = new HashMap<>();
    all.forEach(menu -> byId.put(menu.id(), menu));
    Set<Long> granted = menuIdsForActor(value);
    Set<String> permissions = new HashSet<>(value.permissions());
    return all
      .stream()
      .filter(menu -> menuVisible(menu, byId, granted, permissions))
      .toList();
  }

  private boolean menuVisible(
    MenuView menu,
    Map<Long, MenuView> byId,
    Set<Long> granted,
    Set<String> permissions
  ) {
    Set<Long> seen = new HashSet<>();
    MenuView current = menu;
    while (current != null) {
      if (
        !seen.add(current.id()) ||
        !granted.contains(current.id()) ||
        (current.permission() != null &&
          !current.permission().isBlank() &&
          !permissions.contains(current.permission()))
      ) return false;
      if ("button".equals(current.type())) {
        Object authCode = current.meta().get("authCode");
        if (authCode instanceof String code && !code.isBlank() && !permissions.contains(code))
          return false;
      }
      current = current.parentId() == null ? null : byId.get(current.parentId());
    }
    return true;
  }

  public List<MenuView> myMenus() {
    return pcMenus(actor());
  }

  public Map<String, List<NotificationView>> myNotifications() {
    if (!notificationsEnabled) {
      return Map.of("items", List.of());
    }
    Instant base = Instant.now();
    return Map.of(
      "items",
      List.of(
      new NotificationView(
        1,
        "欢迎使用 MultiEndStack",
        "系统通知已开启；可在个人中心查看账号安全提醒。",
        "info",
        base.minus(Duration.ofHours(2)).toString(),
        false
      ),
      new NotificationView(
        2,
        "安全提醒",
        "若密码长期未更新，请在「我的 → 账号安全」中修改。",
        "warning",
        base.minus(Duration.ofDays(1)).toString(),
        true
      ),
        new NotificationView(
          3,
          actor().username() + "，你的会话将在空闲两小时后过期",
          "长时间离开请主动退出登录。",
          "info",
          base.minus(Duration.ofMinutes(25)).toString(),
          false
        )
      )
    );
  }

  private boolean safeInternalPath(String value) {
    return value != null &&
      value.matches("^/(?:[a-zA-Z0-9_-]+/?)*$") &&
      !value.startsWith("/api") &&
      !Set.of("/", "/login", "/403", "/404").contains(value);
  }

  private String trustedExternal(String value) {
    if (value == null || value.length() > 1000 || value.chars().anyMatch(ch -> ch <= 0x20 || ch == '\\'))
      throw invalid("外部地址无效");
    URI uri;
    try {
      uri = new URI(value);
    } catch (URISyntaxException error) {
      throw invalid("外部地址无效");
    }
    if (
      !Set.of("https", "http").contains(uri.getScheme()) ||
      uri.getUserInfo() != null ||
      (uri.getPath() != null && uri.getPath().startsWith("/api"))
    ) throw invalid("外部地址无效");
    String host = Objects.requireNonNullElse(uri.getHost(), "");
    boolean loopback = Set.of("localhost", "127.0.0.1", "[::1]").contains(host);
    String origin = uri.getScheme() + "://" + host + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
    if (!loopback && (!"https".equals(uri.getScheme()) || !trustedExternalOrigins.contains(origin)))
      throw invalid("外部地址不在可信来源白名单");
    return value;
  }

  private Map<String, Object> normalizeMenuMeta(MenuInput input, MenuView existing) {
    String type = input.type() == null ? existing == null ? "page" : existing.type() : input.type();
    if (!MENU_TYPES.contains(type)) throw invalid("菜单类型无效");
    Map<String, Object> raw = input.meta() == null
      ? existing == null ? Map.of() : existing.meta()
      : input.meta();
    if (raw == null || raw.values().stream().anyMatch(Objects::isNull)) throw invalid("菜单元数据无效");
    Map<String, Object> meta = new LinkedHashMap<>();
    for (String key : List.of("keepAlive", "hiddenTag", "fixedTag", "showParent", "frameLoading")) {
      if (!raw.containsKey(key)) continue;
      Object value = raw.get(key);
      if (!(value instanceof Boolean)) throw invalid("菜单元数据无效");
      meta.put(key, value);
    }
    for (String key : List.of(
      "routeName",
      "redirect",
      "externalUrl",
      "activePath",
      "extraIcon",
      "enterTransition",
      "leaveTransition",
      "authCode"
    )) {
      if (!raw.containsKey(key)) continue;
      Object value = raw.get(key);
      if (!(value instanceof String text)) throw invalid("菜单元数据无效");
      int max = "externalUrl".equals(key) ? 1000 : 100;
      if (text.length() > max) throw invalid("菜单元数据无效");
      meta.put(key, text);
    }
    String routeName = (String) meta.get("routeName");
    if (routeName != null) {
      if (
        !ROUTE_NAME_PATTERN.matcher(routeName).matches() ||
        RESERVED_ROUTE_NAMES.contains(routeName) ||
        menus().stream().anyMatch(menu -> menu.id() != (existing == null ? -1 : existing.id()) && routeName.equals(menu.meta().get("routeName")))
      ) throw invalid("路由名称无效或重复");
    }
    for (String key : List.of("redirect", "activePath")) {
      String target = (String) meta.get(key);
      if (target == null || target.isBlank()) continue;
      if (!safeInternalPath(target)) throw invalid("站内路径无效");
      MenuView destination = menus()
        .stream()
        .filter(menu -> target.equals(menu.path()))
        .findFirst()
        .orElseThrow(() -> invalid("站内路径无效"));
      if (
        !pcMenus(actor()).stream().map(MenuView::id).anyMatch(id -> id == destination.id()) ||
        Set.of("button", "directory").contains(destination.type())
      ) throw denied();
    }
    String authCode = (String) meta.get("authCode");
    if (authCode != null && !authCode.isBlank()) {
      if (!PERMISSION_CODES.contains(authCode)) throw invalid("未知按钮权限");
      if (!actor().permissions().contains(authCode)) throw denied();
    }
    if ("button".equals(type) && (authCode == null || authCode.isBlank()))
      throw invalid("按钮必须绑定已登记权限");
    if (meta.containsKey("externalUrl")) meta.put("externalUrl", trustedExternal((String) meta.get("externalUrl")));
    if (!Set.of("iframe", "external").contains(type)) meta.remove("externalUrl");
    else if (!meta.containsKey("externalUrl")) throw invalid("请配置可信外部地址");
    if (!"button".equals(type)) meta.remove("authCode");
    return Map.of("type", type, "meta", meta, "pageKey", "page".equals(type) ? input.pageKey() : "generic");
  }

  @Transactional
  public long saveMenu(Long id, MenuInput input) {
    Long requestedId = id;
    MenuView existing = requestedId == null
      ? null
      : menus().stream().filter(menu -> menu.id() == requestedId).findFirst().orElseThrow(AdminService::missing);
    Map<String, Object> normalized = normalizeMenuMeta(input, existing);
    String type = (String) normalized.get("type");
    @SuppressWarnings("unchecked")
    Map<String, Object> meta = (Map<String, Object>) normalized.get("meta");
    String pageKey = (String) normalized.get("pageKey");
    if (!PAGE_KEYS.contains(pageKey) || !ICONS.contains(input.icon())) throw invalid(
      "未知页面组件或图标"
    );
    if (
      Set.of("/", "/login", "/403", "/404", "/profile").contains(input.path()) ||
      input.path().startsWith("/api")
    ) throw invalid("该路由是系统保留路径");
    String permission =
      input.permission() == null || input.permission().isBlank() ? null : input.permission();
    if (permission != null) grantPermissions(List.of(permission));
    Map<Long, MenuView> all = new HashMap<>();
    menus().forEach(menu -> all.put(menu.id(), menu));
    Set<Long> seen = new HashSet<>();
    Long parent = input.parentId();
    while (parent != null) {
      if (Objects.equals(parent, requestedId) || !seen.add(parent)) throw invalid("菜单层级不能形成循环");
      MenuView ancestor = all.get(parent);
      if (ancestor == null) throw invalid("父菜单不存在");
      parent = ancestor.parentId();
    }
    String metaJson = writeMeta(meta);
    if (requestedId == null) {
      id = insert(
        "insert into os_menu(parent_id,path,title,icon,permission,sort_order,visible,page_key,type,meta) values(?,?,?,?,?,?,?,?,?,?)",
        input.parentId(),
        input.path(),
        input.title(),
        input.icon(),
        permission,
        input.sortOrder(),
        input.visible(),
        pageKey,
        type,
        metaJson
      );
      long admin = Objects.requireNonNull(
        db.queryForObject("select id from os_role where code='admin'", Long.class)
      );
      db.update("insert into os_role_menu(role_id,menu_id) values(?,?)", admin, id);
    } else {
      db.update(
        "update os_menu set parent_id=?,path=?,title=?,icon=?,permission=?,sort_order=?,visible=?,page_key=?,type=?,meta=? where id=?",
        input.parentId(),
        input.path(),
        input.title(),
        input.icon(),
        permission,
        input.sortOrder(),
        input.visible(),
        pageKey,
        type,
        metaJson,
        requestedId
      );
      id = requestedId;
    }
    audit("menus:save", Long.toString(id));
    return id;
  }

  public List<DepartmentView> departments() {
    return db.query(
      "select * from os_department order by sort_order,id",
      (row, ignored) ->
        new DepartmentView(
          row.getLong("id"),
          row.getObject("parent_id", Long.class),
          row.getString("name"),
          row.getInt("sort_order"),
          row.getBoolean("enabled"),
          textOrEmpty(row, "leader"),
          textOrEmpty(row, "phone"),
          textOrEmpty(row, "email"),
          textOrEmpty(row, "remark"),
          row.getString("created_at")
        )
    );
  }

  public List<DepartmentView> departmentOptions() {
    return departments().stream().filter(DepartmentView::enabled).toList();
  }

  @Transactional
  public long saveDepartment(Long id, DepartmentInput input) {
    Long requestedId = id;
    DepartmentView existing = requestedId == null
      ? null
      : departments()
        .stream()
        .filter(item -> item.id() == requestedId)
        .findFirst()
        .orElseThrow(AdminService::missing);
    validateDepartment(input, requestedId, existing);
    if (requestedId == null) {
      id = insert(
        "insert into os_department(parent_id,name,sort_order,enabled,leader,phone,email,remark,created_at) values(?,?,?,?,?,?,?,?,?)",
        input.parentId(),
        input.name().trim(),
        input.sortOrder(),
        input.enabled(),
        optionalText(input.leader(), 80, ""),
        optionalText(input.phone(), 32, ""),
        optionalText(input.email(), 254, ""),
        optionalText(input.remark(), 500, ""),
        Instant.now().toString()
      );
    } else {
      db.update(
        "update os_department set parent_id=?,name=?,sort_order=?,enabled=?,leader=?,phone=?,email=?,remark=? where id=?",
        input.parentId(),
        input.name().trim(),
        input.sortOrder(),
        input.enabled(),
        optionalText(input.leader(), 80, existing.leader()),
        optionalText(input.phone(), 32, existing.phone()),
        optionalText(input.email(), 254, existing.email()),
        optionalText(input.remark(), 500, existing.remark()),
        requestedId
      );
      id = requestedId;
    }
    audit("departments:save", Long.toString(id));
    return id;
  }

  private void validateDepartment(DepartmentInput input, Long id, DepartmentView existing) {
    String name = input.name() == null ? "" : input.name().trim();
    if (name.isEmpty() || name.codePoints().count() > 100) throw invalid("部门名称无效");
    if (input.sortOrder() < 0 || input.sortOrder() > 9999) throw invalid("部门排序无效");
    String phone = optionalText(input.phone(), 32, existing == null ? "" : existing.phone());
    String email = optionalText(input.email(), 254, existing == null ? "" : existing.email());
    if (!PHONE_PATTERN.matcher(phone).matches()) throw invalid("部门电话无效");
    if (!email.isEmpty() && !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) throw invalid("部门邮箱无效");
    Long parent = input.parentId();
    Map<Long, DepartmentView> all = new HashMap<>();
    departments().forEach(department -> all.put(department.id(), department));
    Set<Long> seen = new HashSet<>();
    while (parent != null) {
      if (Objects.equals(parent, id) || !seen.add(parent)) throw invalid("部门层级不能形成循环");
      DepartmentView ancestor = all.get(parent);
      if (ancestor == null) throw invalid("父部门不存在");
      parent = ancestor.parentId();
    }
  }

  @Transactional
  public void deleteDepartment(long id) {
    if (departments().stream().anyMatch(item -> Objects.equals(item.parentId(), id)))
      throw new AdminException(409, "DEPARTMENT_IN_USE", "部门仍有子部门或用户引用");
    if (count("select count(*) from os_user where dept_id=?", id) > 0)
      throw new AdminException(409, "DEPARTMENT_IN_USE", "部门仍有子部门或用户引用");
    if (db.update("delete from os_department where id=?", id) == 0) throw missing();
    audit("departments:delete", Long.toString(id));
  }

  @Transactional
  public void deleteMenu(long id) {
    if (count("select count(*) from os_menu where parent_id=?", id) > 0) throw new AdminException(
      409,
      "MENU_HAS_CHILDREN",
      "请先删除子菜单"
    );
    if (db.update("delete from os_menu where id=?", id) == 0) throw missing();
    audit("menus:delete", Long.toString(id));
  }

  public PageSettings settings() {
    return db
      .query(
        "select * from os_page_setting where user_id=?",
        (row, ignored) ->
          new PageSettings(
            row.getString("theme"),
            row.getString("accent"),
            row.getString("layout"),
            row.getBoolean("tags"),
            row.getBoolean("dense")
          ),
        actor().id()
      )
      .stream()
      .findFirst()
      .orElse(new PageSettings("light", "#065f46", "vertical", true, false));
  }

  @Transactional
  public void settings(PageSettings settings) {
    long id = actor().id();
    if (
      db.update(
        "update os_page_setting set theme=?,accent=?,layout=?,tags=?,dense=? where user_id=?",
        settings.theme(),
        settings.accent(),
        settings.layout(),
        settings.tags(),
        settings.dense(),
        id
      ) == 0
    ) db.update(
      "insert into os_page_setting(user_id,theme,accent,layout,tags,dense) values(?,?,?,?,?,?)",
      id,
      settings.theme(),
      settings.accent(),
      settings.layout(),
      settings.tags(),
      settings.dense()
    );
  }

  @Transactional
  public void profile(ProfileInput input) {
    db.update(
      "update os_user set display_name=?,email=? where id=?",
      input.displayName(),
      input.email(),
      actor().id()
    );
    audit("profile:update", Long.toString(actor().id()));
  }

  @Transactional
  public void password(PasswordInput input) {
    String hash = db.queryForObject(
      "select password_hash from os_user where id=?",
      String.class,
      actor().id()
    );
    if (
      input.currentPassword().getBytes(StandardCharsets.UTF_8).length > 72 ||
      !encoder.matches(input.currentPassword(), hash)
    ) throw invalid("当前密码不正确");
    db.update(
      "update os_user set password_hash=?,auth_version=auth_version+1 where id=?",
      passwordHash(input.newPassword()),
      actor().id()
    );
    audit("profile:password", Long.toString(actor().id()));
  }

  public void audit(String action, String target) {
    String username =
      SecurityContextHolder.getContext().getAuthentication() != null &&
      SecurityContextHolder.getContext().getAuthentication().getPrincipal() instanceof Actor a
        ? a.username()
        : "system";
    db.update(
      "insert into os_audit(actor,action,target,created_at) values(?,?,?,?)",
      username,
      action,
      target,
      Instant.now().toString()
    );
  }

  public Map<String, Object> dashboard() {
    return Map.of(
      "users",
      count("select count(*) from os_user"),
      "enabledUsers",
      count("select count(*) from os_user where enabled=true"),
      "roles",
      count("select count(*) from os_role"),
      "menus",
      count("select count(*) from os_menu")
    );
  }

  public List<Map<String, Object>> auditLog() {
    return auditRows(null, null, null, null, 30, 0);
  }

  public Object auditLog(
    String actor,
    String action,
    String from,
    String to,
    Integer page,
    Integer size
  ) {
    String actorQ = actor == null ? "" : actor.trim().toLowerCase(Locale.ROOT);
    String actionQ = action == null ? "" : action.trim().toLowerCase(Locale.ROOT);
    String fromQ = from == null || from.isBlank() ? null : from.trim();
    String toQ = to == null || to.isBlank() ? null : to.trim();
    if (page == null) {
      return auditRows(actorQ, actionQ, fromQ, toQ, 30, 0);
    }
    int safePage = Math.max(1, page);
    int safeSize = size == null ? 20 : Math.min(100, Math.max(1, size));
    long total = auditCount(actorQ, actionQ, fromQ, toQ);
    int offset = (safePage - 1) * safeSize;
    List<Map<String, Object>> items = auditRows(actorQ, actionQ, fromQ, toQ, safeSize, offset);
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("items", items);
    payload.put("total", total);
    payload.put("page", safePage);
    payload.put("size", safeSize);
    return payload;
  }

  private static String escapeLike(String value) {
    return value.replace("!", "!!").replace("%", "!%").replace("_", "!_");
  }

  private void appendAuditWhere(
    StringBuilder sql,
    List<Object> args,
    String actorQ,
    String actionQ,
    String fromQ,
    String toQ
  ) {
    if (actorQ != null && !actorQ.isEmpty()) {
      sql.append(" and lower(actor) like ? escape '!'");
      args.add("%" + escapeLike(actorQ) + "%");
    }
    if (actionQ != null && !actionQ.isEmpty()) {
      sql.append(" and lower(action) like ? escape '!'");
      args.add("%" + escapeLike(actionQ) + "%");
    }
    if (fromQ != null) {
      sql.append(" and created_at >= ?");
      args.add(fromQ);
    }
    if (toQ != null) {
      sql.append(" and created_at <= ?");
      args.add(toQ);
    }
  }

  private long auditCount(String actorQ, String actionQ, String fromQ, String toQ) {
    StringBuilder sql = new StringBuilder("select count(*) from os_audit where 1=1");
    List<Object> args = new ArrayList<>();
    appendAuditWhere(sql, args, actorQ, actionQ, fromQ, toQ);
    return count(sql.toString(), args.toArray());
  }

  private List<Map<String, Object>> auditRows(
    String actorQ,
    String actionQ,
    String fromQ,
    String toQ,
    Integer limit,
    int offset
  ) {
    StringBuilder sql = new StringBuilder(
      "select actor,action,target,created_at from os_audit where 1=1"
    );
    List<Object> args = new ArrayList<>();
    appendAuditWhere(sql, args, actorQ, actionQ, fromQ, toQ);
    sql.append(" order by id desc");
    if (limit != null) {
      sql.append(" limit ? offset ?");
      args.add(limit);
      args.add(Math.max(0, offset));
    }
    return db.query(
      sql.toString(),
      (row, ignored) -> {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("actor", row.getString("actor"));
        item.put("action", row.getString("action"));
        item.put("target", row.getString("target"));
        item.put("createdAt", row.getString("created_at"));
        return item;
      },
      args.toArray()
    );
  }

  public Map<String, Object> observabilityHealth() {
    String mode = "unknown";
    String url = datasourceUrl.toLowerCase(Locale.ROOT);
    if (url.contains(":h2:")) mode = "h2";
    else if (url.contains(":sqlite:")) mode = "sqlite";
    else if (!url.isBlank()) mode = "jdbc";
    boolean listable = "jdbc".equalsIgnoreCase(sessionStore);
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("status", "UP");
    payload.put("database", Map.of("ok", true, "mode", mode));
    payload.put("sessionStore", Map.of("mode", listable ? "jdbc" : "memory", "listable", listable));
    long activeKeys = 0;
    try {
      activeKeys = count("select count(*) from os_login_attempt");
    } catch (Exception ignored) {}
    payload.put("rateLimit", Map.of("activeKeys", activeKeys, "maxKeys", 10000));
    return payload;
  }

  private static String sessionHandle(String sessionId) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      byte[] hash = digest.digest(("session-handle:" + sessionId).getBytes(StandardCharsets.UTF_8));
      StringBuilder hex = new StringBuilder(32);
      for (int i = 0; i < 16; i++) {
        hex.append(String.format("%02x", hash[i]));
      }
      return hex.toString();
    } catch (NoSuchAlgorithmException error) {
      throw new IllegalStateException(error);
    }
  }

  public Map<String, Object> sessions(String currentSessionId) {
    boolean listable = "jdbc".equalsIgnoreCase(sessionStore);
    List<Map<String, Object>> items = new ArrayList<>();
    if (listable) {
      items = db.query(
        """
        select s.SESSION_ID as id, s.PRINCIPAL_NAME as username, s.EXPIRY_TIME as expiry,
               u.id as user_id, u.display_name as display_name
        from OS_SESSION s
        left join os_user u on u.username = s.PRINCIPAL_NAME
        where s.PRINCIPAL_NAME is not null and s.PRINCIPAL_NAME <> ''
          and s.EXPIRY_TIME > ?
        order by s.EXPIRY_TIME desc
        """,
        (row, ignored) -> {
          Map<String, Object> item = new LinkedHashMap<>();
          String id = row.getString("id");
          item.put("id", sessionHandle(id));
          Long userId = row.getObject("user_id") == null ? null : row.getLong("user_id");
          item.put("userId", userId == null ? 0L : userId);
          item.put("username", row.getString("username") == null ? "" : row.getString("username"));
          item.put(
            "displayName",
            row.getString("display_name") == null ? "" : row.getString("display_name")
          );
          item.put("expiresAt", Instant.ofEpochMilli(row.getLong("expiry")).toString());
          item.put("current", currentSessionId != null && currentSessionId.equals(id));
          return item;
        },
        System.currentTimeMillis()
      );
    } else if (currentSessionId != null && !currentSessionId.isBlank()) {
      // Memory session store cannot enumerate peers; still expose the caller's own session.
      Actor me = actor();
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("id", sessionHandle(currentSessionId));
      item.put("userId", me.id());
      item.put("username", me.username());
      item.put("displayName", me.displayName());
      item.put("expiresAt", Instant.now().plus(Duration.ofHours(2)).toString());
      item.put("current", true);
      items.add(item);
    }
    return Map.of("items", items);
  }

  @Transactional
  public void revokeSession(String handle, String currentSessionId) {
    if (handle == null || handle.isBlank()) throw missing();
    if (currentSessionId != null && handle.equals(sessionHandle(currentSessionId))) {
      throw new AdminException(409, "CURRENT_SESSION", "不能强制下线当前会话");
    }
    if (!"jdbc".equalsIgnoreCase(sessionStore)) throw missing();
    List<String> ids = strings("select SESSION_ID from OS_SESSION where EXPIRY_TIME > ?", System.currentTimeMillis());
    String matched = ids.stream().filter(id -> handle.equals(sessionHandle(id))).findFirst().orElse(null);
    if (matched == null) throw missing();
    if (matched.equals(currentSessionId)) {
      throw new AdminException(409, "CURRENT_SESSION", "不能强制下线当前会话");
    }
    int removed = db.update("delete from OS_SESSION where SESSION_ID=?", matched);
    if (removed == 0) throw missing();
    audit("sessions:revoke", handle);
  }

  private static final Set<String> AI_ENVIRONMENT_TAGS = Set.of(
    "personal",
    "company",
    "testing",
    "production"
  );
  private static final Duration AI_CONNECT_TIMEOUT = Duration.ofSeconds(15);
  private static final Duration AI_PROBE_TIMEOUT = Duration.ofSeconds(20);
  private static final Duration AI_CHAT_TIMEOUT = Duration.ofSeconds(180);
  private final HttpClient aiHttp = HttpClient.newBuilder()
    .connectTimeout(AI_CONNECT_TIMEOUT)
    .followRedirects(HttpClient.Redirect.NEVER)
    .build();

  private static boolean isPrivateOrReserved(InetAddress address) {
    if (
      address.isAnyLocalAddress() ||
      address.isLoopbackAddress() ||
      address.isLinkLocalAddress() ||
      address.isSiteLocalAddress() ||
      address.isMulticastAddress()
    ) return true;
    byte[] bytes = address.getAddress();
    if (bytes.length == 4) {
      int a = bytes[0] & 0xFF;
      int b = bytes[1] & 0xFF;
      if (a == 0 || (a == 100 && b >= 64 && b <= 127)) return true;
    } else if (bytes.length == 16) {
      int first = bytes[0] & 0xFF;
      if ((first & 0xFE) == 0xFC) return true;
    }
    return false;
  }

  private static void assertSafeAiUrl(String baseUrl) {
    URI uri;
    try {
      uri = new URI(baseUrl);
    } catch (URISyntaxException error) {
      throw invalid("Base URL 无效");
    }
    String scheme = uri.getScheme();
    String host = uri.getHost();
    if (scheme == null || host == null || !Set.of("http", "https").contains(scheme.toLowerCase(Locale.ROOT)) || uri.getUserInfo() != null) {
      throw invalid("Base URL 无效");
    }
    if ("true".equalsIgnoreCase(System.getenv("MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS"))) return;
    String lowerHost = host.toLowerCase(Locale.ROOT);
    if ("localhost".equals(lowerHost) || lowerHost.endsWith(".local") || lowerHost.endsWith(".internal")) {
      throw invalid("禁止访问内网或本机 AI 地址（如需访问本地模型请设置 MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS=true）");
    }
    try {
      for (InetAddress address : InetAddress.getAllByName(host)) {
        if (isPrivateOrReserved(address)) {
          throw invalid("目标地址解析为内网或保留 IP，已拦截");
        }
      }
    } catch (AdminException error) {
      throw error;
    } catch (Exception error) {
      throw invalid("无法解析目标主机：" + host);
    }
  }

  private static String normalizeAiBaseUrl(String value) {
    String trimmed = value == null ? "" : value.trim();
    while (trimmed.endsWith("/")) trimmed = trimmed.substring(0, trimmed.length() - 1);
    return trimmed;
  }

  private AiProfileView mapAiProfile(ResultSet row) throws SQLException {
    String key = row.getString("api_key");
    return new AiProfileView(
      row.getLong("id"),
      row.getString("name"),
      row.getString("provider_id"),
      row.getString("base_url"),
      row.getString("model"),
      row.getString("system_prompt"),
      row.getString("environment_tag"),
      row.getBoolean("enabled"),
      row.getBoolean("is_default"),
      key != null && !key.isBlank(),
      row.getString("note"),
      row.getString("updated_at")
    );
  }

  private Long activeAiProfileId(long userId) {
    // RowMapper may return null when active_profile_id IS NULL; Stream.findFirst()
    // cannot hold null elements (NPE). Read the first row explicitly instead.
    List<Long> rows = db.query(
      "select active_profile_id from os_ai_active where user_id=?",
      (row, ignored) -> {
        long value = row.getLong("active_profile_id");
        return row.wasNull() ? null : value;
      },
      userId
    );
    return rows.isEmpty() ? null : rows.get(0);
  }

  private void ensureAiProfileOwner(long id, long userId) {
    if (
      count("select count(*) from os_ai_profile where id=? and user_id=?", id, userId) == 0
    ) throw missing();
  }

  private void setActiveAiProfileInternal(long userId, Long profileId) {
    if (profileId != null) ensureAiProfileOwner(profileId, userId);
    if (
      db.update(
        "update os_ai_active set active_profile_id=? where user_id=?",
        profileId,
        userId
      ) ==
      0
    ) {
      db.update(
        "insert into os_ai_active(user_id,active_profile_id) values(?,?)",
        userId,
        profileId
      );
    }
  }

  private void clearDefaultFlags(long userId, Long keepId) {
    if (keepId == null) {
      db.update("update os_ai_profile set is_default=false where user_id=?", userId);
      return;
    }
    db.update(
      "update os_ai_profile set is_default=false where user_id=? and id<>?",
      userId,
      keepId
    );
  }

  public AiProfilesView aiProfiles() {
    long userId = actor().id();
    List<AiProfileView> profiles = db.query(
      "select * from os_ai_profile where user_id=? order by is_default desc, id asc",
      (row, ignored) -> mapAiProfile(row),
      userId
    );
    Long activeId = activeAiProfileId(userId);
    final Long currentActiveId = activeId;
    if (
      currentActiveId != null &&
      profiles.stream().noneMatch(profile -> profile.id() == currentActiveId)
    ) {
      activeId = null;
      setActiveAiProfileInternal(userId, null);
    }
    return new AiProfilesView(profiles, activeId);
  }

  @Transactional
  public AiProfileView createAiProfile(AiProfileInput input) {
    return saveAiProfile(null, input);
  }

  @Transactional
  public AiProfileView saveAiProfile(Long id, AiProfileInput input) {
    long userId = actor().id();
    String name = input.name().trim();
    String providerId = input.providerId().trim();
    String baseUrl = normalizeAiBaseUrl(input.baseUrl());
    String model = input.model().trim();
    String systemPrompt = input.systemPrompt() == null ? "" : input.systemPrompt();
    String note = input.note() == null ? "" : input.note().trim();
    String environmentTag = input.environmentTag();
    if (!AI_ENVIRONMENT_TAGS.contains(environmentTag)) throw invalid("环境标签无效");
    if (baseUrl.isBlank()) throw invalid("Base URL 不能为空");
    try {
      URI uri = new URI(baseUrl);
      if (uri.getScheme() == null || uri.getHost() == null) throw invalid("Base URL 无效");
      if (!Set.of("https", "http").contains(uri.getScheme())) throw invalid("Base URL 仅支持 http/https");
    } catch (URISyntaxException error) {
      throw invalid("Base URL 无效");
    }
    // Persist-time SSRF guard (same policy as test/chat outbound calls).
    assertSafeAiUrl(baseUrl);
    String stamp = Instant.now().toString();
    boolean makeDefault = Boolean.TRUE.equals(input.isDefault());
    boolean enabled = Boolean.TRUE.equals(input.enabled());
    if (id == null) {
      String apiKey = input.apiKey() == null ? "" : input.apiKey().trim();
      long created = insert(
        "insert into os_ai_profile(user_id,name,provider_id,base_url,api_key,model,system_prompt,environment_tag,enabled,is_default,note,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?)",
        userId,
        name,
        providerId,
        baseUrl,
        apiKey,
        model,
        systemPrompt,
        environmentTag,
        enabled,
        makeDefault,
        note,
        stamp
      );
      if (makeDefault) clearDefaultFlags(userId, created);
      if (activeAiProfileId(userId) == null && enabled) setActiveAiProfileInternal(userId, created);
      audit("ai:create", Long.toString(created));
      return aiProfiles()
        .profiles()
        .stream()
        .filter(profile -> profile.id() == created)
        .findFirst()
        .orElseThrow(AdminService::missing);
    }
    ensureAiProfileOwner(id, userId);
    String existingKey = db.queryForObject(
      "select api_key from os_ai_profile where id=? and user_id=?",
      String.class,
      id,
      userId
    );
    String apiKey = existingKey == null ? "" : existingKey;
    if (Boolean.TRUE.equals(input.clearApiKey())) apiKey = "";
    else if (input.apiKey() != null && !input.apiKey().isBlank()) apiKey = input.apiKey().trim();
    db.update(
      "update os_ai_profile set name=?,provider_id=?,base_url=?,api_key=?,model=?,system_prompt=?,environment_tag=?,enabled=?,is_default=?,note=?,updated_at=? where id=? and user_id=?",
      name,
      providerId,
      baseUrl,
      apiKey,
      model,
      systemPrompt,
      environmentTag,
      enabled,
      makeDefault,
      note,
      stamp,
      id,
      userId
    );
    if (makeDefault) clearDefaultFlags(userId, id);
    else db.update("update os_ai_profile set is_default=false where id=? and user_id=?", id, userId);
    Long activeId = activeAiProfileId(userId);
    if (Objects.equals(activeId, id) && !enabled) setActiveAiProfileInternal(userId, null);
    audit("ai:update", Long.toString(id));
    return aiProfiles()
      .profiles()
      .stream()
      .filter(profile -> profile.id() == id)
      .findFirst()
      .orElseThrow(AdminService::missing);
  }

  @Transactional
  public void deleteAiProfile(long id) {
    long userId = actor().id();
    ensureAiProfileOwner(id, userId);
    if (Objects.equals(activeAiProfileId(userId), id)) setActiveAiProfileInternal(userId, null);
    if (db.update("delete from os_ai_profile where id=? and user_id=?", id, userId) == 0) throw missing();
    audit("ai:delete", Long.toString(id));
  }

  @Transactional
  public AiProfilesView setActiveAiProfile(AiActiveInput input) {
    long userId = actor().id();
    Long profileId = input.activeProfileId();
    if (profileId != null) {
      ensureAiProfileOwner(profileId, userId);
      Boolean enabled = db.queryForObject(
        "select enabled from os_ai_profile where id=? and user_id=?",
        Boolean.class,
        profileId,
        userId
      );
      if (!Boolean.TRUE.equals(enabled)) throw invalid("只能激活已启用的配置");
    }
    setActiveAiProfileInternal(userId, profileId);
    audit("ai:activate", profileId == null ? "" : Long.toString(profileId));
    return aiProfiles();
  }

  private AiProfileTestResult probeAiConnection(String baseUrl, String apiKey) {
    if (apiKey.isBlank()) return new AiProfileTestResult(false, 0, "尚未填写 API Key");
    String normalized = normalizeAiBaseUrl(baseUrl);
    if (normalized.isBlank()) return new AiProfileTestResult(false, 0, "Base URL 不能为空");
    long started = System.nanoTime();
    try {
      assertSafeAiUrl(normalized);
      HttpRequest request = HttpRequest.newBuilder(URI.create(normalized + "/models"))
        .timeout(AI_PROBE_TIMEOUT)
        .header("Authorization", "Bearer " + apiKey)
        .GET()
        .build();
      HttpResponse<String> response = aiHttp.send(request, HttpResponse.BodyHandlers.ofString());
      long latencyMs = (System.nanoTime() - started) / 1_000_000L;
      if (response.statusCode() >= 200 && response.statusCode() < 300) {
        return new AiProfileTestResult(true, latencyMs, "连接成功");
      }
      return new AiProfileTestResult(false, latencyMs, "服务返回 HTTP " + response.statusCode());
    } catch (Exception error) {
      long latencyMs = (System.nanoTime() - started) / 1_000_000L;
      return new AiProfileTestResult(false, latencyMs, "连接失败：" + error.getMessage());
    }
  }

  public AiProfileTestResult testAiProfile(long id) {
    long userId = actor().id();
    ensureAiProfileOwner(id, userId);
    Map<String, Object> row = db.queryForMap(
      "select base_url,api_key from os_ai_profile where id=? and user_id=?",
      id,
      userId
    );
    String baseUrl = String.valueOf(row.get("base_url"));
    String apiKey = row.get("api_key") == null ? "" : String.valueOf(row.get("api_key")).trim();
    return probeAiConnection(baseUrl, apiKey);
  }

  /** Test with form draft values; optional profileId reuses a saved API key when apiKey is blank. */
  public AiProfileTestResult testAiConnection(AiProbeModelsInput input) {
    long userId = actor().id();
    String baseUrl = normalizeAiBaseUrl(input.baseUrl());
    String apiKey = input.apiKey() == null ? "" : input.apiKey().trim();
    if (apiKey.isBlank() && input.profileId() != null) {
      ensureAiProfileOwner(input.profileId(), userId);
      Map<String, Object> row = db.queryForMap(
        "select api_key from os_ai_profile where id=? and user_id=?",
        input.profileId(),
        userId
      );
      apiKey = row.get("api_key") == null ? "" : String.valueOf(row.get("api_key")).trim();
    }
    return probeAiConnection(baseUrl, apiKey);
  }

  private record AiChatPlan(
    long profileId,
    String baseUrl,
    String apiKey,
    String model,
    List<Map<String, String>> messages,
    String actorUsername
  ) {}

  private AiChatPlan planAiChat(AiChatInput input) {
    long userId = actor().id();
    String actorUsername = actor().username();
    AiProfilesView profiles = aiProfiles();
    Long profileId = input.profileId();
    if (profileId == null) profileId = profiles.activeProfileId();
    if (profileId == null) {
      profileId =
        profiles
          .profiles()
          .stream()
          .filter(AiProfileView::enabled)
          .filter(AiProfileView::isDefault)
          .map(AiProfileView::id)
          .findFirst()
          .orElse(null);
    }
    if (profileId == null) {
      profileId =
        profiles
          .profiles()
          .stream()
          .filter(AiProfileView::enabled)
          .map(AiProfileView::id)
          .findFirst()
          .orElse(null);
    }
    if (profileId == null) throw invalid("请先在 AI 接口设置中配置并启用至少一个模型");
    ensureAiProfileOwner(profileId, userId);
    Map<String, Object> row = db.queryForMap(
      "select base_url,api_key,model,system_prompt,enabled from os_ai_profile where id=? and user_id=?",
      profileId,
      userId
    );
    if (!Boolean.TRUE.equals(row.get("enabled"))) throw invalid("当前配置已停用，请先启用或更换配置");
    String baseUrl = normalizeAiBaseUrl(String.valueOf(row.get("base_url")));
    String apiKey = row.get("api_key") == null ? "" : String.valueOf(row.get("api_key")).trim();
    String model = String.valueOf(row.get("model")).trim();
    String systemPrompt = row.get("system_prompt") == null ? "" : String.valueOf(row.get("system_prompt")).trim();
    if (apiKey.isBlank()) throw invalid("当前配置尚未保存 API Key，请先到 AI 接口设置填写");
    if (model.isBlank()) throw invalid("当前配置缺少模型名称");
    List<Map<String, String>> messages = new ArrayList<>();
    if (!systemPrompt.isBlank()) {
      messages.add(Map.of("role", "system", "content", systemPrompt));
    }
    if (input.history() != null) {
      List<AiChatTurn> history = input.history();
      int from = Math.max(0, history.size() - 20);
      for (int index = from; index < history.size(); index++) {
        AiChatTurn turn = history.get(index);
        if (turn == null) continue;
        String role = turn.role() == null ? "" : turn.role().trim();
        String content = turn.content() == null ? "" : turn.content().trim();
        if ((!"user".equals(role) && !"assistant".equals(role)) || content.isBlank()) continue;
        messages.add(Map.of("role", role, "content", content));
      }
    }
    String message = input.message() == null ? "" : input.message().trim();
    if (message.isBlank()) throw invalid("请输入有效消息");
    messages.add(Map.of("role", "user", "content", message));
    return new AiChatPlan(profileId, baseUrl, apiKey, model, messages, actorUsername);
  }

  private Map<String, Object> buildChatPayload(AiChatPlan plan, boolean stream) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("model", plan.model());
    payload.put("messages", plan.messages());
    payload.put("temperature", 0.7);
    if ("LongCat-2.5".equals(plan.model()) &&
      ("https://api.longcat.chat/openai".equalsIgnoreCase(plan.baseUrl()) ||
        "https://api.longcat.chat/openai/v1".equalsIgnoreCase(plan.baseUrl()))) {
      payload.put("thinking", Map.of("type", "disabled"));
    }
    if (stream) payload.put("stream", true);
    return payload;
  }

  private void writeAiAudit(String username, long profileId) {
    db.update(
      "insert into os_audit(actor,action,target,created_at) values(?,?,?,?)",
      username,
      "ai:chat",
      Long.toString(profileId),
      Instant.now().toString()
    );
  }

  private static String extractChatReply(Map<String, Object> body) {
    Object choices = body.get("choices");
    if (choices instanceof List<?> list && !list.isEmpty() && list.get(0) instanceof Map<?, ?> first) {
      Object message = first.get("message");
      if (message instanceof Map<?, ?> messageMap && messageMap.get("content") != null) {
        return String.valueOf(messageMap.get("content")).trim();
      }
      if (first.get("text") != null) {
        return String.valueOf(first.get("text")).trim();
      }
    }
    return "";
  }

  private static String extractStreamDelta(Map<String, Object> body) {
    Object choices = body.get("choices");
    if (!(choices instanceof List<?> list) || list.isEmpty() || !(list.get(0) instanceof Map<?, ?> first)) {
      return "";
    }
    Object delta = first.get("delta");
    if (delta instanceof Map<?, ?> deltaMap && deltaMap.get("content") != null) {
      return String.valueOf(deltaMap.get("content"));
    }
    Object message = first.get("message");
    if (message instanceof Map<?, ?> messageMap && messageMap.get("content") != null) {
      return String.valueOf(messageMap.get("content"));
    }
    if (first.get("text") != null) {
      return String.valueOf(first.get("text"));
    }
    return "";
  }

  public AiChatResult aiChat(AiChatInput input) {
    AiChatPlan plan = planAiChat(input);
    assertSafeAiUrl(plan.baseUrl());
    long started = System.nanoTime();
    try {
      HttpRequest request = HttpRequest.newBuilder(URI.create(plan.baseUrl() + "/chat/completions"))
        .timeout(AI_CHAT_TIMEOUT)
        .header("Authorization", "Bearer " + plan.apiKey())
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(buildChatPayload(plan, false))))
        .build();
      HttpResponse<String> response = aiHttp.send(request, HttpResponse.BodyHandlers.ofString());
      long latencyMs = Math.max(1, (System.nanoTime() - started) / 1_000_000L);
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw invalid("模型调用失败：HTTP " + response.statusCode());
      }
      Map<String, Object> body = json.readValue(response.body(), new TypeReference<Map<String, Object>>() {});
      String reply = extractChatReply(body);
      if (reply.isBlank()) throw invalid("模型未返回有效内容");
      writeAiAudit(plan.actorUsername(), plan.profileId());
      return new AiChatResult(reply, latencyMs, plan.model(), plan.profileId());
    } catch (AdminException error) {
      throw error;
    } catch (Exception error) {
      throw invalid("模型调用失败：" + error.getMessage());
    }
  }

  @FunctionalInterface
  public interface AiChatStreamSink {
    void accept(Map<String, Object> event) throws Exception;
  }

  public Duration aiChatTimeout() {
    return AI_CHAT_TIMEOUT;
  }

  /** Stream OpenAI-compatible chat completions into sink events (delta/done/error). */
  public void aiChatStream(AiChatInput input, AiChatStreamSink sink) throws Exception {
    AiChatPlan plan = planAiChat(input);
    assertSafeAiUrl(plan.baseUrl());
    long started = System.nanoTime();
    StringBuilder reply = new StringBuilder();
    HttpRequest request = HttpRequest.newBuilder(URI.create(plan.baseUrl() + "/chat/completions"))
      .timeout(AI_CHAT_TIMEOUT)
      .header("Authorization", "Bearer " + plan.apiKey())
      .header("Content-Type", "application/json")
      .header("Accept", "text/event-stream")
      .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(buildChatPayload(plan, true))))
      .build();
    HttpResponse<InputStream> response = aiHttp.send(request, HttpResponse.BodyHandlers.ofInputStream());
    if (response.statusCode() < 200 || response.statusCode() >= 300) {
      sink.accept(Map.of("type", "error", "message", "模型调用失败：HTTP " + response.statusCode()));
      return;
    }
    String contentType = response.headers().firstValue("Content-Type").orElse("");
    try (InputStream body = response.body()) {
      if (contentType.contains("application/json") && !contentType.contains("event-stream")) {
        Map<String, Object> parsed = json.readValue(body, new TypeReference<Map<String, Object>>() {});
        String full = extractChatReply(parsed);
        if (full.isBlank()) {
          sink.accept(Map.of("type", "error", "message", "模型未返回有效内容"));
          return;
        }
        reply.append(full);
        Map<String, Object> delta = new LinkedHashMap<>();
        delta.put("type", "delta");
        delta.put("text", full);
        sink.accept(delta);
      } else {
        BufferedReader reader = new BufferedReader(new InputStreamReader(body, StandardCharsets.UTF_8));
        String line;
        while ((line = reader.readLine()) != null) {
          if (line.isBlank() || !line.startsWith("data:")) continue;
          String data = line.substring(5).trim();
          if (data.isEmpty() || "[DONE]".equals(data)) continue;
          Map<String, Object> parsed;
          try {
            parsed = json.readValue(data, new TypeReference<Map<String, Object>>() {});
          } catch (Exception ignored) {
            continue;
          }
          String piece = extractStreamDelta(parsed);
          if (piece == null || piece.isEmpty()) continue;
          reply.append(piece);
          Map<String, Object> delta = new LinkedHashMap<>();
          delta.put("type", "delta");
          delta.put("text", piece);
          sink.accept(delta);
        }
      }
    }
    if (reply.toString().isBlank()) {
      sink.accept(Map.of("type", "error", "message", "模型未返回有效内容"));
      return;
    }
    long latencyMs = Math.max(1, (System.nanoTime() - started) / 1_000_000L);
    writeAiAudit(plan.actorUsername(), plan.profileId());
    Map<String, Object> done = new LinkedHashMap<>();
    done.put("type", "done");
    done.put("reply", reply.toString());
    done.put("latencyMs", latencyMs);
    done.put("model", plan.model());
    done.put("profileId", plan.profileId());
    sink.accept(done);
  }

  public AiProbeModelsView probeAiModels(AiProbeModelsInput input) {
    long userId = actor().id();
    String baseUrl = normalizeAiBaseUrl(input.baseUrl());
    if (baseUrl.isBlank()) throw invalid("Base URL 不能为空");
    String apiKey = input.apiKey() == null ? "" : input.apiKey().trim();
    if (apiKey.isBlank() && input.profileId() != null) {
      ensureAiProfileOwner(input.profileId(), userId);
      Map<String, Object> row = db.queryForMap(
        "select api_key from os_ai_profile where id=? and user_id=?",
        input.profileId(),
        userId
      );
      apiKey = row.get("api_key") == null ? "" : String.valueOf(row.get("api_key")).trim();
    }
    if (apiKey.isBlank()) throw invalid("请先填写 API Key（编辑已保存配置时可留空以使用已存密钥）");
    try {
      assertSafeAiUrl(baseUrl);
      HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/models"))
        .timeout(AI_PROBE_TIMEOUT)
        .header("Authorization", "Bearer " + apiKey)
        .GET()
        .build();
      HttpResponse<String> response = aiHttp.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw invalid("拉取模型失败：HTTP " + response.statusCode());
      }
      Map<String, Object> body = json.readValue(response.body(), new TypeReference<Map<String, Object>>() {});
      Object data = body.get("data");
      List<String> items = new ArrayList<>();
      if (data instanceof List<?> list) {
        for (Object entry : list) {
          if (entry instanceof Map<?, ?> map) {
            Object id = map.get("id");
            if (id != null) {
              String modelId = String.valueOf(id).trim();
              if (!modelId.isBlank() && !items.contains(modelId)) items.add(modelId);
            }
          }
        }
      }
      items.sort(String.CASE_INSENSITIVE_ORDER);
      if (items.isEmpty()) {
        return new AiProbeModelsView(List.of(), "服务未返回可用模型，请手动填写模型名");
      }
      return new AiProbeModelsView(items, "已拉取 " + items.size() + " 个模型");
    } catch (AdminException error) {
      throw error;
    } catch (Exception error) {
      throw invalid("拉取模型失败：" + error.getMessage());
    }
  }

  private AiPromptView mapAiPrompt(ResultSet row) throws SQLException {
    return new AiPromptView(
      row.getLong("id"),
      row.getString("name"),
      row.getString("content"),
      row.getString("variables_json"),
      row.getString("updated_at")
    );
  }

  private AiKnowledgeView mapAiKnowledge(ResultSet row) throws SQLException {
    return new AiKnowledgeView(
      row.getLong("id"),
      row.getString("name"),
      row.getString("source_uri"),
      row.getString("note"),
      row.getString("updated_at")
    );
  }

  private AiCallView mapAiCall(ResultSet row) throws SQLException {
    Object profileId = row.getObject("profile_id");
    Object promptId = row.getObject("prompt_id");
    String errorMessage = row.getString("error_message");
    return new AiCallView(
      row.getLong("id"),
      profileId == null ? null : ((Number) profileId).longValue(),
      promptId == null ? null : ((Number) promptId).longValue(),
      row.getString("model"),
      row.getString("status"),
      row.getLong("latency_ms"),
      errorMessage,
      row.getString("created_at")
    );
  }

  public Map<String, List<AiPromptView>> aiStudioPrompts() {
    if (!aiStudioEnabled) return Map.of("items", List.of());
    long userId = actor().id();
    List<AiPromptView> items = db.query(
      "select * from os_ai_prompt where user_id=? order by id desc",
      (row, ignored) -> mapAiPrompt(row),
      userId
    );
    return Map.of("items", items);
  }

  @Transactional
  public AiPromptView createAiStudioPrompt(AiPromptInput input) {
    requireAiStudioMutate();
    long userId = actor().id();
    String variablesJson = input.variablesJson() == null ? "{}" : input.variablesJson();
    if (variablesJson.length() > 4000) throw invalid("variablesJson 过长");
    String stamp = Instant.now().toString();
    long id = insert(
      "insert into os_ai_prompt(user_id,name,content,variables_json,updated_at) values(?,?,?,?,?)",
      userId,
      input.name().trim(),
      input.content(),
      variablesJson,
      stamp
    );
    audit("ai-studio:prompt:create", Long.toString(id));
    return new AiPromptView(id, input.name().trim(), input.content(), variablesJson, stamp);
  }

  @Transactional
  public AiPromptView saveAiStudioPrompt(long id, AiPromptInput input) {
    requireAiStudioMutate();
    long userId = actor().id();
    String variablesJson = input.variablesJson() == null ? "{}" : input.variablesJson();
    if (variablesJson.length() > 4000) throw invalid("variablesJson 过长");
    String stamp = Instant.now().toString();
    if (
      db.update(
        "update os_ai_prompt set name=?,content=?,variables_json=?,updated_at=? where id=? and user_id=?",
        input.name().trim(),
        input.content(),
        variablesJson,
        stamp,
        id,
        userId
      ) == 0
    ) throw missing();
    audit("ai-studio:prompt:update", Long.toString(id));
    return new AiPromptView(id, input.name().trim(), input.content(), variablesJson, stamp);
  }

  @Transactional
  public void deleteAiStudioPrompt(long id) {
    requireAiStudioMutate();
    long userId = actor().id();
    if (db.update("delete from os_ai_prompt where id=? and user_id=?", id, userId) == 0) throw missing();
    audit("ai-studio:prompt:delete", Long.toString(id));
  }

  public Map<String, List<AiKnowledgeView>> aiStudioKnowledge() {
    if (!aiStudioEnabled) return Map.of("items", List.of());
    long userId = actor().id();
    List<AiKnowledgeView> items = db.query(
      "select * from os_ai_knowledge where user_id=? order by id desc",
      (row, ignored) -> mapAiKnowledge(row),
      userId
    );
    return Map.of("items", items);
  }

  @Transactional
  public AiKnowledgeView createAiStudioKnowledge(AiKnowledgeInput input) {
    requireAiStudioMutate();
    long userId = actor().id();
    String note = input.note() == null ? "" : input.note().trim();
    String stamp = Instant.now().toString();
    long id = insert(
      "insert into os_ai_knowledge(user_id,name,source_uri,note,updated_at) values(?,?,?,?,?)",
      userId,
      input.name().trim(),
      input.sourceUri().trim(),
      note,
      stamp
    );
    audit("ai-studio:knowledge:create", Long.toString(id));
    return new AiKnowledgeView(id, input.name().trim(), input.sourceUri().trim(), note, stamp);
  }

  @Transactional
  public void deleteAiStudioKnowledge(long id) {
    requireAiStudioMutate();
    long userId = actor().id();
    if (db.update("delete from os_ai_knowledge where id=? and user_id=?", id, userId) == 0) throw missing();
    audit("ai-studio:knowledge:delete", Long.toString(id));
  }

  public Map<String, Object> aiStudioCalls(Integer page, Integer size) {
    if (!aiStudioEnabled) {
      int p = page == null || page < 1 ? 1 : page;
      int s = size == null || size < 1 ? 20 : Math.min(size, 100);
      return Map.of("items", List.of(), "total", 0L, "page", p, "size", s);
    }
    long userId = actor().id();
    int p = page == null || page < 1 ? 1 : page;
    int s = size == null || size < 1 ? 20 : Math.min(size, 100);
    long total = count("select count(*) from os_ai_call where user_id=?", userId);
    int offset = (p - 1) * s;
    List<AiCallView> items = db.query(
      "select * from os_ai_call where user_id=? order by id desc limit ? offset ?",
      (row, ignored) -> mapAiCall(row),
      userId,
      s,
      offset
    );
    return Map.of("items", items, "total", total, "page", p, "size", s);
  }

  @Transactional
  public AiCallView createAiStudioCall(AiCallInput input) {
    requireAiStudioMutate();
    long userId = actor().id();
    Long profileId = input.profileId();
    Long promptId = input.promptId();
    if (profileId != null) ensureAiProfileOwner(profileId, userId);
    if (promptId != null) {
      if (
        count("select count(*) from os_ai_prompt where id=? and user_id=?", promptId, userId) == 0
      ) throw missing();
    }
    String errorMessage = input.errorMessage() == null ? null : input.errorMessage().trim();
    if (errorMessage != null && errorMessage.isBlank()) errorMessage = null;
    String stamp = Instant.now().toString();
    long id = insert(
      "insert into os_ai_call(user_id,profile_id,prompt_id,model,status,latency_ms,error_message,created_at) values(?,?,?,?,?,?,?,?)",
      userId,
      profileId,
      promptId,
      input.model().trim(),
      input.status().trim(),
      input.latencyMs(),
      errorMessage,
      stamp
    );
    audit("ai-studio:call:create", Long.toString(id));
    return new AiCallView(
      id,
      profileId,
      promptId,
      input.model().trim(),
      input.status().trim(),
      input.latencyMs(),
      errorMessage,
      stamp
    );
  }

  public Map<String, List<AiToolView>> aiStudioTools() {
    if (!aiStudioEnabled) return Map.of("items", List.of());
    return Map.of("items", AI_STUDIO_TOOLS);
  }

  private void requireCopilot() {
    if (!copilotEnabled) throw missing();
  }

  public Map<String, List<PluginView>> adminPlugins() {
    if (!pluginsEnabled) return Map.of("items", List.of());
    return Map.of(
      "items",
      List.of(
        new PluginView("audit-bridge", "审计桥接插件", true, "0.1.0"),
        new PluginView("menu-sync", "菜单同步插件", false, "0.0.9")
      )
    );
  }

  public Map<String, List<WebhookView>> adminWebhooks() {
    if (!webhooksEnabled) return Map.of("items", List.of());
    return Map.of(
      "items",
      List.of(
        new WebhookView("user-created", "用户创建通知", true, "1.0.0"),
        new WebhookView("audit-export", "审计导出钩子", false, "0.2.0")
      )
    );
  }

  public Map<String, List<MessageChannelView>> adminMessageChannels() {
    if (!messageChannelEnabled) return Map.of("items", List.of());
    return Map.of(
      "items",
      List.of(
        new MessageChannelView("in-app", "站内信", true, "internal"),
        new MessageChannelView("sms-demo", "短信演示", false, "aliyun-sms"),
        new MessageChannelView("wechat-mp", "微信模板消息", true, "wechat")
      )
    );
  }

  public Map<String, List<SsoProviderView>> ssoProviders() {
    if (!ssoEnabled) return Map.of("items", List.of());
    return Map.of(
      "items",
      List.of(
        new SsoProviderView("oidc-demo", "OIDC 演示", true),
        new SsoProviderView("saml-demo", "SAML 演示", false)
      )
    );
  }

  public CopilotChatResult copilotChat(CopilotChatInput input) {
    requireCopilot();
    String message = input.message().trim();
    long started = System.nanoTime();
    AiProfilesView profiles = aiProfiles();
    AiProfileView active = null;
    if (profiles.activeProfileId() != null) {
      active =
        profiles.profiles().stream()
          .filter(item -> Objects.equals(item.id(), profiles.activeProfileId()))
          .findFirst()
          .orElse(null);
    }
    String prefix = active != null && active.enabled() ? "【" + active.model() + "】" : "【演示】";
    String reply = prefix + " 已收到：" + (message.length() > 500 ? message.substring(0, 500) : message);
    long latencyMs = (System.nanoTime() - started) / 1_000_000L;
    if (latencyMs < 1) latencyMs = 1;
    return new CopilotChatResult(reply, latencyMs);
  }
}
