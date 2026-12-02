package com.example.app.modules.database;

import com.example.app.Application;
import com.example.app.modules.admin.AdminException;
import com.example.app.modules.database.DatabaseSettingsStore.Profile;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import liquibase.integration.spring.SpringLiquibase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.autoconfigure.liquibase.LiquibaseProperties;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.stereotype.Service;

@Service
public class DatabaseSettingsService {

  public record Input(
    @NotBlank @Pattern(regexp = "postgresql|mysql") String engine,
    @NotBlank @Size(max = 253) String host,
    @NotNull @Min(1) @Max(65535) Integer port,
    @NotBlank @Pattern(regexp = "[A-Za-z0-9_][A-Za-z0-9_-]{0,63}") String database,
    @NotBlank @Size(max = 128) @Pattern(regexp = "[^\\p{Cntrl}]+") String username,
    @Size(max = 512) String password,
    @NotBlank @Pattern(regexp = "prefer|require|verify") String tlsMode
  ) {}

  public record ConnectionView(
    String engine, String host, int port, String database, String username, String tlsMode, boolean hasPassword
  ) {}

  public record View(
    String activeEngine, ConnectionView activeConnection, Map<String, ConnectionView> profiles
  ) {}

  public record TestResult(long latencyMs) {}

  public record SwitchState(UUID id, String status, String message) {}

  record Activation(UUID id, Runnable action) {}

  private static final Logger LOG = LoggerFactory.getLogger("multiendstack");
  private static final AtomicReference<SwitchState> STATE = new AtomicReference<>();

  private final ConfigurableApplicationContext context;
  private final Environment environment;
  private final String[] args;
  private final Path file;

  public DatabaseSettingsService(ConfigurableApplicationContext context, ApplicationArguments arguments) {
    this.context = context;
    this.environment = context.getEnvironment();
    this.args = arguments.getSourceArgs();
    this.file = DatabaseSettingsStore.file(environment);
  }

  public View view() {
    var snapshot = DatabaseSettingsStore.read(file);
    var profiles = new LinkedHashMap<String, ConnectionView>();
    snapshot.profiles().forEach((engine, profile) -> profiles.put(engine, publicView(profile)));
    var active = DatabaseSettingsStore.startupProfile(environment);
    if (active != null) profiles.putIfAbsent(active.engine(), publicView(active));
    return new View(DatabaseSettingsStore.engine(environment.getProperty("spring.datasource.url", "")),
      publicView(active), profiles);
  }

  public TestResult test(Input input) {
    return new TestResult(checkConnection(resolve(input)));
  }

  Activation prepare(Input input) {
    Profile profile = resolve(input);
    checkConnection(profile);
    try {
      DatabaseSettingsStore.verifyWritable(file);
    } catch (IllegalStateException error) {
      throw new AdminException(400, "DATABASE_SETTINGS_NOT_WRITABLE", "数据库配置文件不可写，请检查服务端配置目录");
    }
    UUID id = UUID.randomUUID();
    SwitchState next = new SwitchState(id, "switching", "正在验证并切换数据库");
    SwitchState previous = STATE.get();
    if (!context.isActive() || (previous != null && previous.status().equals("switching"))
      || !STATE.compareAndSet(previous, next)) {
      throw new AdminException(409, "DATABASE_SWITCH_BUSY", "数据库正在切换，请稍后重试");
    }
    return new Activation(id, () -> activate(id, profile));
  }

  static void start(Activation activation) {
    Thread worker = new Thread(activation.action(), "multiendstack-database-switch");
    // Tomcat request threads are daemons. Keep the JVM alive between the two contexts.
    worker.setDaemon(false);
    worker.setContextClassLoader(Application.class.getClassLoader());
    try {
      worker.start();
    } catch (RuntimeException error) {
      finish(activation.id(), "failed", "无法启动数据库切换。当前连接继续使用");
    }
  }

  static void cancel(Activation activation) {
    finish(activation.id(), "failed", "数据库切换未开始。当前连接继续使用");
  }

  public static SwitchState status(UUID id) {
    SwitchState state = STATE.get();
    return state != null && id.equals(state.id())
      ? state
      : new SwitchState(id, "unknown", "未找到本次数据库切换记录");
  }

  private void activate(UUID id, Profile profile) {
    ConfigurableApplicationContext replacement = null;
    boolean shuttingDown = false;
    try {
      var pending = DatabaseSettingsStore.read(file).afterActivation(profile, id);
      migrate(profile);
      shuttingDown = true;
      context.close();
      replacement = Application.start(args, pending);
      DatabaseSettingsStore.write(file, pending);
      finish(id, "active", "数据库已切换，请重新登录");
    } catch (Exception error) {
      LOG.error("数据库切换失败 [{}]", error.getClass().getSimpleName());
      if (shuttingDown) {
        if (replacement != null) replacement.close();
        try {
          if (!context.isActive()) Application.start(args, null);
        } catch (Exception rollbackError) {
          LOG.error("原数据库重启失败 [{}]", rollbackError.getClass().getSimpleName());
          finish(id, "failed", "切换失败，原数据库配置已保留。请重新启动应用");
          return;
        }
      }
      finish(id, "failed", "数据库切换失败，已保留原连接。请检查数据库权限和迁移日志");
    }
  }

  private void migrate(Profile profile) throws Exception {
    SpringLiquibase current = context.getBeanProvider(SpringLiquibase.class).getIfAvailable();
    if (current == null) return;
    LiquibaseProperties options = Binder.get(environment).bind("spring.liquibase",
      Bindable.of(LiquibaseProperties.class)).orElseGet(LiquibaseProperties::new);
    if (options.isDropFirst()) {
      throw new IllegalStateException("Database activation requires non-destructive migrations");
    }
    SpringLiquibase candidate = new SpringLiquibase();
    candidate.setResourceLoader(context);
    candidate.setDataSource(new DriverManagerDataSource(profile.jdbcUrl(), profile.username(), profile.password()));
    candidate.setChangeLog(current.getChangeLog());
    candidate.setDefaultSchema(current.getDefaultSchema());
    candidate.setLiquibaseSchema(current.getLiquibaseSchema());
    candidate.setLiquibaseTablespace(current.getLiquibaseTablespace());
    candidate.setDatabaseChangeLogTable(current.getDatabaseChangeLogTable());
    candidate.setDatabaseChangeLogLockTable(current.getDatabaseChangeLogLockTable());
    candidate.setContexts(current.getContexts());
    candidate.setLabelFilter(current.getLabelFilter());
    candidate.setTag(current.getTag());
    candidate.setChangeLogParameters(options.getParameters());
    candidate.setCustomizer(current.getCustomizer());
    candidate.afterPropertiesSet();
  }

  private Profile resolve(Input input) {
    String host = DatabaseSettingsStore.bareHost(input.host().trim()).toLowerCase(Locale.ROOT);
    String uriHost = host.contains(":") ? "[" + host + "]" : host;
    try {
      URI address = new URI("tcp", null, uriHost, input.port(), "/", null, null);
      if (address.getHost() == null || !host.equals(DatabaseSettingsStore.bareHost(address.getHost()))
        || address.getPort() != input.port() || !"/".equals(address.getPath())
        || address.getUserInfo() != null || address.getQuery() != null || address.getFragment() != null) {
        throw new URISyntaxException(host, "Invalid host");
      }
    } catch (URISyntaxException error) {
      throw new AdminException(400, "INVALID_DATABASE_HOST", "请输入有效的数据库主机名或 IP 地址");
    }

    var profile = new Profile(input.engine(), host, input.port(), input.database(), input.username().trim(),
      input.password() == null ? "" : input.password(), input.tlsMode());
    if (!profile.password().isEmpty()) return profile;
    Profile stored = DatabaseSettingsStore.read(file).profiles().get(profile.engine());
    Profile startup = DatabaseSettingsStore.startupProfile(environment);
    String password = profile.sameConnection(stored) ? stored.password()
      : profile.sameConnection(startup) ? startup.password() : "";
    return new Profile(profile.engine(), profile.host(), profile.port(), profile.database(), profile.username(),
      password, profile.tlsMode());
  }

  private static long checkConnection(Profile profile) {
    long start = System.nanoTime();
    String timeout = profile.engine().equals("mysql") ? "&socketTimeout=6000" : "&socketTimeout=6";
    try (var connection = DriverManager.getConnection(profile.jdbcUrl() + timeout, profile.username(), profile.password())) {
      if (!connection.isValid(4)) {
        throw new AdminException(400, "DATABASE_CONNECTION_FAILED", "数据库连接未通过校验");
      }
      return Math.max(1, Duration.ofNanos(System.nanoTime() - start).toMillis());
    } catch (SQLException error) {
      String sqlState = error.getSQLState();
      String message = "无法连接数据库，请检查地址、端口、账号密码及 TLS 设置";
      if (sqlState != null && sqlState.startsWith("28")) message = "数据库拒绝登录，请检查账号和密码";
      if ("3D000".equals(sqlState) || error.getErrorCode() == 1049) message = "数据库不存在，请先创建目标数据库";
      throw new AdminException(400, "DATABASE_CONNECTION_FAILED", message);
    }
  }

  private static ConnectionView publicView(Profile profile) {
    return profile == null ? null : new ConnectionView(profile.engine(), profile.host(), profile.port(),
      profile.database(), profile.username(), profile.tlsMode(), !profile.password().isEmpty());
  }

  private static void finish(UUID id, String status, String message) {
    STATE.updateAndGet(current -> current != null && current.id().equals(id)
      ? new SwitchState(id, status, message)
      : current);
  }
}
