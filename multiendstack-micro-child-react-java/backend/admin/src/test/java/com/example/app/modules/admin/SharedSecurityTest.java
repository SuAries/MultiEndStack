package com.example.app.modules.admin;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest(properties = {
  "spring.datasource.url=${MULTIENDSTACK_TEST_DB_URL:jdbc:h2:mem:shared-security;DB_CLOSE_DELAY=-1}",
  "spring.datasource.username=${MULTIENDSTACK_TEST_DB_USERNAME:sa}",
  "spring.datasource.password=${MULTIENDSTACK_TEST_DB_PASSWORD:}",
  "multiendstack.session.store=jdbc", "server.servlet.session.cookie.secure=false",
  "multiendstack.bootstrap.username=admin", "multiendstack.bootstrap.password=TestOnly-local-2026!"
})
@AutoConfigureMockMvc
class SharedSecurityTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  private Cookie cookie(MvcResult result) {
    String header = result.getResponse().getHeaders("Set-Cookie").stream().filter(value -> value.startsWith("JSESSIONID=")).reduce((first, last) -> last).orElseThrow();
    return new Cookie("JSESSIONID", header.substring("JSESSIONID=".length(), header.indexOf(';')));
  }

  @Test
  void jdbcSessionRotatesPersistsAcrossRequestsAndInvalidatesOnLogout() throws Exception {
    var first = mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk()).andReturn();
    Cookie anonymous = cookie(first);
    String token = json.readTree(first.getResponse().getContentAsString()).get("token").asText();
    var signedIn = mvc.perform(post("/api/auth/login").cookie(anonymous).header("X-CSRF-TOKEN", token)
      .contentType("application/json").content("{\"username\":\"admin\",\"password\":\"TestOnly-local-2026!\"}"))
      .andExpect(status().isOk()).andReturn();
    Cookie authenticated = cookie(signedIn);
    assertThat(authenticated.getValue()).isNotEqualTo(anonymous.getValue());
    mvc.perform(get("/api/auth/me").cookie(anonymous)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/me").cookie(authenticated)).andExpect(status().isOk()).andExpect(jsonPath("$.user.username").value("admin"));
    var fresh = mvc.perform(get("/api/auth/csrf").cookie(authenticated)).andExpect(status().isOk()).andReturn();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM OS_SESSION_ATTRIBUTES", Integer.class)).isPositive();
    token = json.readTree(fresh.getResponse().getContentAsString()).get("token").asText();
    mvc.perform(post("/api/auth/logout").cookie(authenticated).header("X-CSRF-TOKEN", token)).andExpect(status().isNoContent());
    mvc.perform(get("/api/auth/me").cookie(authenticated)).andExpect(status().isUnauthorized());
  }

  @Test
  void sharedLimiterReservesOnlyFiveConcurrentAttemptsAndCanReset() throws Exception {
    String key = "127.0.0.1:limit-" + UUID.randomUUID();
    LoginAttempts first = new LoginAttempts(jdbc), second = new LoginAttempts(jdbc);
    var pool = Executors.newFixedThreadPool(8);
    try {
      List<Callable<Boolean>> calls = java.util.stream.IntStream.range(0, 8).mapToObj(index -> (Callable<Boolean>) () -> {
        try { (index % 2 == 0 ? first : second).check(key); return true; }
        catch (AdminException blocked) { assertThat(blocked.status()).isEqualTo(429); return false; }
      }).toList();
      int admitted = 0;
      for (var future : pool.invokeAll(calls)) if (future.get()) admitted++;
      assertThat(admitted).isEqualTo(5);
      first.clear(key);
      second.check(key);
      second.clear(key);
    } finally { pool.shutdownNow(); }
  }
}
