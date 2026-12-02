package com.example.app.modules.database;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.app.modules.database.DatabaseSettingsStore.Profile;
import com.example.app.modules.database.DatabaseSettingsStore.Snapshot;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;

class DatabaseSettingsStoreTest {

  @TempDir
  Path directory;

  @Test
  void restartWorkerKeepsTheJvmAliveWhenStartedFromARequestThread() throws Exception {
    var workerIsDaemon = new CompletableFuture<Boolean>();
    var activation = new DatabaseSettingsService.Activation(UUID.randomUUID(),
      () -> workerIsDaemon.complete(Thread.currentThread().isDaemon()));
    var request = new Thread(() -> DatabaseSettingsService.start(activation));
    request.setDaemon(true);
    request.start();
    assertThat(workerIsDaemon.get(3, TimeUnit.SECONDS)).isFalse();
  }

  @Test
  void pendingSettingsAreIsolatedUntilPersistedAndReloadWithNewSessionCookie() throws Exception {
    Path file = directory.resolve("database-connections.json");
    var postgres = new Profile("postgresql", "127.0.0.1", 5432, "multiendstack", "app", "postgres-test", "prefer");
    var mysql = new Profile("mysql", "127.0.0.1", 3306, "multiendstack", "app", "mysql-test", "require");
    UUID first = UUID.randomUUID();
    Snapshot old = new Snapshot(Map.of("postgresql", postgres), "postgresql", first);
    DatabaseSettingsStore.write(file, old);

    UUID second = UUID.randomUUID();
    Snapshot pending = DatabaseSettingsStore.read(file).afterActivation(mysql, second);
    var candidate = environment(file);
    DatabaseSettingsStore.apply(candidate, pending);
    assertThat(candidate.getProperty("spring.datasource.url")).isEqualTo(mysql.jdbcUrl());
    assertThat(candidate.getProperty("spring.liquibase.url")).isEqualTo(mysql.jdbcUrl());
    assertThat(DatabaseSettingsStore.read(file).active()).isEqualTo(postgres);

    DatabaseSettingsStore.write(file, pending);
    var restarted = environment(file);
    DatabaseSettingsStore.apply(restarted, null);
    assertThat(restarted.getProperty("spring.datasource.username")).isEqualTo("app");
    assertThat(restarted.getProperty("spring.datasource.url")).isEqualTo(mysql.jdbcUrl());
    assertThat(DatabaseSettingsStore.read(file).profiles()).containsKeys("postgresql", "mysql");
    assertThat(restarted.getProperty("server.servlet.session.cookie.name")).isEqualTo(
      "MULTIENDSTACK_db_" + second.toString().replace("-", "")
    );
    if (Files.getFileStore(directory).supportsFileAttributeView("posix")) {
      assertThat(Files.getPosixFilePermissions(file)).isEqualTo(PosixFilePermissions.fromString("rw-------"));
    }
  }

  private StandardEnvironment environment(Path file) {
    var environment = new StandardEnvironment();
    environment.getPropertySources().addFirst(new MapPropertySource("test", Map.of(
      "MULTIENDSTACK_DB_CONFIG_FILE", file.toString(),
      "server.servlet.session.cookie.name", "MULTIENDSTACK"
    )));
    return environment;
  }
}
