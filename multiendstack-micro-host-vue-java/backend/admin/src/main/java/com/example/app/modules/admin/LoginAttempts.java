package com.example.app.modules.admin;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Atomically reserves login attempts in the shared application database. */
@Component
public class LoginAttempts {

  private final JdbcTemplate jdbc;
  private final TransactionTemplate transactions;
  private final Clock clock = Clock.systemUTC();
  private static final long WINDOW = 600_000;

  @Autowired
  public LoginAttempts(JdbcTemplate jdbc, PlatformTransactionManager transactionManager) {
    this.jdbc = jdbc;
    this.transactions = new TransactionTemplate(java.util.Objects.requireNonNull(transactionManager));
    this.transactions.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  LoginAttempts(JdbcTemplate jdbc) {
    this(jdbc, new DataSourceTransactionManager(java.util.Objects.requireNonNull(jdbc.getDataSource())));
  }

  private String hash(String key) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
  }

  public void check(String key) {
    String id = hash(key);
    transactions.executeWithoutResult(ignored -> reserve(id));
  }

  private void reserve(String id) {
    jdbc.queryForObject("SELECT id FROM os_security_lock WHERE id=2 FOR UPDATE", Integer.class);
    long now = clock.millis();
    jdbc.update("DELETE FROM os_login_attempt WHERE window_start <= ?", now - WINDOW);
    if (jdbc.queryForObject("SELECT COUNT(*) FROM os_login_attempt", Integer.class) >= 10_000 &&
      jdbc.queryForObject("SELECT COUNT(*) FROM os_login_attempt WHERE attempt_key=?", Integer.class, id) == 0) {
      throw new AdminException(429, "LOGIN_LIMIT", "登录请求繁忙，请稍后重试");
    }
    if (jdbc.queryForObject("SELECT COUNT(*) FROM os_login_attempt WHERE attempt_key=?", Integer.class, id) == 0) {
      jdbc.update("INSERT INTO os_login_attempt(attempt_key,failures,window_start) VALUES(?,0,?)", id, now);
    }
    if (jdbc.update("UPDATE os_login_attempt SET failures=failures+1 WHERE attempt_key=? AND failures<5", id) == 0) {
      throw new AdminException(429, "LOGIN_LIMIT", "尝试次数过多，请十分钟后再试");
    }
  }

  public void clear(String key) {
    transactions.executeWithoutResult(ignored -> {
      jdbc.queryForObject("SELECT id FROM os_security_lock WHERE id=2 FOR UPDATE", Integer.class);
      jdbc.update("DELETE FROM os_login_attempt WHERE attempt_key=?", hash(key));
    });
  }
}
