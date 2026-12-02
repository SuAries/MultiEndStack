package com.example.app.modules.admin;

import static com.example.app.modules.admin.AdminModels.*;

import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.csrf.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api")
public class AdminController {

  private final AdminService service;
  private final LoginAttempts attempts;
  private final CsrfTokenRepository csrf;
  private final AtomicInteger streamThreadSeq = new AtomicInteger(1);
  private final ExecutorService aiStreamExecutor = new ThreadPoolExecutor(
    4,
    32,
    60L,
    TimeUnit.SECONDS,
    new ArrayBlockingQueue<>(64),
    runnable -> {
      Thread thread = new Thread(runnable, "ai-chat-stream-" + streamThreadSeq.getAndIncrement());
      thread.setDaemon(true);
      return thread;
    },
    new ThreadPoolExecutor.AbortPolicy()
  );

  @PreDestroy
  void shutdownAiStreamExecutor() {
    aiStreamExecutor.shutdownNow();
  }

  public AdminController(AdminService service, LoginAttempts attempts, CsrfTokenRepository csrf) {
    this.service = service;
    this.attempts = attempts;
    this.csrf = csrf;
  }

  @GetMapping("/auth/csrf")
  public Map<String, String> csrf(CsrfToken token) {
    return Map.of("token", token.getToken(), "headerName", token.getHeaderName());
  }

  @GetMapping("/auth/sso/providers")
  public Map<String, List<SsoProviderView>> ssoProviders() {
    return service.ssoProviders();
  }

  @PostMapping("/auth/login")
  public Map<String, Object> login(
    @Valid @RequestBody LoginInput input,
    HttpServletRequest request,
    HttpServletResponse response
  ) {
    String key = request.getRemoteAddr() + ":" + input.username();
    attempts.check(key);
    Actor actor = service.authenticate(input.username(), input.password()).orElseThrow(() -> {
      return new AdminException(401, "INVALID_CREDENTIALS", "账号或密码不正确");
    });
    attempts.clear(key);
    if (request.getSession(false) != null) request.changeSessionId();
    HttpSession session = request.getSession(true);
    session.setAttribute(AdminSecurity.USER_ID, actor.id());
    session.setAttribute(AdminSecurity.AUTH_VERSION, actor.authVersion());
    csrf.saveToken(null, request, response);
    SecurityContextHolder.getContext().setAuthentication(
      UsernamePasswordAuthenticationToken.authenticated(
        actor,
        null,
        actor.permissions().stream().map(SimpleGrantedAuthority::new).toList()
      )
    );
    service.audit("auth:login", actor.username());
    return Map.of("user", publicActor(actor));
  }

  @PostMapping("/auth/logout")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void logout(HttpServletRequest request, HttpServletResponse response) {
    service.audit("auth:logout", service.actor().username());
    HttpSession session = request.getSession(false);
    if (session != null) session.invalidate();
    csrf.saveToken(null, request, response);
  }

  private Map<String, Object> publicActor(Actor actor) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("id", Long.toString(actor.id()));
    payload.put("username", actor.username());
    payload.put("displayName", actor.displayName());
    payload.put("email", actor.email());
    payload.put("phone", actor.phone());
    payload.put("gender", actor.gender());
    payload.put("deptId", actor.deptId());
    payload.put("remark", actor.remark());
    payload.put("avatar", actor.avatar());
    payload.put("roles", actor.roles());
    payload.put("permissions", actor.permissions());
    return payload;
  }

  @GetMapping("/auth/me")
  public Map<String, Object> me() {
    return Map.of("user", publicActor(service.actor()));
  }

  @GetMapping("/me/menus")
  public List<MenuView> myMenus() {
    return service.myMenus();
  }

  @GetMapping("/me/notifications")
  public Map<String, List<NotificationView>> myNotifications() {
    return service.myNotifications();
  }

  @PostMapping("/me/copilot/chat")
  public CopilotChatResult copilotChat(@Valid @RequestBody CopilotChatInput input) {
    return service.copilotChat(input);
  }

  @GetMapping("/me/settings")
  public PageSettings settings() {
    return service.settings();
  }

  @PutMapping("/me/settings")
  public PageSettings settings(@Valid @RequestBody PageSettings settings) {
    service.settings(settings);
    return settings;
  }

  @GetMapping("/me/ai-profiles")
  @PreAuthorize("hasAuthority('ai:read')")
  public AiProfilesView aiProfiles() {
    return service.aiProfiles();
  }

  @PostMapping("/me/ai-profiles")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.CREATED)
  public AiProfileView createAiProfile(@Valid @RequestBody AiProfileInput input) {
    return service.createAiProfile(input);
  }

  @PutMapping("/me/ai-profiles/active")
  @PreAuthorize("hasAuthority('ai:write')")
  public AiProfilesView setActiveAiProfile(@Valid @RequestBody AiActiveInput input) {
    return service.setActiveAiProfile(input);
  }

  @PutMapping("/me/ai-profiles/{id}")
  @PreAuthorize("hasAuthority('ai:write')")
  public AiProfileView saveAiProfile(
    @PathVariable long id,
    @Valid @RequestBody AiProfileInput input
  ) {
    return service.saveAiProfile(id, input);
  }

  @DeleteMapping("/me/ai-profiles/{id}")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteAiProfile(@PathVariable long id) {
    service.deleteAiProfile(id);
  }

  @PostMapping("/me/ai-profiles/{id}/test")
  @PreAuthorize("hasAuthority('ai:write')")
  public AiProfileTestResult testAiProfile(@PathVariable long id) {
    return service.testAiProfile(id);
  }

  @PostMapping("/me/ai-profiles/test-connection")
  @PreAuthorize("hasAuthority('ai:write')")
  public AiProfileTestResult testAiConnection(@Valid @RequestBody AiProbeModelsInput input) {
    return service.testAiConnection(input);
  }

  @PostMapping("/me/ai-profiles/probe-models")
  @PreAuthorize("hasAuthority('ai:write')")
  public AiProbeModelsView probeAiModels(@Valid @RequestBody AiProbeModelsInput input) {
    return service.probeAiModels(input);
  }

  @PostMapping("/me/ai-chat")
  @PreAuthorize("hasAuthority('ai:read')")
  public AiChatResult aiChat(@Valid @RequestBody AiChatInput input) {
    return service.aiChat(input);
  }

  @PostMapping(value = "/me/ai-chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  @PreAuthorize("hasAuthority('ai:read')")
  public SseEmitter aiChatStream(
    @Valid @RequestBody AiChatInput input,
    jakarta.servlet.http.HttpServletResponse response
  ) {
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("X-Accel-Buffering", "no");
    response.setHeader("Connection", "keep-alive");
    SseEmitter emitter = new SseEmitter(service.aiChatTimeout().toMillis() + 15_000);
    // Copy Authentication into a fresh context — sharing the request ThreadLocal
    // SecurityContext is cleared when the servlet filter chain finishes.
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    java.util.concurrent.atomic.AtomicBoolean closed = new java.util.concurrent.atomic.AtomicBoolean(false);
    Runnable markClosed = () -> closed.set(true);
    emitter.onCompletion(markClosed);
    emitter.onTimeout(markClosed);
    emitter.onError(ignored -> closed.set(true));
    Runnable task = () -> {
      SecurityContext context = SecurityContextHolder.createEmptyContext();
      context.setAuthentication(authentication);
      SecurityContextHolder.setContext(context);
      try {
        service.aiChatStream(
          input,
          event -> {
            if (closed.get()) {
              throw new java.io.IOException("client disconnected");
            }
            emitter.send(SseEmitter.event().data(event));
          }
        );
        if (!closed.get()) emitter.complete();
      } catch (Exception error) {
        if (closed.get() || isStreamClientAbort(error)) {
          try {
            emitter.complete();
          } catch (Exception ignored) {
            /* already gone */
          }
          return;
        }
        try {
          if (!closed.get()) {
            emitter.send(
              SseEmitter.event()
                .data(Map.of("type", "error", "message", "模型调用失败：" + error.getMessage()))
            );
            emitter.complete();
          }
        } catch (Exception ignored) {
          try {
            emitter.complete();
          } catch (Exception ignoredAgain) {
            /* client already gone */
          }
        }
      } finally {
        SecurityContextHolder.clearContext();
      }
    };
    try {
      aiStreamExecutor.execute(task);
    } catch (RejectedExecutionException rejected) {
      throw new AdminException(429, "AI_STREAM_BUSY", "当前流式对话并发已满，请稍后重试");
    }
    return emitter;
  }

  private static boolean isStreamClientAbort(Throwable error) {
    for (Throwable current = error; current != null; current = current.getCause()) {
      String name = current.getClass().getName();
      if (name.endsWith("ClientAbortException") || name.endsWith("AsyncRequestNotUsableException")) {
        return true;
      }
      if (current instanceof java.io.IOException) {
        String message = current.getMessage();
        if (message != null) {
          String lower = message.toLowerCase();
          if (
            lower.contains("broken pipe") ||
            lower.contains("connection reset") ||
            lower.contains("client disconnected") ||
            lower.contains("aborted")
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  @GetMapping("/me/ai-studio/prompts")
  @PreAuthorize("hasAuthority('ai:read')")
  public Map<String, List<AiPromptView>> aiStudioPrompts() {
    return service.aiStudioPrompts();
  }

  @PostMapping("/me/ai-studio/prompts")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.CREATED)
  public AiPromptView createAiStudioPrompt(@Valid @RequestBody AiPromptInput input) {
    return service.createAiStudioPrompt(input);
  }

  @PutMapping("/me/ai-studio/prompts/{id}")
  @PreAuthorize("hasAuthority('ai:write')")
  public AiPromptView saveAiStudioPrompt(
    @PathVariable long id,
    @Valid @RequestBody AiPromptInput input
  ) {
    return service.saveAiStudioPrompt(id, input);
  }

  @DeleteMapping("/me/ai-studio/prompts/{id}")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteAiStudioPrompt(@PathVariable long id) {
    service.deleteAiStudioPrompt(id);
  }

  @GetMapping("/me/ai-studio/knowledge")
  @PreAuthorize("hasAuthority('ai:read')")
  public Map<String, List<AiKnowledgeView>> aiStudioKnowledge() {
    return service.aiStudioKnowledge();
  }

  @PostMapping("/me/ai-studio/knowledge")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.CREATED)
  public AiKnowledgeView createAiStudioKnowledge(@Valid @RequestBody AiKnowledgeInput input) {
    return service.createAiStudioKnowledge(input);
  }

  @DeleteMapping("/me/ai-studio/knowledge/{id}")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteAiStudioKnowledge(@PathVariable long id) {
    service.deleteAiStudioKnowledge(id);
  }

  @GetMapping("/me/ai-studio/calls")
  @PreAuthorize("hasAuthority('ai:read')")
  public Map<String, Object> aiStudioCalls(
    @RequestParam(required = false) Integer page,
    @RequestParam(required = false) Integer size
  ) {
    return service.aiStudioCalls(page, size);
  }

  @PostMapping("/me/ai-studio/calls")
  @PreAuthorize("hasAuthority('ai:write')")
  @ResponseStatus(HttpStatus.CREATED)
  public AiCallView createAiStudioCall(@Valid @RequestBody AiCallInput input) {
    return service.createAiStudioCall(input);
  }

  @GetMapping("/me/ai-studio/tools")
  @PreAuthorize("hasAuthority('ai:read')")
  public Map<String, List<AiToolView>> aiStudioTools() {
    return service.aiStudioTools();
  }

  @PutMapping("/me/profile")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void profile(@Valid @RequestBody ProfileInput input) {
    service.profile(input);
  }

  @PutMapping("/me/password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void password(@Valid @RequestBody PasswordInput input, HttpServletRequest request) {
    service.password(input);
    request.getSession().invalidate();
  }

  @GetMapping("/admin/dashboard")
  @PreAuthorize("hasAuthority('dashboard:read')")
  public Map<String, Object> dashboard() {
    return service.dashboard();
  }

  @GetMapping("/admin/audit")
  @PreAuthorize("hasAuthority('audit:read')")
  public Object audit(
    @RequestParam(required = false) String actor,
    @RequestParam(required = false) String action,
    @RequestParam(required = false) String from,
    @RequestParam(required = false) String to,
    @RequestParam(required = false) Integer page,
    @RequestParam(required = false) Integer size
  ) {
    return service.auditLog(actor, action, from, to, page, size);
  }

  @GetMapping("/admin/observability/health")
  @PreAuthorize("hasAuthority('audit:read')")
  public Map<String, Object> observabilityHealth() {
    return service.observabilityHealth();
  }

  @GetMapping("/admin/plugins")
  @PreAuthorize("hasAuthority('menus:read')")
  public Map<String, List<PluginView>> plugins() {
    return service.adminPlugins();
  }

  @GetMapping("/admin/webhooks")
  @PreAuthorize("hasAuthority('audit:read')")
  public Map<String, List<WebhookView>> webhooks() {
    return service.adminWebhooks();
  }

  @GetMapping("/admin/message-channels")
  @PreAuthorize("hasAuthority('menus:read')")
  public Map<String, List<MessageChannelView>> messageChannels() {
    return service.adminMessageChannels();
  }

  @GetMapping("/admin/sessions")
  @PreAuthorize("hasAuthority('sessions:read')")
  public Map<String, Object> sessions(HttpServletRequest request) {
    HttpSession session = request.getSession(false);
    return service.sessions(session == null ? null : session.getId());
  }

  @DeleteMapping("/admin/sessions/{id}")
  @PreAuthorize("hasAuthority('sessions:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeSession(@PathVariable String id, HttpServletRequest request) {
    HttpSession session = request.getSession(false);
    service.revokeSession(id, session == null ? null : session.getId());
  }

  @GetMapping("/admin/users")
  @PreAuthorize("hasAuthority('users:read')")
  public Map<String, Object> users(
    @RequestParam(defaultValue = "") String q,
    @RequestParam(required = false) Boolean enabled,
    @RequestParam(defaultValue = "1") int page,
    @RequestParam(defaultValue = "10") int size,
    @RequestParam(defaultValue = "") String phone,
    @RequestParam(required = false) Long deptId
  ) {
    return service.users(q, enabled, page, size, phone, deptId);
  }

  @PostMapping("/admin/users")
  @PreAuthorize("hasAuthority('users:write')")
  public ResponseEntity<?> user(@Valid @RequestBody UserInput input) {
    long id = service.createUser(input);
    return ResponseEntity.status(201).body(Map.of("id", id));
  }

  @PutMapping("/admin/users/{id}")
  @PreAuthorize("hasAuthority('users:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void user(@PathVariable long id, @Valid @RequestBody UserInput input) {
    service.updateUser(id, input);
  }

  @DeleteMapping("/admin/users/{id}")
  @PreAuthorize("hasAuthority('users:delete')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteUser(@PathVariable long id) {
    service.deleteUser(id);
  }

  @PutMapping("/admin/users/{id}/roles")
  @PreAuthorize("hasAuthority('users:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void userRoles(@PathVariable long id, @Valid @RequestBody UserRolesInput input) {
    service.updateUserRoles(id, input);
  }

  @PutMapping("/admin/users/{id}/password")
  @PreAuthorize("hasAuthority('users:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void userPassword(@PathVariable long id, @Valid @RequestBody UserPasswordInput input) {
    service.updateUserPassword(id, input);
  }

  @PutMapping("/admin/users/{id}/status")
  @PreAuthorize("hasAuthority('users:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void userStatus(@PathVariable long id, @Valid @RequestBody UserStatusInput input) {
    service.updateUserStatus(id, input);
  }

  @PostMapping("/admin/users/batch-delete")
  @PreAuthorize("hasAuthority('users:delete')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void batchDeleteUsers(@Valid @RequestBody BatchDeleteInput input) {
    service.batchDeleteUsers(input.ids());
  }

  @GetMapping("/admin/departments")
  @PreAuthorize("hasAuthority('departments:read')")
  public List<DepartmentView> departments() {
    return service.departments();
  }

  @PostMapping("/admin/departments")
  @PreAuthorize("hasAuthority('departments:write')")
  public ResponseEntity<?> department(@Valid @RequestBody DepartmentInput input) {
    return ResponseEntity.status(201).body(Map.of("id", service.saveDepartment(null, input)));
  }

  @PutMapping("/admin/departments/{id}")
  @PreAuthorize("hasAuthority('departments:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void department(@PathVariable long id, @Valid @RequestBody DepartmentInput input) {
    service.saveDepartment(id, input);
  }

  @DeleteMapping("/admin/departments/{id}")
  @PreAuthorize("hasAuthority('departments:delete')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteDepartment(@PathVariable long id) {
    service.deleteDepartment(id);
  }

  @GetMapping("/admin/department-options")
  @PreAuthorize("hasAnyAuthority('users:read','departments:read')")
  public List<DepartmentView> departmentOptions() {
    return service.departmentOptions();
  }

  @GetMapping("/admin/role-options")
  @PreAuthorize("hasAuthority('users:read')")
  public List<Map<String, String>> roleOptions() {
    return service
      .enabledRoleOptions()
      .stream()
      .map(role -> Map.of("code", role.code(), "name", role.name()))
      .toList();
  }

  @GetMapping("/admin/roles")
  @PreAuthorize("hasAuthority('roles:read')")
  public List<RoleView> roles() {
    return service.roles();
  }

  @PostMapping("/admin/roles")
  @PreAuthorize("hasAuthority('roles:write')")
  public ResponseEntity<?> role(@Valid @RequestBody RoleInput input) {
    return ResponseEntity.status(201).body(Map.of("id", service.saveRole(null, input)));
  }

  @PutMapping("/admin/roles/{id}")
  @PreAuthorize("hasAuthority('roles:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void role(@PathVariable long id, @Valid @RequestBody RoleInput input) {
    service.saveRole(id, input);
  }

  @DeleteMapping("/admin/roles/{id}")
  @PreAuthorize("hasAuthority('roles:delete')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteRole(@PathVariable long id) {
    service.deleteRole(id);
  }

  @GetMapping("/admin/roles/{id}/menus")
  @PreAuthorize("hasAuthority('roles:read')")
  public RoleMenusView roleMenus(@PathVariable long id) {
    return service.roleMenus(id);
  }

  @PutMapping("/admin/roles/{id}/menus")
  @PreAuthorize("hasAuthority('roles:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void roleMenus(@PathVariable long id, @Valid @RequestBody RoleMenusInput input) {
    service.saveRoleMenus(id, input);
  }

  @GetMapping("/admin/permissions")
  @PreAuthorize("hasAuthority('roles:read')")
  public List<PermissionView> permissions() {
    return AdminService.PERMISSIONS;
  }

  @GetMapping("/admin/permission-options")
  @PreAuthorize("hasAnyAuthority('roles:read','menus:read')")
  public List<PermissionView> permissionOptions() {
    return AdminService.PERMISSIONS;
  }

  @GetMapping("/admin/menus")
  @PreAuthorize("hasAuthority('menus:read')")
  public List<MenuView> menus() {
    return service.menus();
  }

  @PostMapping("/admin/menus")
  @PreAuthorize("hasAuthority('menus:write')")
  public ResponseEntity<?> menu(@Valid @RequestBody MenuInput input) {
    return ResponseEntity.status(201).body(Map.of("id", service.saveMenu(null, input)));
  }

  @PutMapping("/admin/menus/{id}")
  @PreAuthorize("hasAuthority('menus:write')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void menu(@PathVariable long id, @Valid @RequestBody MenuInput input) {
    service.saveMenu(id, input);
  }

  @DeleteMapping("/admin/menus/{id}")
  @PreAuthorize("hasAuthority('menus:delete')")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteMenu(@PathVariable long id) {
    service.deleteMenu(id);
  }
}
