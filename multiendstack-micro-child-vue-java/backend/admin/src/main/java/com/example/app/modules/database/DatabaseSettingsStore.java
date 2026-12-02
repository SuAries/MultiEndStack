package com.example.app.modules.database;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.core.env.MapPropertySource;

public final class DatabaseSettingsStore {

  private static final ObjectMapper JSON = new ObjectMapper();

  private DatabaseSettingsStore() {}

  public record Profile(
    String engine, String host, int port, String database, String username, String password, String tlsMode
  ) {

    String jdbcUrl() {
      String address = host.contains(":") ? "[" + host + "]" : host;
      String ssl = switch (tlsMode) {
        case "require" -> engine.equals("mysql") ? "REQUIRED" : "require";
        case "verify" -> engine.equals("mysql") ? "VERIFY_IDENTITY" : "verify-full";
        default -> engine.equals("mysql") ? "PREFERRED" : "prefer";
      };
      String options = engine.equals("mysql")
        ? "sslMode=" + ssl + "&serverTimezone=UTC&connectTimeout=6000"
        : "sslmode=" + ssl + "&connectTimeout=6&loginTimeout=8";
      return "jdbc:" + engine + "://" + address + ":" + port + "/" + database + "?" + options;
    }

    boolean sameConnection(Profile other) {
      return other != null && engine.equals(other.engine) && host.equalsIgnoreCase(other.host)
        && port == other.port && database.equals(other.database) && username.equals(other.username);
    }
  }

  public record Snapshot(Map<String, Profile> profiles, String activeEngine, UUID revision) {

    public Snapshot {
      profiles = profiles == null ? Map.of() : Map.copyOf(profiles);
      if (activeEngine != null && (!profiles.containsKey(activeEngine) || revision == null)) {
        throw new IllegalArgumentException("Active database settings are incomplete");
      }
    }

    Profile active() {
      return activeEngine == null ? null : profiles.get(activeEngine);
    }

    Snapshot afterActivation(Profile profile, UUID id) {
      var next = new LinkedHashMap<>(profiles);
      next.put(profile.engine(), profile);
      return new Snapshot(next, profile.engine(), id);
    }
  }

  static Path file(Environment environment) {
    return Path.of(environment.getProperty("MULTIENDSTACK_DB_CONFIG_FILE", "./data/database-connections.json"))
      .toAbsolutePath().normalize();
  }

  static Snapshot read(Path path) {
    if (Files.notExists(path)) return new Snapshot(Map.of(), null, null);
    try {
      return JSON.readValue(path.toFile(), Snapshot.class);
    } catch (IOException error) {
      throw new IllegalStateException("Unable to read MultiEndStack database settings");
    }
  }

  static void write(Path path, Snapshot snapshot) throws IOException {
    Path directory = Files.createDirectories(path.getParent());
    Path pending = Files.getFileStore(directory).supportsFileAttributeView("posix")
      ? Files.createTempFile(directory, ".database-", ".tmp", PosixFilePermissions.asFileAttribute(
          PosixFilePermissions.fromString("rw-------")
        ))
      : Files.createTempFile(directory, ".database-", ".tmp");
    try {
      JSON.writeValue(pending.toFile(), snapshot);
      Files.move(pending, path, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    } finally {
      Files.deleteIfExists(pending);
    }
  }

  static void verifyWritable(Path path) {
    try {
      Path parent = Files.createDirectories(path.getParent());
      if (!Files.isWritable(parent) || (Files.exists(path) && !Files.isWritable(path))) {
        throw new IOException("Database settings file is not writable");
      }
    } catch (IOException error) {
      throw new IllegalStateException("Database settings file is not writable");
    }
  }

  public static void apply(ConfigurableEnvironment environment, Snapshot pending) {
    Snapshot snapshot = pending == null ? read(file(environment)) : pending;
    Profile active = snapshot.active();
    if (active == null) return;
    String jdbcUrl = active.jdbcUrl();
    String cookie = environment.getProperty("server.servlet.session.cookie.name", "JSESSIONID");
    environment.getPropertySources().addFirst(new MapPropertySource("multiendstackDatabaseSettings", Map.of(
      "spring.datasource.url", jdbcUrl,
      "spring.datasource.username", active.username(),
      "spring.datasource.password", active.password(),
      "spring.liquibase.url", jdbcUrl,
      "spring.liquibase.user", active.username(),
      "spring.liquibase.password", active.password(),
      "server.servlet.session.cookie.name", cookie + "_db_" + snapshot.revision().toString().replace("-", "")
    )));
  }

  static String engine(String url) {
    if (url.startsWith("jdbc:postgresql:")) return "postgresql";
    if (url.startsWith("jdbc:mysql:")) return "mysql";
    if (url.startsWith("jdbc:h2:")) return "h2";
    return "unknown";
  }

  static Profile startupProfile(Environment environment) {
    String url = environment.getProperty("spring.datasource.url", "");
    String engine = engine(url);
    if (!engine.equals("postgresql") && !engine.equals("mysql")) return null;
    try {
      URI uri = URI.create(url.substring(5));
      if (uri.getHost() == null || uri.getPath() == null || !uri.getPath().matches("/[^/]+")) return null;
      String host = bareHost(uri.getHost());
      int port = uri.getPort() > 0 ? uri.getPort() : engine.equals("mysql") ? 3306 : 5432;
      return new Profile(engine, host, port, uri.getPath().substring(1),
        environment.getProperty("spring.datasource.username", ""),
        environment.getProperty("spring.datasource.password", ""), startupTls(uri));
    } catch (IllegalArgumentException error) {
      return null;
    }
  }

  static String bareHost(String host) {
    return host.startsWith("[") && host.endsWith("]") ? host.substring(1, host.length() - 1) : host;
  }

  private static String startupTls(URI uri) {
    String query = uri.getRawQuery();
    if (query == null) return "prefer";
    for (String item : query.split("&")) {
      if (item.equalsIgnoreCase("sslmode=required") || item.equalsIgnoreCase("sslmode=require")) {
        return "require";
      }
      if (item.equalsIgnoreCase("sslmode=verify_identity") || item.equalsIgnoreCase("sslmode=verify-full")) {
        return "verify";
      }
    }
    return "prefer";
  }
}
