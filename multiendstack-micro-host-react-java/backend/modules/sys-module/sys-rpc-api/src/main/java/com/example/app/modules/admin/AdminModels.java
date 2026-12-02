package com.example.app.modules.admin;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.List;
import java.util.Map;

public final class AdminModels {

  private AdminModels() {}

  public record Actor(
    long id,
    String username,
    String displayName,
    String email,
    String phone,
    String gender,
    Long deptId,
    String remark,
    String avatar,
    List<String> roles,
    List<String> permissions,
    int authVersion
  ) implements Principal {
    @Override
    public String getName() {
      return username;
    }
  }

  public record UserView(
    long id,
    String username,
    String displayName,
    String email,
    boolean enabled,
    List<String> roles,
    String phone,
    String gender,
    Long deptId,
    String remark,
    String avatar,
    String createdAt
  ) {}

  public record RoleView(
    long id,
    String code,
    String name,
    boolean builtIn,
    boolean enabled,
    String remark,
    String createdAt,
    List<Long> menuIds,
    List<String> permissions
  ) {}

  public record DepartmentView(
    long id,
    Long parentId,
    String name,
    int sortOrder,
    boolean enabled,
    String leader,
    String phone,
    String email,
    String remark,
    String createdAt
  ) {}

  public record PermissionView(String code, String name, String module) {}

  public record MenuView(
    long id,
    Long parentId,
    String path,
    String title,
    String icon,
    String permission,
    int sortOrder,
    boolean visible,
    String pageKey,
    String type,
    Map<String, Object> meta
  ) {}

  public record RoleMenusView(List<Long> menuIds, List<MenuView> menus) {}

  public record PageSettings(
    @NotNull @Pattern(regexp = "light|dark") String theme,
    @NotNull @Pattern(regexp = "#[0-9a-fA-F]{6}") String accent,
    @NotNull @Pattern(regexp = "vertical|horizontal") String layout,
    @NotNull Boolean tags,
    @NotNull Boolean dense
  ) {}

  public record AiProfileView(
    long id,
    String name,
    String providerId,
    String baseUrl,
    String model,
    String systemPrompt,
    String environmentTag,
    boolean enabled,
    @JsonProperty("isDefault") boolean isDefault,
    boolean hasApiKey,
    String note,
    String updatedAt
  ) {}

  public record AiProfilesView(List<AiProfileView> profiles, Long activeProfileId) {}

  public record AiProfileInput(
    @NotBlank @Size(max = 80) String name,
    @NotBlank @Size(max = 40) String providerId,
    @NotBlank @Size(max = 500) String baseUrl,
    @Size(max = 500) String apiKey,
    @NotBlank @Size(max = 120) String model,
    @Size(max = 4000) String systemPrompt,
    @NotBlank @Pattern(regexp = "personal|company|testing|production") String environmentTag,
    @NotNull Boolean enabled,
    @NotNull @JsonProperty("isDefault") Boolean isDefault,
    @Size(max = 500) String note,
    Boolean clearApiKey
  ) {}

  public record AiActiveInput(Long activeProfileId) {}

  public record AiProfileTestResult(boolean ok, long latencyMs, String message) {}

  /** Draft or saved credentials for connection test / model probe (unsaved form values OK). */
  public record AiProbeModelsInput(
    @NotBlank @Size(max = 500) String baseUrl,
    @Size(max = 500) String apiKey,
    Long profileId
  ) {}

  public record AiProbeModelsView(List<String> items, String message) {}

  public record AiChatTurn(
    @NotBlank @Pattern(regexp = "user|assistant") String role,
    @NotBlank @Size(max = 8000) String content
  ) {}

  public record AiChatInput(
    @NotBlank @Size(max = 8000) String message,
    Long profileId,
    @Size(max = 40) List<@Valid AiChatTurn> history
  ) {}

  public record AiChatResult(String reply, long latencyMs, String model, long profileId) {}

  public record AiPromptView(
    long id,
    String name,
    String content,
    String variablesJson,
    String updatedAt
  ) {}

  public record AiPromptInput(
    @NotBlank @Size(max = 80) String name,
    @NotBlank @Size(max = 4000) String content,
    @Size(max = 4000) String variablesJson
  ) {}

  public record AiKnowledgeView(long id, String name, String sourceUri, String note, String updatedAt) {}

  public record AiKnowledgeInput(
    @NotBlank @Size(max = 80) String name,
    @NotBlank @Size(max = 500) String sourceUri,
    @Size(max = 500) String note
  ) {}

  public record AiCallView(
    long id,
    Long profileId,
    Long promptId,
    String model,
    String status,
    long latencyMs,
    String errorMessage,
    String createdAt
  ) {}

  public record AiCallInput(
    Long profileId,
    Long promptId,
    @NotBlank @Size(max = 120) String model,
    @NotBlank @Size(max = 40) String status,
    @NotNull @Min(0) Integer latencyMs,
    @Size(max = 500) String errorMessage
  ) {}

  public record AiToolView(String name, String description, String parametersJson) {}

  public record LoginInput(
    @NotBlank @Size(max = 64) String username,
    @NotBlank @Size(max = 128) String password
  ) {}

  public record UserInput(
    @NotBlank @Pattern(regexp = "[a-zA-Z][a-zA-Z0-9_.-]{2,63}") String username,
    @NotBlank @Size(max = 80) String displayName,
    @NotBlank @Email @Size(max = 160) String email,
    @Size(max = 128) String password,
    @Size(max = 32) String phone,
    @Pattern(regexp = "unknown|male|female") String gender,
    Long deptId,
    @Size(max = 500) String remark,
    @Size(max = 40) String avatar,
    @NotNull Boolean enabled,
    @NotNull @Size(min = 1, max = 20) List<@NotBlank @Size(max = 64) String> roles
  ) {}

  public record RoleInput(
    @NotBlank @Pattern(regexp = "[a-z][a-z0-9_-]{1,63}") String code,
    @NotBlank @Size(max = 80) String name,
    @NotNull @Size(max = 100) List<@NotBlank @Size(max = 64) String> permissions,
    Boolean enabled,
    @Size(max = 500) String remark,
    List<Long> menuIds
  ) {}

  public record MenuInput(
    Long parentId,
    @NotBlank @Pattern(regexp = "/(?:[a-zA-Z0-9_-]+/?)*") @Size(max = 100) String path,
    @NotBlank @Size(max = 80) String title,
    @NotBlank @Size(max = 40) String icon,
    @Size(max = 64) String permission,
    @NotNull @Min(0) @Max(10000) Integer sortOrder,
    @NotNull Boolean visible,
    @NotBlank @Size(max = 30) String pageKey,
    @Pattern(regexp = "directory|page|iframe|external|button") String type,
    Map<String, Object> meta
  ) {}

  public record DepartmentInput(
    Long parentId,
    @NotBlank @Size(max = 100) String name,
    @NotNull @Min(0) @Max(9999) Integer sortOrder,
    @NotNull Boolean enabled,
    @Size(max = 80) String leader,
    @Size(max = 32) String phone,
    @Size(max = 254) String email,
    @Size(max = 500) String remark
  ) {}

  public record UserRolesInput(
    @NotNull @Size(min = 1, max = 20) List<@NotBlank @Size(max = 64) String> roles
  ) {}

  public record UserPasswordInput(@NotBlank @Size(max = 128) String newPassword) {}

  public record UserStatusInput(@NotNull Boolean enabled) {}

  public record BatchDeleteInput(
    @NotNull @Size(min = 1, max = 100) List<@NotNull @Min(1) Long> ids
  ) {}

  public record RoleMenusInput(
    @NotNull @Size(max = 1000) List<@NotNull @Min(1) Long> menuIds,
    List<@NotBlank @Size(max = 64) String> permissions
  ) {}

  public record ProfileInput(
    @NotBlank @Size(max = 80) String displayName,
    @NotBlank @Email @Size(max = 160) String email
  ) {}

  public record PasswordInput(
    @NotBlank @Size(max = 128) String currentPassword,
    @NotBlank @Size(max = 128) String newPassword
  ) {}

  public record NotificationView(
    long id,
    String title,
    String body,
    String level,
    String createdAt,
    boolean read
  ) {}

  public record PluginView(String id, String name, boolean enabled, String version) {}

  public record WebhookView(String id, String name, boolean enabled, String version) {}

  public record MessageChannelView(String id, String name, boolean enabled, String provider) {}

  public record SsoProviderView(String id, String name, boolean enabled) {}

  public record CopilotChatInput(@NotBlank @Size(max = 4000) String message) {}

  public record CopilotChatResult(String reply, long latencyMs) {}
}