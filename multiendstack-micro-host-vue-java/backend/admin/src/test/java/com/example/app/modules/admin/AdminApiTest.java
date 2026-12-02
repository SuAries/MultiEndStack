package com.example.app.modules.admin;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.availability.AvailabilityChangeEvent;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest(
  properties = {
    "spring.datasource.url=${MULTIENDSTACK_TEST_DB_URL:jdbc:h2:mem:admin-test;DB_CLOSE_DELAY=-1}",
    "spring.datasource.username=${MULTIENDSTACK_TEST_DB_USERNAME:sa}",
    "spring.datasource.password=${MULTIENDSTACK_TEST_DB_PASSWORD:}",
    "multiendstack.bootstrap.username=admin",
    "multiendstack.bootstrap.password=TestOnly-local-2026!",
  }
)
@AutoConfigureMockMvc
class AdminApiTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @Autowired
  ConfigurableApplicationContext context;

  private record Login(MockHttpSession session, String token) {}

  private Login csrf(MockHttpSession session) throws Exception {
    var request = get("/api/auth/csrf");
    if (session != null) request.session(session);
    MvcResult result = mvc.perform(request).andExpect(status().isOk()).andReturn();
    return new Login(
      (MockHttpSession) result.getRequest().getSession(),
      json.readTree(result.getResponse().getContentAsString()).get("token").asText()
    );
  }

  private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder request, Login login) {
    return request.session(login.session()).header("X-CSRF-TOKEN", login.token());
  }

  private Login login(String username, String password) throws Exception {
    Login initial = csrf(null);
    mvc
      .perform(
        auth(post("/api/auth/login"), initial)
          .contentType("application/json")
          .content(json.writeValueAsString(Map.of("username", username, "password", password)))
      )
      .andExpect(status().isOk());
    return csrf(initial.session());
  }

  private Login admin() throws Exception {
    return login("admin", "TestOnly-local-2026!");
  }

  private JsonNode body(MvcResult result) throws Exception {
    return json.readTree(result.getResponse().getContentAsString());
  }

  private MvcResult mutation(
    MockHttpServletRequestBuilder request,
    Login login,
    Object value,
    int status
  ) throws Exception {
    return mvc
      .perform(
        auth(request, login).contentType("application/json").content(json.writeValueAsString(value))
      )
      .andExpect(status().is(status))
      .andReturn();
  }

  private Map<String, Object> user(String username, List<String> roles) {
    return new HashMap<>(
      Map.of(
        "username",
        username,
        "displayName",
        "测试用户",
        "email",
        username + "@example.test",
        "password",
        "TestOnly-viewer-2026!",
        "enabled",
        true,
        "roles",
        roles
      )
    );
  }

  @Test
  void databaseSettingsRequirePermissionAndValidateTheTarget() throws Exception {
    mvc.perform(get("/api/admin/database")).andExpect(status().isUnauthorized());
    Login admin = admin();
    mvc.perform(auth(get("/api/admin/database"), admin))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.activeEngine").exists())
      .andExpect(jsonPath("$.activeConnection.password").doesNotExist());

    var form = Map.of("engine", "postgresql", "host", "not-a-host/path", "port", 5432,
      "database", "multiendstack", "username", "multiendstack", "password", "test-password", "tlsMode", "prefer");
    mvc.perform(auth(post("/api/admin/database/test"), admin)
      .contentType("application/json").content(json.writeValueAsString(form)))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.code").value("INVALID_DATABASE_HOST"));

    String username = "dbsettingsviewer";
    long id = body(mutation(post("/api/admin/users"), admin, user(username, List.of("viewer")), 201))
      .get("id").asLong();
    try {
      Login viewer = login(username, "TestOnly-viewer-2026!");
      mvc.perform(auth(get("/api/admin/database"), viewer)).andExpect(status().isForbidden());
      mutation(post("/api/admin/database/activate"), viewer, form, 403);
    } finally {
      mvc.perform(auth(delete("/api/admin/users/" + id), admin)).andExpect(status().isNoContent());
    }
  }

  @Test
  void firstDepartmentCreateKeepsSeedAndUsesNewIdentity() throws Exception {
    Login admin = admin();
    var created = mutation(
      post("/api/admin/departments"),
      admin,
      Map.of("name", "Identity regression department", "sortOrder", 20, "enabled", true),
      201
    );
    long id = body(created).get("id").asLong();
    assertThat(id).isGreaterThan(1);
    try {
      mvc
        .perform(auth(get("/api/admin/departments"), admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.id == 1)].name").value("默认部门"));
    } finally {
      mvc.perform(auth(delete("/api/admin/departments/" + id), admin)).andExpect(status().isNoContent());
    }
  }

  @Test
  void healthWaitsForApplicationInitialization() throws Exception {
    AvailabilityChangeEvent.publish(context, ReadinessState.REFUSING_TRAFFIC);
    try {
      mvc
        .perform(get("/api/health"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.status").value("STARTING"));
    } finally {
      AvailabilityChangeEvent.publish(context, ReadinessState.ACCEPTING_TRAFFIC);
    }
    mvc
      .perform(get("/api/health"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.status").value("UP"));
  }

  @Test
  void loginRequiresCsrfAndUsesServerSession() throws Exception {
    mvc.perform(get("/api/admin/users")).andExpect(status().isUnauthorized());
    mvc
      .perform(
        post("/api/auth/login")
          .contentType("application/json")
          .content("{\"username\":\"admin\",\"password\":\"TestOnly-local-2026!\"}")
      )
      .andExpect(status().isForbidden());
    Login admin = admin();
    mvc
      .perform(get("/api/auth/me").session(admin.session()))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.user.roles[0]").value("admin"))
      .andExpect(jsonPath("$.user.password").doesNotExist())
      .andExpect(jsonPath("$.user.authVersion").doesNotExist());
    mvc.perform(auth(post("/api/auth/logout"), admin)).andExpect(status().isNoContent());
    mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
  }

  @Test
  void rbacRejectsWritesAndRevocationAppliesToExistingSession() throws Exception {
    Login admin = admin();
    long roleId = body(
      mutation(
        post("/api/admin/roles"),
        admin,
        Map.of(
          "code",
          "rbac-test",
          "name",
          "测试只读",
          "permissions",
          List.of("dashboard:read", "users:read")
        ),
        201
      )
    )
      .get("id")
      .asLong();
    mutation(post("/api/admin/users"), admin, user("rbac_user", List.of("rbac-test")), 201);
    Login viewer = login("rbac_user", "TestOnly-viewer-2026!");
    mvc.perform(get("/api/admin/users").session(viewer.session())).andExpect(status().isOk());
    mutation(post("/api/admin/users"), viewer, user("forbidden_user", List.of("viewer")), 403);
    mvc
      .perform(get("/api/admin/roles").session(viewer.session()))
      .andExpect(status().isForbidden());
    mvc
      .perform(get("/api/admin/audit").session(viewer.session()))
      .andExpect(status().isForbidden());
    mutation(
      put("/api/admin/roles/" + roleId),
      admin,
      Map.of("code", "rbac-test", "name", "已撤权", "permissions", List.of("dashboard:read")),
      204
    );
    mvc
      .perform(get("/api/admin/users").session(viewer.session()))
      .andExpect(status().isForbidden());
  }

  @Test
  void userCrudSettingsAndPasswordInvalidationUseDatabase() throws Exception {
    Login admin = admin();
    Map<String, Object> input = user("crud_account", List.of("viewer"));
    long id = body(mutation(post("/api/admin/users"), admin, input, 201))
      .get("id")
      .asLong();
    input.put("displayName", "修改后的用户");
    input.put("password", "");
    mutation(put("/api/admin/users/" + id), admin, input, 204);
    mvc
      .perform(get("/api/admin/users?q=crud_account").session(admin.session()))
      .andExpect(jsonPath("$.items[0].displayName").value("修改后的用户"))
      .andExpect(jsonPath("$.items[0].passwordHash").doesNotExist());
    Login viewer = login("crud_account", "TestOnly-viewer-2026!");
    mutation(
      put("/api/me/settings"),
      viewer,
      Map.of(
        "theme",
        "dark",
        "accent",
        "#00aa77",
        "layout",
        "horizontal",
        "tags",
        false,
        "dense",
        true
      ),
      200
    );
    mvc
      .perform(get("/api/me/settings").session(viewer.session()))
      .andExpect(jsonPath("$.theme").value("dark"));
    mvc
      .perform(get("/api/me/settings").session(admin.session()))
      .andExpect(jsonPath("$.theme").value("light"));
    mutation(
      put("/api/me/password"),
      viewer,
      Map.of("currentPassword", "x".repeat(100), "newPassword", "ChangedOnly-local-2026!"),
      400
    );
    Login oldSession = login("crud_account", "TestOnly-viewer-2026!");
    mutation(
      put("/api/me/password"),
      viewer,
      Map.of("currentPassword", "TestOnly-viewer-2026!", "newPassword", "ChangedOnly-local-2026!"),
      204
    );
    mvc
      .perform(get("/api/auth/me").session(oldSession.session()))
      .andExpect(status().isUnauthorized());
    Login changed = login("crud_account", "ChangedOnly-local-2026!");
    mvc.perform(get("/api/auth/me").session(changed.session())).andExpect(status().isOk());
    mvc.perform(auth(delete("/api/admin/users/" + id), admin)).andExpect(status().isNoContent());
    mvc
      .perform(get("/api/auth/me").session(changed.session()))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void protectedAdminAndGrantCeilingCannotBeBypassed() throws Exception {
    Login admin = admin();
    JsonNode roles = body(
      mvc.perform(get("/api/admin/roles").session(admin.session())).andReturn()
    );
    long id = 0;
    for (JsonNode role : roles)
      if (role.get("code").asText().equals("admin")) id = role.get("id").asLong();
    mvc.perform(auth(delete("/api/admin/roles/" + id), admin)).andExpect(status().isConflict());
    mutation(
      post("/api/admin/roles"),
      admin,
      Map.of("code", "bad-grant", "name", "未知权限", "permissions", List.of("root:everything")),
      400
    );
    mvc.perform(auth(delete("/api/admin/users/1"), admin)).andExpect(status().isConflict());
    mutation(
      post("/api/admin/roles"),
      admin,
      Map.of(
        "code",
        "limited-grant",
        "name",
        "受限管理",
        "permissions",
        List.of("users:write", "users:read")
      ),
      201
    );
    mutation(
      post("/api/admin/users"),
      admin,
      user("limited_account", List.of("limited-grant")),
      201
    );
    Login limited = login("limited_account", "TestOnly-viewer-2026!");
    mutation(post("/api/admin/users"), limited, user("escalated_account", List.of("admin")), 403);
  }

  @Test
  void menusValidateComponentsReservedPathsAndCycles() throws Exception {
    Login admin = admin();
    Map<String, Object> parent = new HashMap<>(
      Map.of(
        "path",
        "/sample",
        "title",
        "自定义页面",
        "icon",
        "file",
        "permission",
        "",
        "sortOrder",
        60,
        "visible",
        true,
        "pageKey",
        "generic"
      )
    );
    long parentId = body(mutation(post("/api/admin/menus"), admin, parent, 201))
      .get("id")
      .asLong();
    Map<String, Object> child = new HashMap<>(parent);
    child.put("path", "/sample/child");
    child.put("parentId", parentId);
    long childId = body(mutation(post("/api/admin/menus"), admin, child, 201))
      .get("id")
      .asLong();
    parent.put("parentId", childId);
    mutation(put("/api/admin/menus/" + parentId), admin, parent, 400);
    mvc
      .perform(auth(delete("/api/admin/menus/" + parentId), admin))
      .andExpect(status().isConflict());
    parent.remove("parentId");
    parent.put("pageKey", "https://untrusted.example/app.js");
    mutation(put("/api/admin/menus/" + parentId), admin, parent, 400);
    parent.put("pageKey", "generic");
    parent.put("path", "/api/private");
    mutation(put("/api/admin/menus/" + parentId), admin, parent, 400);
    mvc
      .perform(auth(delete("/api/admin/menus/" + childId), admin))
      .andExpect(status().isNoContent());
    mvc
      .perform(auth(delete("/api/admin/menus/" + parentId), admin))
      .andExpect(status().isNoContent());
  }

  @Test
  void invalidCredentialsAreThrottled() throws Exception {
    Login csrf = csrf(null);
    Map<String, String> wrong = Map.of(
      "username",
      "blocked_account",
      "password",
      "wrong-local-password"
    );
    for (int attempt = 0; attempt < 5; attempt++) mutation(
      post("/api/auth/login"),
      csrf,
      wrong,
      401
    );
    mutation(post("/api/auth/login"), csrf, wrong, 429);
  }
}
