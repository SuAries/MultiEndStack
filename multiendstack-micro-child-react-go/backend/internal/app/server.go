// Package app implements the native Go HTTP/SQLite admin backend.
package app

import (
	"bufio"
	"bytes"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"mime"
	_ "modernc.org/sqlite"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"multiendstack.local/backend/internal/store"
)

var permissionRows = [][3]string{
	{"dashboard:read", "查看工作台", "工作台"}, {"users:read", "查看用户", "用户管理"},
	{"users:write", "新增与编辑用户", "用户管理"}, {"users:delete", "删除用户", "用户管理"},
	{"roles:read", "查看角色权限", "角色权限"}, {"roles:write", "配置角色权限", "角色权限"},
	{"roles:delete", "删除角色", "角色权限"}, {"menus:read", "查看路由与菜单", "路由菜单"},
	{"menus:write", "配置路由与菜单", "路由菜单"}, {"menus:delete", "删除路由与菜单", "路由菜单"},
	{"audit:read", "查看操作记录", "操作审计"},
	{"sessions:read", "查看在线会话", "可观测"}, {"sessions:write", "强制下线会话", "可观测"},
	{"departments:read", "查看部门", "部门管理"}, {"departments:write", "配置部门", "部门管理"}, {"departments:delete", "删除部门", "部门管理"},
	{"ai:read", "查看 AI 接口", "AI 接口"}, {"ai:write", "配置 AI 接口", "AI 接口"},
}
var pages = []string{"dashboard", "users", "roles", "menus", "settings", "profile", "generic", "departments", "ai-settings", "ai-chat", "observability", "micro-registry", "desktop-diag", "ai-studio", "plugins", "webhooks", "message-channels"}
var aiEnvironmentTags = map[string]bool{"personal": true, "company": true, "testing": true, "production": true}
var icons = []string{"home", "users", "shield", "layers", "monitor", "settings", "file", "chart", "folder", "chat"}

const sessionTTL int64 = 2 * 60 * 60 * 1000
const dummyHash = "pbkdf2-sha256$600000$0000000000000000000000000000000000000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000"

type User struct {
	ID          int64    `json:"id"`
	Username    string   `json:"username"`
	DisplayName string   `json:"displayName"`
	Email       string   `json:"email"`
	Password    string   `json:"password"`
	Enabled     bool     `json:"enabled"`
	AuthVersion int64    `json:"authVersion"`
	Roles       []string `json:"roles"`
	CreatedAt   string   `json:"createdAt"`
	Phone       string   `json:"phone,omitempty"`
	Gender      string   `json:"gender,omitempty"`
	DeptID      *int64   `json:"deptId"`
	Remark      string   `json:"remark,omitempty"`
	Avatar      string   `json:"avatar,omitempty"`
}
type Role struct {
	ID          int64    `json:"id"`
	Code        string   `json:"code"`
	Name        string   `json:"name"`
	BuiltIn     bool     `json:"builtIn"`
	Permissions []string `json:"permissions"`
	Enabled     bool     `json:"enabled"`
	Remark      string   `json:"remark,omitempty"`
	CreatedAt   string   `json:"createdAt,omitempty"`
	MenuIds     []int64  `json:"menuIds,omitempty"`
}
type Menu struct {
	ID         int64          `json:"id"`
	ParentID   *int64         `json:"parentId"`
	Path       string         `json:"path"`
	Title      string         `json:"title"`
	Icon       string         `json:"icon"`
	Permission *string        `json:"permission"`
	SortOrder  int64          `json:"sortOrder"`
	Visible    bool           `json:"visible"`
	PageKey    string         `json:"pageKey"`
	Type       string         `json:"type,omitempty"`
	Meta       map[string]any `json:"meta,omitempty"`
}
type Department struct {
	ID        int64  `json:"id"`
	ParentID  *int64 `json:"parentId"`
	Name      string `json:"name"`
	SortOrder int64  `json:"sortOrder"`
	Enabled   bool   `json:"enabled"`
	Leader    string `json:"leader,omitempty"`
	Phone     string `json:"phone,omitempty"`
	Email     string `json:"email,omitempty"`
	Remark    string `json:"remark,omitempty"`
	CreatedAt string `json:"createdAt,omitempty"`
}
type Settings struct {
	Theme  string `json:"theme"`
	Accent string `json:"accent"`
	Layout string `json:"layout"`
	Tags   bool   `json:"tags"`
	Dense  bool   `json:"dense"`
}
type AiProfile struct {
	ID             int64  `json:"id"`
	Name           string `json:"name"`
	ProviderID     string `json:"providerId"`
	BaseURL        string `json:"baseUrl"`
	ApiKey         string `json:"apiKey"`
	Model          string `json:"model"`
	SystemPrompt   string `json:"systemPrompt"`
	EnvironmentTag string `json:"environmentTag"`
	Enabled        bool   `json:"enabled"`
	IsDefault      bool   `json:"isDefault"`
	Note           string `json:"note"`
	UpdatedAt      string `json:"updatedAt"`
}
type AiProfileView struct {
	ID             int64  `json:"id"`
	Name           string `json:"name"`
	ProviderID     string `json:"providerId"`
	BaseURL        string `json:"baseUrl"`
	Model          string `json:"model"`
	SystemPrompt   string `json:"systemPrompt"`
	EnvironmentTag string `json:"environmentTag"`
	Enabled        bool   `json:"enabled"`
	IsDefault      bool   `json:"isDefault"`
	HasApiKey      bool   `json:"hasApiKey"`
	Note           string `json:"note"`
	UpdatedAt      string `json:"updatedAt"`
}
type AiProfilesView struct {
	Profiles        []AiProfileView `json:"profiles"`
	ActiveProfileID *int64          `json:"activeProfileId"`
}
type Audit struct {
	Actor     string `json:"actor"`
	Action    string `json:"action"`
	Target    string `json:"target"`
	CreatedAt string `json:"createdAt"`
}
type Session struct {
	UserID      *int64 `json:"userId"`
	AuthVersion *int64 `json:"authVersion"`
	CSRF        string `json:"csrf"`
	Expires     int64  `json:"expires"`
}
type Attempt struct {
	Count int64 `json:"count"`
	Start int64 `json:"start"`
}
type State struct {
	Next        map[string]int64
	Users       []User
	Roles       []Role
	Menus       []Menu
	Departments []Department
	Settings    map[string]Settings
	AiProfiles  map[int64][]AiProfile
	AiActive    map[int64]*int64
	AiPrompts   map[int64][]AiPrompt
	AiKnowledge map[int64][]AiKnowledge
	AiCalls     map[int64][]AiCall
	Audit       []Audit
	Sessions    map[string]*Session
	Attempts    map[string]*Attempt
}
type Actor struct {
	ID          string   `json:"id"`
	Username    string   `json:"username"`
	DisplayName string   `json:"displayName"`
	Email       string   `json:"email"`
	Phone       string   `json:"phone,omitempty"`
	Gender      string   `json:"gender,omitempty"`
	DeptID      *int64   `json:"deptId"`
	Remark      string   `json:"remark,omitempty"`
	Avatar      string   `json:"avatar,omitempty"`
	Roles       []string `json:"roles"`
	Permissions []string `json:"permissions"`
}
type ApiError struct {
	Status  int
	Code    string
	Message string
}

func (e ApiError) Error() string { return e.Message }

type Result struct {
	Status int
	Value  any
}

type sseStream func(http.ResponseWriter)

func fail(status int, code, message string) { panic(ApiError{status, code, message}) }
func invalid(message ...string) {
	m := "请检查表单内容"
	if len(message) > 0 {
		m = message[0]
	}
	fail(400, "VALIDATION", m)
}
func missing()   { fail(404, "NOT_FOUND", "记录不存在") }
func forbidden() { fail(403, "FORBIDDEN", "不能授予超出自身范围的权限") }
func conflict() {
	fail(409, "CONFLICT", "账号、角色或路径已存在，或该记录仍被引用")
}
func contains(values []string, value string) bool {
	for _, v := range values {
		if v == value {
			return true
		}
	}
	return false
}
func unique(values []string) []string {
	result := []string{}
	for _, v := range values {
		if !contains(result, v) {
			result = append(result, v)
		}
	}
	return result
}
func str(value any) string { v, _ := value.(string); return v }
func intValue(value any) int64 {
	switch v := value.(type) {
	case int64:
		return v
	case int:
		return int64(v)
	case float64:
		return int64(v)
	}
	return 0
}
func boolValue(value any) bool { v, _ := value.(bool); return v }
func boolean(value any) bool   { _, ok := value.(bool); return ok }
func integer(value any) bool {
	v, ok := value.(float64)
	return ok && !math.IsNaN(v) && math.Trunc(v) == v && math.Abs(v) <= 9007199254740991
}
func texts(value any, max int) ([]string, bool) {
	values, ok := value.([]any)
	if !ok {
		return nil, false
	}
	result := []string{}
	for _, v := range values {
		if !text(v, max, "") {
			return nil, false
		}
		result = append(result, str(v))
	}
	return result, true
}
func text(value any, max int, pattern string) bool {
	v, ok := value.(string)
	return ok && strings.TrimSpace(v) != "" && utf8.RuneCountInString(v) <= max && (pattern == "" || regexp.MustCompile("^(?:"+pattern+")$").MatchString(v))
}
func email(value any) bool      { return text(value, 160, `[^\s@]+@[^\s@]+\.[^\s@]+`) }
func usernameOK(value any) bool { return text(value, 64, `[a-zA-Z][a-zA-Z0-9_.-]{2,63}`) }
func token() string {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		panic(err)
	}
	return hex.EncodeToString(bytes)
}
func timestamp() string { return time.Now().UTC().Format(time.RFC3339Nano) }
func passwordHash(value any) string {
	password, ok := value.(string)
	if !ok || utf8.RuneCountInString(password) < 6 || len(password) > 72 {
		invalid("密码至少 6 个字符，UTF-8 编码最多 72 字节")
	}
	salt := token()
	digest, err := pbkdf2.Key(sha256.New, password, []byte(salt), 600000, 32)
	if err != nil {
		panic(err)
	}
	return "pbkdf2-sha256$600000$" + salt + "$" + hex.EncodeToString(digest)
}
func matches(password, encoded string) bool {
	parts := strings.Split(encoded, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2-sha256" || parts[1] != "600000" {
		return false
	}
	digest, err := hex.DecodeString(parts[3])
	if err != nil || len(digest) != 32 {
		return false
	}
	actual, err := pbkdf2.Key(sha256.New, password, []byte(parts[2]), 600000, 32)
	return err == nil && subtle.ConstantTimeCompare(actual, digest) == 1
}
func codes() []string {
	result := []string{}
	for _, p := range permissionRows {
		result = append(result, p[0])
	}
	return result
}
func seed() *State {
	username := os.Getenv("MULTIENDSTACK_ADMIN_USERNAME")
	if username == "" {
		username = "admin"
	}
	if !usernameOK(username) {
		panic(errors.New("MULTIENDSTACK_ADMIN_USERNAME is invalid"))
	}
	adminPassword := os.Getenv("MULTIENDSTACK_ADMIN_PASSWORD")
	if adminPassword == "" {
		adminPassword = "123456"
	}
	password := passwordHash(adminPassword)
	state := &State{Next: map[string]int64{"users": 2, "roles": 4, "menus": 7, "aiProfiles": 1, "aiPrompts": 1, "aiKnowledge": 1, "aiCalls": 1}, Users: []User{{ID: 1, Username: username, DisplayName: "系统管理员", Email: "admin@example.local", Password: password, Enabled: true, AuthVersion: 1, Roles: []string{"admin"}, CreatedAt: timestamp()}}, Roles: []Role{{ID: 1, Code: "admin", Name: "超级管理员", BuiltIn: true, Permissions: codes(), Enabled: true}, {ID: 2, Code: "editor", Name: "编辑员", BuiltIn: false, Permissions: []string{"dashboard:read", "users:read", "users:write"}, Enabled: true}, {ID: 3, Code: "viewer", Name: "只读用户", BuiltIn: false, Permissions: []string{"dashboard:read", "users:read"}, Enabled: true}}, Menus: []Menu{}, Settings: map[string]Settings{}, AiProfiles: map[int64][]AiProfile{}, AiActive: map[int64]*int64{}, AiPrompts: map[int64][]AiPrompt{}, AiKnowledge: map[int64][]AiKnowledge{}, AiCalls: map[int64][]AiCall{}, Audit: []Audit{}, Sessions: map[string]*Session{}, Attempts: map[string]*Attempt{}}
	rows := [][6]any{{"/dashboard", "工作台", "home", "dashboard:read", "dashboard", int64(10)}, {"/system/users", "用户管理", "users", "users:read", "users", int64(20)}, {"/system/roles", "角色权限", "shield", "roles:read", "roles", int64(30)}, {"/system/menus", "路由与菜单", "layers", "menus:read", "menus", int64(40)}, {"/settings", "页面设置", "monitor", "", "settings", int64(50)}, {"/ai/settings", "AI 接口设置", "settings", "ai:read", "ai-settings", int64(55)}}
	for i, r := range rows {
		var permission *string
		if perm := str(r[3]); perm != "" {
			permission = &perm
		}
		state.Menus = append(state.Menus, Menu{ID: int64(i + 1), Path: str(r[0]), Title: str(r[1]), Icon: str(r[2]), Permission: permission, SortOrder: intValue(r[5]), Visible: true, PageKey: str(r[4]), Type: "page", Meta: map[string]any{}})
	}
	return state
}
func mustExec(tx *sql.Tx, query string, args ...any) {
	if _, err := tx.Exec(query, args...); err != nil {
		panic(err)
	}
}
func all(tx *sql.Tx, table string) []map[string]any {
	rows, err := tx.Query("SELECT * FROM " + table)
	if err != nil {
		panic(err)
	}
	defer rows.Close()
	columns, err := rows.Columns()
	if err != nil {
		panic(err)
	}
	result := []map[string]any{}
	for rows.Next() {
		values := make([]any, len(columns))
		ptrs := make([]any, len(columns))
		for i := range values {
			ptrs[i] = &values[i]
		}
		if err = rows.Scan(ptrs...); err != nil {
			panic(err)
		}
		row := map[string]any{}
		for i, c := range columns {
			row[c] = values[i]
		}
		result = append(result, row)
	}
	if err = rows.Err(); err != nil {
		panic(err)
	}
	return result
}
func nullableInt(value any) *int64 {
	if value == nil {
		return nil
	}
	n := intValue(value)
	return &n
}
func nullableString(value any) *string {
	if value == nil {
		return nil
	}
	s := str(value)
	return &s
}
func tableExists(tx *sql.Tx, name string) bool {
	rows := all(tx, "sqlite_master")
	for _, r := range rows {
		if str(r["name"]) == name && str(r["type"]) == "table" {
			return true
		}
	}
	return false
}
func loadState(tx *sql.Tx) *State {
	s := &State{Next: map[string]int64{}, Users: []User{}, Roles: []Role{}, Menus: []Menu{}, Departments: []Department{}, Settings: map[string]Settings{}, AiProfiles: map[int64][]AiProfile{}, AiActive: map[int64]*int64{}, AiPrompts: map[int64][]AiPrompt{}, AiKnowledge: map[int64][]AiKnowledge{}, AiCalls: map[int64][]AiCall{}, Audit: []Audit{}, Sessions: map[string]*Session{}, Attempts: map[string]*Attempt{}}
	roles, assignments, permissions := all(tx, "os_role"), all(tx, "os_user_role"), all(tx, "os_role_permission")
	pcV2 := tableExists(tx, "os_department")
	var roleMenus []map[string]any
	if pcV2 {
		roleMenus = all(tx, "os_role_menu")
	}
	userRows, menuRows := all(tx, "os_user"), all(tx, "os_menu")
	for _, r := range all(tx, "os_sequence") {
		s.Next[str(r["name"])] = intValue(r["next_id"])
	}
	for _, r := range roles {
		values := []string{}
		for _, p := range permissions {
			if intValue(p["role_id"]) == intValue(r["id"]) {
				values = append(values, str(p["permission_code"]))
			}
		}
		role := Role{ID: intValue(r["id"]), Code: str(r["code"]), Name: str(r["name"]), BuiltIn: intValue(r["built_in"]) == 1, Permissions: values, Enabled: true}
		if pcV2 {
			role.Enabled = intValue(r["enabled"]) == 1
			role.Remark = str(r["remark"])
			role.CreatedAt = str(r["created_at"])
			for _, g := range roleMenus {
				if intValue(g["role_id"]) == role.ID {
					role.MenuIds = append(role.MenuIds, intValue(g["menu_id"]))
				}
			}
			sort.Slice(role.MenuIds, func(i, j int) bool { return role.MenuIds[i] < role.MenuIds[j] })
		}
		s.Roles = append(s.Roles, role)
	}
	userByID := map[int64]map[string]any{}
	for _, r := range userRows {
		userByID[intValue(r["id"])] = r
	}
	for _, r := range userRows {
		values := []string{}
		for _, a := range assignments {
			if intValue(a["user_id"]) == intValue(r["id"]) {
				for _, role := range s.Roles {
					if role.ID == intValue(a["role_id"]) {
						values = append(values, role.Code)
					}
				}
			}
		}
		user := User{ID: intValue(r["id"]), Username: str(r["username"]), DisplayName: str(r["display_name"]), Email: str(r["email"]), Password: str(r["password_hash"]), Enabled: intValue(r["enabled"]) == 1, AuthVersion: intValue(r["auth_version"]), Roles: values, CreatedAt: str(r["created_at"])}
		if pcV2 {
			user.Phone = str(r["phone"])
			user.Gender = str(r["gender"])
			user.DeptID = nullableInt(r["dept_id"])
			user.Remark = str(r["remark"])
			user.Avatar = str(r["avatar"])
		}
		s.Users = append(s.Users, user)
	}
	menuByID := map[int64]map[string]any{}
	for _, r := range menuRows {
		menuByID[intValue(r["id"])] = r
	}
	for _, r := range menuRows {
		menu := Menu{ID: intValue(r["id"]), ParentID: nullableInt(r["parent_id"]), Path: str(r["path"]), Title: str(r["title"]), Icon: str(r["icon"]), Permission: nullableString(r["permission"]), SortOrder: intValue(r["sort_order"]), Visible: intValue(r["visible"]) == 1, PageKey: str(r["page_key"])}
		if pcV2 {
			menu.Type = str(r["type"])
			if menu.Type == "" {
				menu.Type = "page"
			}
			meta := map[string]any{}
			if raw := str(r["meta"]); raw != "" {
				_ = json.Unmarshal([]byte(raw), &meta)
			}
			menu.Meta = meta
		}
		s.Menus = append(s.Menus, menu)
	}
	if pcV2 {
		for _, r := range all(tx, "os_department") {
			s.Departments = append(s.Departments, Department{ID: intValue(r["id"]), ParentID: nullableInt(r["parent_id"]), Name: str(r["name"]), SortOrder: intValue(r["sort_order"]), Enabled: intValue(r["enabled"]) == 1, Leader: str(r["leader"]), Phone: str(r["phone"]), Email: str(r["email"]), Remark: str(r["remark"]), CreatedAt: str(r["created_at"])})
		}
	}
	_ = userByID
	_ = menuByID
	for _, r := range all(tx, "os_page_setting") {
		s.Settings[strconv.FormatInt(intValue(r["user_id"]), 10)] = Settings{str(r["theme"]), str(r["accent"]), str(r["layout"]), intValue(r["tags"]) == 1, intValue(r["dense"]) == 1}
	}
	audits := all(tx, "os_audit")
	sort.Slice(audits, func(i, j int) bool { return intValue(audits[i]["id"]) < intValue(audits[j]["id"]) })
	for _, r := range audits {
		s.Audit = append(s.Audit, Audit{str(r["actor"]), str(r["action"]), str(r["target"]), str(r["created_at"])})
	}
	for _, r := range all(tx, "os_session") {
		s.Sessions[str(r["id"])] = &Session{nullableInt(r["user_id"]), nullableInt(r["auth_version"]), str(r["csrf"]), intValue(r["expires"])}
	}
	for _, r := range all(tx, "os_login_attempt") {
		s.Attempts[str(r["attempt_key"])] = &Attempt{intValue(r["failures"]), intValue(r["window_start"])}
	}
	if tableExists(tx, "os_ai_profile") {
		for _, r := range all(tx, "os_ai_profile") {
			userID := intValue(r["user_id"])
			s.AiProfiles[userID] = append(s.AiProfiles[userID], AiProfile{ID: intValue(r["id"]), Name: str(r["name"]), ProviderID: str(r["provider_id"]), BaseURL: str(r["base_url"]), ApiKey: str(r["api_key"]), Model: str(r["model"]), SystemPrompt: str(r["system_prompt"]), EnvironmentTag: str(r["environment_tag"]), Enabled: intValue(r["enabled"]) == 1, IsDefault: intValue(r["is_default"]) == 1, Note: str(r["note"]), UpdatedAt: str(r["updated_at"])})
		}
		for _, list := range s.AiProfiles {
			sort.Slice(list, func(i, j int) bool {
				if list[i].IsDefault != list[j].IsDefault {
					return list[i].IsDefault
				}
				return list[i].ID < list[j].ID
			})
		}
		for _, r := range all(tx, "os_ai_active") {
			userID := intValue(r["user_id"])
			s.AiActive[userID] = nullableInt(r["active_profile_id"])
		}
	}
	if tableExists(tx, "os_ai_prompt") {
		for _, r := range all(tx, "os_ai_prompt") {
			userID := intValue(r["user_id"])
			s.AiPrompts[userID] = append(s.AiPrompts[userID], AiPrompt{ID: intValue(r["id"]), Name: str(r["name"]), Content: str(r["content"]), VariablesJSON: str(r["variables_json"]), UpdatedAt: str(r["updated_at"])})
		}
	}
	if tableExists(tx, "os_ai_knowledge") {
		for _, r := range all(tx, "os_ai_knowledge") {
			userID := intValue(r["user_id"])
			s.AiKnowledge[userID] = append(s.AiKnowledge[userID], AiKnowledge{ID: intValue(r["id"]), Name: str(r["name"]), SourceURI: str(r["source_uri"]), Note: str(r["note"]), UpdatedAt: str(r["updated_at"])})
		}
	}
	if tableExists(tx, "os_ai_call") {
		for _, r := range all(tx, "os_ai_call") {
			userID := intValue(r["user_id"])
			s.AiCalls[userID] = append(s.AiCalls[userID], AiCall{ID: intValue(r["id"]), ProfileID: nullableInt(r["profile_id"]), PromptID: nullableInt(r["prompt_id"]), Model: str(r["model"]), Status: str(r["status"]), LatencyMs: intValue(r["latency_ms"]), ErrorMessage: nullableString(r["error_message"]), CreatedAt: str(r["created_at"])})
		}
	}
	ensureSeedRolePermissions(s)
	ensureAiSupport(s)
	ensureObservabilitySupport(s)
	ensureMicroRegistrySupport(s)
	ensureDesktopDiagSupport(s)
	ensureAiStudioSupport(s)
	ensurePluginsSupport(s)
	ensureWebhooksSupport(s)
	ensureMessageChannelsSupport(s)
	return s
}

func ensureSeedRolePermissions(s *State) {
	seeds := map[string][]string{
		"editor": {"dashboard:read", "users:read", "users:write"},
		"viewer": {"dashboard:read", "users:read"},
	}
	for i := range s.Roles {
		perms, ok := seeds[s.Roles[i].Code]
		if !ok {
			continue
		}
		for _, code := range perms {
			if !contains(s.Roles[i].Permissions, code) {
				s.Roles[i].Permissions = append(s.Roles[i].Permissions, code)
			}
		}
	}
}

type TableRows struct {
	Columns  string
	KeyCount int
	Rows     [][]any
}

func flag(value bool) int {
	if value {
		return 1
	}
	return 0
}
func ptrInt(value *int64) any {
	if value == nil {
		return nil
	}
	return *value
}
func ptrString(value *string) any {
	if value == nil {
		return nil
	}
	return *value
}
func relationalRows(s *State, pcV2 bool) map[string]TableRows {
	result := map[string]TableRows{}
	if s == nil {
		return result
	}
	roleIDs := map[string]int64{}
	userIDs := map[int64]bool{}
	add := func(name, columns string, count int, rows [][]any) { result[name] = TableRows{columns, count, rows} }
	rows := [][]any{}
	for _, r := range s.Roles {
		roleIDs[r.Code] = r.ID
		if pcV2 {
			rows = append(rows, []any{r.ID, r.Code, r.Name, flag(r.BuiltIn), flag(r.Enabled), r.Remark, r.CreatedAt})
		} else {
			rows = append(rows, []any{r.ID, r.Code, r.Name, flag(r.BuiltIn)})
		}
	}
	if pcV2 {
		add("os_role", "id,code,name,built_in,enabled,remark,created_at", 1, rows)
	} else {
		add("os_role", "id,code,name,built_in", 1, rows)
	}
	rows = [][]any{}
	for _, r := range s.Users {
		userIDs[r.ID] = true
		if pcV2 {
			rows = append(rows, []any{r.ID, r.Username, r.DisplayName, r.Email, r.Password, flag(r.Enabled), r.AuthVersion, r.CreatedAt, r.Phone, genderOrDefault(r.Gender), ptrInt(r.DeptID), r.Remark, r.Avatar})
		} else {
			rows = append(rows, []any{r.ID, r.Username, r.DisplayName, r.Email, r.Password, flag(r.Enabled), r.AuthVersion, r.CreatedAt})
		}
	}
	if pcV2 {
		add("os_user", "id,username,display_name,email,password_hash,enabled,auth_version,created_at,phone,gender,dept_id,remark,avatar", 1, rows)
	} else {
		add("os_user", "id,username,display_name,email,password_hash,enabled,auth_version,created_at", 1, rows)
	}
	rows = [][]any{}
	for _, u := range s.Users {
		for _, code := range u.Roles {
			rows = append(rows, []any{u.ID, roleIDs[code]})
		}
	}
	add("os_user_role", "user_id,role_id", 2, rows)
	rows = [][]any{}
	for _, r := range s.Roles {
		for _, code := range r.Permissions {
			rows = append(rows, []any{r.ID, code})
		}
	}
	add("os_role_permission", "role_id,permission_code", 2, rows)
	rows = [][]any{}
	for _, r := range s.Roles {
		menuIDs := map[int64]bool{}
		for _, id := range r.MenuIds {
			menuIDs[id] = true
		}
		for _, m := range s.Menus {
			if menuIDs[m.ID] {
				rows = append(rows, []any{r.ID, m.ID})
			}
		}
	}
	if pcV2 {
		add("os_role_menu", "role_id,menu_id", 2, rows)
	}
	rows = [][]any{}
	for _, r := range s.Menus {
		menuType, meta := r.Type, "{}"
		if menuType == "" {
			menuType = "page"
		}
		if r.Meta != nil {
			meta = encode(r.Meta)
		}
		if pcV2 {
			rows = append(rows, []any{r.ID, ptrInt(r.ParentID), r.Path, r.Title, r.Icon, ptrString(r.Permission), r.SortOrder, flag(r.Visible), r.PageKey, menuType, meta})
		} else {
			rows = append(rows, []any{r.ID, ptrInt(r.ParentID), r.Path, r.Title, r.Icon, ptrString(r.Permission), r.SortOrder, flag(r.Visible), r.PageKey})
		}
	}
	if pcV2 {
		add("os_menu", "id,parent_id,path,title,icon,permission,sort_order,visible,page_key,type,meta", 1, rows)
	} else {
		add("os_menu", "id,parent_id,path,title,icon,permission,sort_order,visible,page_key", 1, rows)
	}
	rows = [][]any{}
	for _, r := range s.Departments {
		rows = append(rows, []any{r.ID, ptrInt(r.ParentID), r.Name, r.SortOrder, flag(r.Enabled), r.Leader, r.Phone, r.Email, r.Remark, r.CreatedAt})
	}
	if pcV2 {
		add("os_department", "id,parent_id,name,sort_order,enabled,leader,phone,email,remark,created_at", 1, rows)
	}
	rows = [][]any{}
	for id, r := range s.Settings {
		uid, _ := strconv.ParseInt(id, 10, 64)
		if userIDs[uid] {
			rows = append(rows, []any{uid, r.Theme, r.Accent, r.Layout, flag(r.Tags), flag(r.Dense)})
		}
	}
	add("os_page_setting", "user_id,theme,accent,layout,tags,dense", 1, rows)
	rows = [][]any{}
	for userID, list := range s.AiProfiles {
		for _, r := range list {
			rows = append(rows, []any{r.ID, userID, r.Name, r.ProviderID, r.BaseURL, r.ApiKey, r.Model, r.SystemPrompt, r.EnvironmentTag, flag(r.Enabled), flag(r.IsDefault), r.Note, r.UpdatedAt})
		}
	}
	add("os_ai_profile", "id,user_id,name,provider_id,base_url,api_key,model,system_prompt,environment_tag,enabled,is_default,note,updated_at", 1, rows)
	rows = [][]any{}
	for userID, activeID := range s.AiActive {
		rows = append(rows, []any{userID, ptrInt(activeID)})
	}
	add("os_ai_active", "user_id,active_profile_id", 1, rows)
	rows = [][]any{}
	for userID, list := range s.AiPrompts {
		for _, r := range list {
			rows = append(rows, []any{r.ID, userID, r.Name, r.Content, r.VariablesJSON, r.UpdatedAt})
		}
	}
	add("os_ai_prompt", "id,user_id,name,content,variables_json,updated_at", 1, rows)
	rows = [][]any{}
	for userID, list := range s.AiKnowledge {
		for _, r := range list {
			rows = append(rows, []any{r.ID, userID, r.Name, r.SourceURI, r.Note, r.UpdatedAt})
		}
	}
	add("os_ai_knowledge", "id,user_id,name,source_uri,note,updated_at", 1, rows)
	rows = [][]any{}
	for userID, list := range s.AiCalls {
		for _, r := range list {
			rows = append(rows, []any{r.ID, userID, ptrInt(r.ProfileID), ptrInt(r.PromptID), r.Model, r.Status, r.LatencyMs, ptrString(r.ErrorMessage), r.CreatedAt})
		}
	}
	add("os_ai_call", "id,user_id,profile_id,prompt_id,model,status,latency_ms,error_message,created_at", 1, rows)
	rows = [][]any{}
	for i, r := range s.Audit {
		rows = append(rows, []any{int64(i + 1), r.Actor, r.Action, r.Target, r.CreatedAt})
	}
	add("os_audit", "id,actor,action,target,created_at", 1, rows)
	rows = [][]any{}
	for id, r := range s.Sessions {
		if r.UserID == nil || userIDs[*r.UserID] {
			rows = append(rows, []any{id, ptrInt(r.UserID), ptrInt(r.AuthVersion), r.CSRF, r.Expires})
		}
	}
	add("os_session", "id,user_id,auth_version,csrf,expires", 1, rows)
	rows = [][]any{}
	for id, r := range s.Attempts {
		rows = append(rows, []any{id, r.Count, r.Start})
	}
	add("os_login_attempt", "attempt_key,failures,window_start", 1, rows)
	rows = [][]any{}
	for id, n := range s.Next {
		rows = append(rows, []any{id, n})
	}
	add("os_sequence", "name,next_id", 1, rows)
	return result
}
func encode(value any) string {
	bytes, err := json.Marshal(value)
	if err != nil {
		panic(err)
	}
	return string(bytes)
}
func clone(s *State) *State {
	result := new(State)
	if err := json.Unmarshal([]byte(encode(s)), result); err != nil {
		panic(err)
	}
	return result
}
func genderOrDefault(value string) string {
	if value == "" {
		return "unknown"
	}
	return value
}
func ensureAiTables(db *sql.DB) {
	_, err := db.Exec(`
CREATE TABLE IF NOT EXISTS os_ai_profile (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, provider_id TEXT NOT NULL, base_url TEXT NOT NULL, api_key TEXT NOT NULL, model TEXT NOT NULL, system_prompt TEXT NOT NULL, environment_tag TEXT NOT NULL, enabled INTEGER NOT NULL, is_default INTEGER NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_active (user_id INTEGER PRIMARY KEY REFERENCES os_user(id) ON DELETE CASCADE, active_profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL);
CREATE INDEX IF NOT EXISTS os_ai_profile_user_idx ON os_ai_profile(user_id);
CREATE TABLE IF NOT EXISTS os_ai_prompt (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, content TEXT NOT NULL, variables_json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_knowledge (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, source_uri TEXT NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_call (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL, prompt_id INTEGER REFERENCES os_ai_prompt(id) ON DELETE SET NULL, model TEXT NOT NULL, status TEXT NOT NULL, latency_ms INTEGER NOT NULL, error_message TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS os_ai_prompt_user_idx ON os_ai_prompt(user_id);
CREATE INDEX IF NOT EXISTS os_ai_knowledge_user_idx ON os_ai_knowledge(user_id);
CREATE INDEX IF NOT EXISTS os_ai_call_user_idx ON os_ai_call(user_id);
`)
	if err != nil {
		panic(err)
	}
}

func ensureObservabilitySupport(s *State) {
	for i := range s.Roles {
		if s.Roles[i].Code != "admin" {
			continue
		}
		for _, code := range []string{"sessions:read", "sessions:write", "audit:read"} {
			if !contains(s.Roles[i].Permissions, code) {
				s.Roles[i].Permissions = append(s.Roles[i].Permissions, code)
			}
		}
	}
	if os.Getenv("MULTIENDSTACK_FEATURE_OBSERVABILITY") != "true" {
		return
	}
	for _, menu := range s.Menus {
		if menu.Path == "/observability" {
			return
		}
	}
	id := s.Next["menus"]
	s.Next["menus"] = id + 1
	perm := "audit:read"
	s.Menus = append(s.Menus, Menu{ID: id, Path: "/observability", Title: "可观测中心", Icon: "monitor", Permission: &perm, SortOrder: 48, Visible: true, PageKey: "observability", Type: "page", Meta: map[string]any{}})
	for i := range s.Roles {
		if s.Roles[i].Code == "admin" {
			s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
			break
		}
	}
}

func ensureMicroRegistrySupport(s *State) {
	if os.Getenv("MULTIENDSTACK_FEATURE_MICRO_REGISTRY") != "true" {
		return
	}
	for _, menu := range s.Menus {
		if menu.Path == "/micro-registry" {
			return
		}
	}
	id := s.Next["menus"]
	s.Next["menus"] = id + 1
	perm := "menus:read"
	s.Menus = append(s.Menus, Menu{ID: id, Path: "/micro-registry", Title: "微应用注册表", Icon: "layers", Permission: &perm, SortOrder: 46, Visible: true, PageKey: "micro-registry", Type: "page", Meta: map[string]any{}})
	for i := range s.Roles {
		if s.Roles[i].Code == "admin" {
			s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
			break
		}
	}
}

func ensureDesktopDiagSupport(s *State) {
	if os.Getenv("MULTIENDSTACK_FEATURE_DESKTOP_DIAG") != "true" {
		return
	}
	for _, menu := range s.Menus {
		if menu.Path == "/desktop-diag" {
			return
		}
	}
	id := s.Next["menus"]
	s.Next["menus"] = id + 1
	perm := "dashboard:read"
	s.Menus = append(s.Menus, Menu{ID: id, Path: "/desktop-diag", Title: "桌面自检", Icon: "monitor", Permission: &perm, SortOrder: 47, Visible: true, PageKey: "desktop-diag", Type: "page", Meta: map[string]any{}})
	for i := range s.Roles {
		if s.Roles[i].Code == "admin" {
			s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
			break
		}
	}
}
func ensureAiSupport(s *State) {
	if s.AiProfiles == nil {
		s.AiProfiles = map[int64][]AiProfile{}
	}
	if s.AiActive == nil {
		s.AiActive = map[int64]*int64{}
	}
	if _, ok := s.Next["aiProfiles"]; !ok {
		next := int64(1)
		for _, list := range s.AiProfiles {
			for _, item := range list {
				if item.ID+1 > next {
					next = item.ID + 1
				}
			}
		}
		s.Next["aiProfiles"] = next
	}
	for i := range s.Roles {
		if s.Roles[i].Code != "admin" {
			continue
		}
		for _, code := range []string{"ai:read", "ai:write"} {
			if !contains(s.Roles[i].Permissions, code) {
				s.Roles[i].Permissions = append(s.Roles[i].Permissions, code)
			}
		}
	}
	perm := "ai:read"
	hasSettings := false
	hasChat := false
	for _, menu := range s.Menus {
		if menu.Path == "/ai/settings" {
			hasSettings = true
		}
		if menu.Path == "/ai/chat" {
			hasChat = true
		}
	}
	if !hasSettings {
		id := s.Next["menus"]
		s.Next["menus"] = id + 1
		s.Menus = append(s.Menus, Menu{ID: id, Path: "/ai/settings", Title: "AI 接口设置", Icon: "settings", Permission: &perm, SortOrder: 55, Visible: true, PageKey: "ai-settings", Type: "page", Meta: map[string]any{}})
		for i := range s.Roles {
			if s.Roles[i].Code == "admin" {
				s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
				break
			}
		}
	}
	if !hasChat {
		id := s.Next["menus"]
		s.Next["menus"] = id + 1
		s.Menus = append(s.Menus, Menu{ID: id, Path: "/ai/chat", Title: "AI 对话", Icon: "chat", Permission: &perm, SortOrder: 54, Visible: true, PageKey: "ai-chat", Type: "page", Meta: map[string]any{"keepAlive": true}})
		for i := range s.Roles {
			if s.Roles[i].Code == "admin" {
				s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
				break
			}
		}
	} else {
		for i := range s.Menus {
			if s.Menus[i].Path != "/ai/chat" {
				continue
			}
			if s.Menus[i].Meta == nil {
				s.Menus[i].Meta = map[string]any{"keepAlive": true}
			} else if _, ok := s.Menus[i].Meta["keepAlive"]; !ok {
				s.Menus[i].Meta["keepAlive"] = true
			}
			break
		}
	}
}
func normalizeAiBaseURL(value string) string {
	return strings.TrimRight(strings.TrimSpace(value), "/")
}
func publicAiProfile(profile AiProfile) AiProfileView {
	return AiProfileView{ID: profile.ID, Name: profile.Name, ProviderID: profile.ProviderID, BaseURL: profile.BaseURL, Model: profile.Model, SystemPrompt: profile.SystemPrompt, EnvironmentTag: profile.EnvironmentTag, Enabled: profile.Enabled, IsDefault: profile.IsDefault, HasApiKey: strings.TrimSpace(profile.ApiKey) != "", Note: profile.Note, UpdatedAt: profile.UpdatedAt}
}
func aiProfilesView(s *State, userID int64) AiProfilesView {
	list := s.AiProfiles[userID]
	profiles := make([]AiProfileView, len(list))
	for i, item := range list {
		profiles[i] = publicAiProfile(item)
	}
	activeID := s.AiActive[userID]
	if activeID != nil {
		found := false
		for _, item := range list {
			if item.ID == *activeID {
				found = true
				break
			}
		}
		if !found {
			activeID = nil
			s.AiActive[userID] = nil
		}
	}
	return AiProfilesView{Profiles: profiles, ActiveProfileID: activeID}
}
func validateAiProfileInput(b map[string]any, existing *AiProfile) AiProfile {
	if !text(b["name"], 80, "") || !text(b["providerId"], 40, "") || !text(b["baseUrl"], 500, "") || !text(b["model"], 120, "") {
		invalid()
	}
	if b["systemPrompt"] != nil && utf8.RuneCountInString(str(b["systemPrompt"])) > 4000 {
		invalid()
	}
	if b["note"] != nil && utf8.RuneCountInString(str(b["note"])) > 500 {
		invalid()
	}
	tag := str(b["environmentTag"])
	if !aiEnvironmentTags[tag] || !boolean(b["enabled"]) || !boolean(b["isDefault"]) {
		invalid()
	}
	baseURL := normalizeAiBaseURL(str(b["baseUrl"]))
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Hostname() == "" {
		invalid("Base URL 无效")
	}
	if err := validateSafeAiURL(baseURL); err != nil {
		invalid(err.Error())
	}
	apiKey := ""
	if existing != nil {
		apiKey = existing.ApiKey
	}
	if b["clearApiKey"] == true {
		apiKey = ""
	} else if key := strings.TrimSpace(str(b["apiKey"])); key != "" {
		if utf8.RuneCountInString(key) > 500 {
			invalid()
		}
		apiKey = key
	}
	systemPrompt := ""
	if b["systemPrompt"] != nil {
		systemPrompt = str(b["systemPrompt"])
	}
	note := ""
	if b["note"] != nil {
		note = strings.TrimSpace(str(b["note"]))
	}
	return AiProfile{Name: strings.TrimSpace(str(b["name"])), ProviderID: strings.TrimSpace(str(b["providerId"])), BaseURL: baseURL, ApiKey: apiKey, Model: strings.TrimSpace(str(b["model"])), SystemPrompt: systemPrompt, EnvironmentTag: tag, Enabled: boolValue(b["enabled"]), IsDefault: boolValue(b["isDefault"]), Note: note}
}
func aiProfileByID(s *State, userID, profileID int64) *AiProfile {
	for i := range s.AiProfiles[userID] {
		if s.AiProfiles[userID][i].ID == profileID {
			return &s.AiProfiles[userID][i]
		}
	}
	return nil
}
func clearAiUserData(s *State, userID int64) {
	delete(s.AiProfiles, userID)
	delete(s.AiActive, userID)
}
func sessionHandle(sid string) string {
	sum := sha256.Sum256([]byte("session-handle:" + sid))
	return hex.EncodeToString(sum[:16])
}
func isPrivateOrReservedIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return true
	}
	if ip4 := ip.To4(); ip4 != nil {
		if ip4[0] == 0 || (ip4[0] == 100 && ip4[1] >= 64 && ip4[1] <= 127) {
			return true
		}
	}
	return false
}
func validateSafeAiURL(baseURL string) error {
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Hostname() == "" || parsed.User != nil {
		return errors.New("Base URL 无效")
	}
	if os.Getenv("MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS") == "true" {
		return nil
	}
	host := strings.ToLower(strings.Trim(parsed.Hostname(), "[]"))
	if host == "localhost" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return errors.New("禁止访问内网或本机 AI 地址（如需访问本地模型请设置 MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS=true）")
	}
	if ip := net.ParseIP(host); ip != nil {
		if isPrivateOrReservedIP(ip) {
			return errors.New("禁止访问内网或本机 AI 地址（如需访问本地模型请设置 MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS=true）")
		}
		return nil
	}
	addrs, err := net.LookupIP(host)
	if err != nil {
		return errors.New("无法解析目标主机：" + host)
	}
	for _, addr := range addrs {
		if isPrivateOrReservedIP(addr) {
			return errors.New("目标地址解析为内网或保留 IP，已拦截")
		}
	}
	return nil
}
func newAiHTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout: timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}
func testAiConnection(baseURL, apiKey string) map[string]any {
	if strings.TrimSpace(apiKey) == "" {
		return map[string]any{"ok": false, "latencyMs": 0, "message": "尚未填写 API Key"}
	}
	normalized := normalizeAiBaseURL(baseURL)
	if strings.TrimSpace(normalized) == "" {
		return map[string]any{"ok": false, "latencyMs": 0, "message": "Base URL 不能为空"}
	}
	started := time.Now()
	if err := validateSafeAiURL(normalized); err != nil {
		return map[string]any{"ok": false, "latencyMs": time.Since(started).Milliseconds(), "message": err.Error()}
	}
	req, err := http.NewRequest(http.MethodGet, normalized+"/models", nil)
	if err != nil {
		return map[string]any{"ok": false, "latencyMs": time.Since(started).Milliseconds(), "message": "连接失败：" + err.Error()}
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(apiKey))
	client := newAiHTTPClient(20 * time.Second)
	resp, err := client.Do(req)
	latencyMs := time.Since(started).Milliseconds()
	if err != nil {
		return map[string]any{"ok": false, "latencyMs": latencyMs, "message": "连接失败：" + err.Error()}
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return map[string]any{"ok": true, "latencyMs": latencyMs, "message": "连接成功"}
	}
	return map[string]any{"ok": false, "latencyMs": latencyMs, "message": fmt.Sprintf("服务返回 HTTP %d", resp.StatusCode)}
}
func probeAiModels(baseURL, apiKey string) map[string]any {
	key := strings.TrimSpace(apiKey)
	normalized := normalizeAiBaseURL(baseURL)
	if strings.TrimSpace(normalized) == "" {
		invalid("Base URL 不能为空")
	}
	if key == "" {
		invalid("请先填写 API Key（编辑已保存配置时可留空以使用已存密钥）")
	}
	if err := validateSafeAiURL(normalized); err != nil {
		invalid(err.Error())
	}
	req, err := http.NewRequest(http.MethodGet, normalized+"/models", nil)
	if err != nil {
		invalid("拉取模型失败：" + err.Error())
	}
	req.Header.Set("Authorization", "Bearer "+key)
	client := newAiHTTPClient(20 * time.Second)
	resp, err := client.Do(req)
	if err != nil {
		invalid("拉取模型失败：" + err.Error())
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		invalid(fmt.Sprintf("拉取模型失败：HTTP %d", resp.StatusCode))
	}
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		invalid("拉取模型失败：" + err.Error())
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		invalid("拉取模型失败：" + err.Error())
	}
	items := []string{}
	if data, ok := payload["data"].([]any); ok {
		for _, entry := range data {
			row, ok := entry.(map[string]any)
			if !ok {
				continue
			}
			modelID := strings.TrimSpace(str(row["id"]))
			if modelID == "" || contains(items, modelID) {
				continue
			}
			items = append(items, modelID)
		}
	}
	sort.Slice(items, func(i, j int) bool {
		return strings.ToLower(items[i]) < strings.ToLower(items[j])
	})
	message := "服务未返回可用模型，请手动填写模型名"
	if len(items) > 0 {
		message = fmt.Sprintf("已拉取 %d 个模型", len(items))
	}
	return map[string]any{"items": items, "message": message}
}

type aiChatPlan struct {
	ProfileID int64
	Model     string
	APIKey    string
	BaseURL   string
	Messages  []map[string]string
}

func planAiChat(s *State, userID int64, body map[string]any) aiChatPlan {
	message := strings.TrimSpace(str(body["message"]))
	if message == "" || utf8.RuneCountInString(message) > 8000 {
		invalid("请输入有效消息")
	}
	view := aiProfilesView(s, userID)
	var profileID *int64
	if body["profileId"] == nil {
		profileID = view.ActiveProfileID
	} else if integer(body["profileId"]) {
		value := int64(body["profileId"].(float64))
		profileID = &value
	} else {
		invalid()
	}
	profile := (*AiProfile)(nil)
	if profileID != nil {
		profile = aiProfileByID(s, userID, *profileID)
	}
	if profile == nil {
		for i := range s.AiProfiles[userID] {
			item := &s.AiProfiles[userID][i]
			if item.Enabled && item.IsDefault {
				profile = item
				break
			}
		}
	}
	if profile == nil {
		for i := range s.AiProfiles[userID] {
			item := &s.AiProfiles[userID][i]
			if item.Enabled {
				profile = item
				break
			}
		}
	}
	if profile == nil {
		invalid("请先在 AI 接口设置中配置并启用至少一个模型")
	}
	if !profile.Enabled {
		invalid("当前配置已停用，请先启用或更换配置")
	}
	apiKey := strings.TrimSpace(profile.ApiKey)
	if apiKey == "" {
		invalid("当前配置尚未保存 API Key，请先到 AI 接口设置填写")
	}
	model := strings.TrimSpace(profile.Model)
	if model == "" {
		invalid("当前配置缺少模型名称")
	}
	messages := []map[string]string{}
	if prompt := strings.TrimSpace(profile.SystemPrompt); prompt != "" {
		messages = append(messages, map[string]string{"role": "system", "content": prompt})
	}
	if history, ok := body["history"].([]any); ok {
		start := 0
		if len(history) > 20 {
			start = len(history) - 20
		}
		for _, raw := range history[start:] {
			turn, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			role := strings.TrimSpace(str(turn["role"]))
			content := strings.TrimSpace(str(turn["content"]))
			if (role != "user" && role != "assistant") || content == "" || utf8.RuneCountInString(content) > 8000 {
				continue
			}
			messages = append(messages, map[string]string{"role": role, "content": content})
		}
	}
	messages = append(messages, map[string]string{"role": "user", "content": message})
	return aiChatPlan{
		ProfileID: profile.ID,
		Model:     model,
		APIKey:    apiKey,
		BaseURL:   normalizeAiBaseURL(profile.BaseURL),
		Messages:  messages,
	}
}

func extractChatReply(result map[string]any) string {
	choices, ok := result["choices"].([]any)
	if !ok || len(choices) == 0 {
		return ""
	}
	first, ok := choices[0].(map[string]any)
	if !ok {
		return ""
	}
	if messageObj, ok := first["message"].(map[string]any); ok && messageObj["content"] != nil {
		return strings.TrimSpace(str(messageObj["content"]))
	}
	if first["text"] != nil {
		return strings.TrimSpace(str(first["text"]))
	}
	return ""
}

func extractStreamDelta(parsed map[string]any) string {
	choices, ok := parsed["choices"].([]any)
	if !ok || len(choices) == 0 {
		return ""
	}
	first, ok := choices[0].(map[string]any)
	if !ok {
		return ""
	}
	if delta, ok := first["delta"].(map[string]any); ok && delta["content"] != nil {
		return str(delta["content"])
	}
	if messageObj, ok := first["message"].(map[string]any); ok && messageObj["content"] != nil {
		return str(messageObj["content"])
	}
	if first["text"] != nil {
		return str(first["text"])
	}
	return ""
}

func writeSSE(w http.ResponseWriter, payload map[string]any) error {
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(w, "data: %s\n\n", raw)
	if flusher, ok := w.(http.Flusher); ok {
		flusher.Flush()
	}
	return err
}

func buildAiChatPayload(planned aiChatPlan, stream bool) ([]byte, error) {
	payload := map[string]any{"model": planned.Model, "messages": planned.Messages, "temperature": 0.7}
	if planned.Model == "LongCat-2.5" && (strings.EqualFold(planned.BaseURL, "https://api.longcat.chat/openai") ||
		strings.EqualFold(planned.BaseURL, "https://api.longcat.chat/openai/v1")) {
		payload["thinking"] = map[string]string{"type": "disabled"}
	}
	if stream {
		payload["stream"] = true
	}
	return json.Marshal(payload)
}

func aiChat(s *State, userID int64, body map[string]any) map[string]any {
	planned := planAiChat(s, userID, body)
	if err := validateSafeAiURL(planned.BaseURL); err != nil {
		invalid(err.Error())
	}
	payload, err := buildAiChatPayload(planned, false)
	if err != nil {
		invalid("模型调用失败：" + err.Error())
	}
	started := time.Now()
	req, err := http.NewRequest(http.MethodPost, planned.BaseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		invalid("模型调用失败：" + err.Error())
	}
	req.Header.Set("Authorization", "Bearer "+planned.APIKey)
	req.Header.Set("Content-Type", "application/json")
	client := newAiHTTPClient(180 * time.Second)
	resp, err := client.Do(req)
	if err != nil {
		invalid("模型调用失败：" + err.Error())
	}
	defer resp.Body.Close()
	latencyMs := time.Since(started).Milliseconds()
	if latencyMs < 1 {
		latencyMs = 1
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		invalid(fmt.Sprintf("模型调用失败：HTTP %d", resp.StatusCode))
	}
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		invalid("模型调用失败：" + err.Error())
	}
	var result map[string]any
	if err := json.Unmarshal(raw, &result); err != nil {
		invalid("模型调用失败：" + err.Error())
	}
	reply := extractChatReply(result)
	if reply == "" {
		invalid("模型未返回有效内容")
	}
	return map[string]any{"reply": reply, "latencyMs": latencyMs, "model": planned.Model, "profileId": planned.ProfileID}
}

func aiChatStream(planned aiChatPlan, w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	if err := validateSafeAiURL(planned.BaseURL); err != nil {
		_ = writeSSE(w, map[string]any{"type": "error", "message": err.Error()})
		return
	}
	payload, err := buildAiChatPayload(planned, true)
	if err != nil {
		_ = writeSSE(w, map[string]any{"type": "error", "message": "模型调用失败：" + err.Error()})
		return
	}
	started := time.Now()
	req, err := http.NewRequest(http.MethodPost, planned.BaseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		_ = writeSSE(w, map[string]any{"type": "error", "message": "模型调用失败：" + err.Error()})
		return
	}
	req.Header.Set("Authorization", "Bearer "+planned.APIKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	client := newAiHTTPClient(180 * time.Second)
	resp, err := client.Do(req)
	if err != nil {
		_ = writeSSE(w, map[string]any{"type": "error", "message": "模型调用失败：" + err.Error()})
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_ = writeSSE(w, map[string]any{"type": "error", "message": fmt.Sprintf("模型调用失败：HTTP %d", resp.StatusCode)})
		return
	}
	reply := ""
	contentType := resp.Header.Get("Content-Type")
	if strings.Contains(contentType, "application/json") && !strings.Contains(contentType, "event-stream") {
		raw, err := io.ReadAll(resp.Body)
		if err != nil {
			_ = writeSSE(w, map[string]any{"type": "error", "message": "模型调用失败：" + err.Error()})
			return
		}
		var result map[string]any
		if err := json.Unmarshal(raw, &result); err != nil {
			_ = writeSSE(w, map[string]any{"type": "error", "message": "模型调用失败：" + err.Error()})
			return
		}
		reply = extractChatReply(result)
		if reply == "" {
			_ = writeSSE(w, map[string]any{"type": "error", "message": "模型未返回有效内容"})
			return
		}
		_ = writeSSE(w, map[string]any{"type": "delta", "text": reply})
	} else {
		reader := bufio.NewReader(resp.Body)
		for {
			line, err := reader.ReadString('\n')
			if len(line) > 0 {
				line = strings.TrimRight(line, "\r\n")
				if strings.HasPrefix(line, "data:") {
					data := strings.TrimSpace(line[5:])
					if data != "" && data != "[DONE]" {
						var parsed map[string]any
						if json.Unmarshal([]byte(data), &parsed) == nil {
							delta := extractStreamDelta(parsed)
							if delta != "" {
								reply += delta
								_ = writeSSE(w, map[string]any{"type": "delta", "text": delta})
							}
						}
					}
				}
			}
			if err != nil {
				if err != io.EOF {
					_ = writeSSE(w, map[string]any{"type": "error", "message": "模型调用失败：" + err.Error()})
					return
				}
				break
			}
		}
	}
	if strings.TrimSpace(reply) == "" {
		_ = writeSSE(w, map[string]any{"type": "error", "message": "模型未返回有效内容"})
		return
	}
	latencyMs := time.Since(started).Milliseconds()
	if latencyMs < 1 {
		latencyMs = 1
	}
	_ = writeSSE(w, map[string]any{
		"type":      "done",
		"reply":     reply,
		"latencyMs": latencyMs,
		"model":     planned.Model,
		"profileId": planned.ProfileID,
	})
}
func saveState(tx *sql.Tx, s, before *State) {
	pcV2 := tableExists(tx, "os_department")
	if !pcV2 {
		current := relationalRows(s, false)
		for _, table := range []string{"os_role", "os_user", "os_user_role", "os_role_permission", "os_menu", "os_page_setting", "os_ai_profile", "os_ai_active", "os_audit", "os_session", "os_login_attempt", "os_sequence"} {
			data, ok := current[table]
			if !ok {
				continue
			}
			columns := strings.Split(data.Columns, ",")
			query := "INSERT INTO " + table + " (" + data.Columns + ") VALUES (" + strings.Repeat("?,", len(columns)-1) + "?)"
			for _, row := range data.Rows {
				mustExec(tx, query, row...)
			}
		}
		return
	}
	current, previous := relationalRows(s, true), relationalRows(before, true)
	for _, table := range []string{"os_session", "os_page_setting", "os_ai_active", "os_ai_profile", "os_ai_prompt", "os_ai_knowledge", "os_ai_call", "os_user_role", "os_role_permission", "os_role_menu", "os_menu", "os_user", "os_role", "os_department", "os_audit", "os_login_attempt", "os_sequence"} {
		data, ok := current[table]
		if !ok {
			continue
		}
		kept := map[string]bool{}
		for _, r := range data.Rows {
			kept[encode(r[:data.KeyCount])] = true
		}
		columns := strings.Split(data.Columns, ",")
		where := []string{}
		for _, c := range columns[:data.KeyCount] {
			where = append(where, c+"=?")
		}
		for _, r := range previous[table].Rows {
			if !kept[encode(r[:data.KeyCount])] {
				mustExec(tx, "DELETE FROM "+table+" WHERE "+strings.Join(where, " AND "), r[:data.KeyCount]...)
			}
		}
	}
	for _, table := range []string{"os_department", "os_role", "os_user", "os_menu", "os_user_role", "os_role_permission", "os_role_menu", "os_page_setting", "os_ai_profile", "os_ai_active", "os_ai_prompt", "os_ai_knowledge", "os_ai_call", "os_audit", "os_session", "os_login_attempt", "os_sequence"} {
		data, ok := current[table]
		if !ok {
			continue
		}
		old := map[string]string{}
		for _, r := range previous[table].Rows {
			old[encode(r[:data.KeyCount])] = encode(r)
		}
		columns := strings.Split(data.Columns, ",")
		placeholders := []string{}
		updates := []string{}
		for _, c := range columns {
			placeholders = append(placeholders, "?")
			updates = append(updates, c+"=excluded."+c)
		}
		action := "DO NOTHING"
		if len(columns) > data.KeyCount {
			action = "DO UPDATE SET " + strings.Join(updates[data.KeyCount:], ",")
		}
		query := "INSERT INTO " + table + " (" + data.Columns + ") VALUES (" + strings.Join(placeholders, ",") + ") ON CONFLICT (" + strings.Join(columns[:data.KeyCount], ",") + ") " + action
		for _, r := range data.Rows {
			if old[encode(r[:data.KeyCount])] != encode(r) {
				mustExec(tx, query, r...)
			}
		}
	}
}
func userByID(s *State, id int64) *User {
	for i := range s.Users {
		if s.Users[i].ID == id {
			return &s.Users[i]
		}
	}
	return nil
}
func rolePermissions(_ *State, role *Role) []string {
	return role.Permissions
}
func roleEnabled(role *Role) bool {
	if role.CreatedAt != "" {
		return role.Enabled
	}
	return true
}
func actorFor(s *State, id int64) *Actor {
	user := userByID(s, id)
	if user == nil || !user.Enabled {
		return nil
	}
	roles, permissions := []string{}, []string{}
	for _, r := range s.Roles {
		if roleEnabled(&r) && contains(user.Roles, r.Code) {
			roles = append(roles, r.Code)
			permissions = append(permissions, rolePermissions(s, &r)...)
		}
	}
	sort.Strings(roles)
	permissions = unique(permissions)
	sort.Strings(permissions)
	return &Actor{ID: strconv.FormatInt(user.ID, 10), Username: user.Username, DisplayName: user.DisplayName, Email: user.Email, Phone: user.Phone, Gender: genderOrDefault(user.Gender), DeptID: user.DeptID, Remark: user.Remark, Avatar: user.Avatar, Roles: roles, Permissions: permissions}
}
func validateUser(b map[string]any) []string {
	roles, ok := texts(b["roles"], 64)
	_, passwordOK := b["password"].(string)
	if !usernameOK(b["username"]) || !text(b["displayName"], 80, "") || !email(b["email"]) || !boolean(b["enabled"]) || !ok || len(roles) < 1 || len(roles) > 20 || (b["password"] != nil && (!passwordOK || utf8.RuneCountInString(str(b["password"])) > 128)) {
		invalid()
	}
	return roles
}
func validateRole(b map[string]any) []string {
	permissions, ok := texts(b["permissions"], 64)
	if !text(b["code"], 64, `[a-z][a-z0-9_-]{1,63}`) || !text(b["name"], 80, "") || !ok || len(permissions) > 100 {
		invalid()
	}
	return permissions
}
func validateMenu(b map[string]any) {
	_, permissionOK := b["permission"].(string)
	if !text(b["path"], 100, `/(?:[a-zA-Z0-9_-]+/?)*`) || !text(b["title"], 80, "") || !text(b["icon"], 40, "") || (b["permission"] != nil && (!permissionOK || utf8.RuneCountInString(str(b["permission"])) > 64)) || !integer(b["sortOrder"]) || intValue(b["sortOrder"]) < 0 || intValue(b["sortOrder"]) > 10000 || !boolean(b["visible"]) || !text(b["pageKey"], 30, "") || (b["parentId"] != nil && (!integer(b["parentId"]) || intValue(b["parentId"]) < 1)) {
		invalid()
	}
	if !contains(pages, str(b["pageKey"])) || !contains(icons, str(b["icon"])) {
		invalid("未知页面组件或图标")
	}
	if contains([]string{"/", "/login", "/403", "/404", "/profile"}, str(b["path"])) || strings.HasPrefix(str(b["path"]), "/api") {
		invalid("该路由是系统保留路径")
	}
}
func optionalText(b map[string]any, key string, max int, fallback string) string {
	v, ok := b[key]
	if !ok {
		return fallback
	}
	if s, isString := v.(string); !isString || utf8.RuneCountInString(s) > max {
		invalid()
	}
	return v.(string)
}
func pcUserFields(s *State, b map[string]any, old User) (string, string, *int64, string, string) {
	phone := optionalText(b, "phone", 32, old.Phone)
	gender := old.Gender
	if g, ok := b["gender"]; ok {
		gender = str(g)
	}
	if gender == "" {
		gender = "unknown"
	}
	deptID := old.DeptID
	if v, ok := b["deptId"]; ok {
		if v == nil {
			deptID = nil
		} else if integer(v) {
			value := intValue(v)
			deptID = &value
		} else {
			invalid()
		}
	}
	remark := optionalText(b, "remark", 500, old.Remark)
	avatar := optionalText(b, "avatar", 40, old.Avatar)
	if avatar == "" {
		avatar = "avatar-1"
	}
	if !regexp.MustCompile(`^[0-9+(). -]*$`).MatchString(phone) || !contains([]string{"unknown", "male", "female"}, gender) {
		invalid()
	}
	if deptID != nil && (*deptID < 1 || !departmentExists(s, *deptID)) {
		invalid()
	}
	if !regexp.MustCompile(`^avatar-(?:[1-9]|1[0-2])$`).MatchString(avatar) {
		invalid()
	}
	return phone, gender, deptID, remark, avatar
}
func departmentExists(s *State, id int64) bool {
	for _, d := range s.Departments {
		if d.ID == id {
			return true
		}
	}
	return false
}
func menuByID(s *State, id int64) *Menu {
	for i := range s.Menus {
		if s.Menus[i].ID == id {
			return &s.Menus[i]
		}
	}
	return nil
}
func myNotifications(actor *Actor) map[string]any {
	if os.Getenv("MULTIENDSTACK_FEATURE_NOTIFICATIONS") != "true" {
		return map[string]any{"items": []any{}}
	}
	base := time.Now()
	return map[string]any{
		"items": []map[string]any{
			{
				"id": 1, "title": "欢迎使用 MultiEndStack",
				"body": "系统通知已开启；可在个人中心查看账号安全提醒。",
				"level": "info", "createdAt": base.Add(-2 * time.Hour).UTC().Format(time.RFC3339), "read": false,
			},
			{
				"id": 2, "title": "安全提醒",
				"body": "若密码长期未更新，请在「我的 → 账号安全」中修改。",
				"level": "warning", "createdAt": base.Add(-24 * time.Hour).UTC().Format(time.RFC3339), "read": true,
			},
			{
				"id": 3, "title": actor.Username + "，你的会话将在空闲两小时后过期",
				"body": "长时间离开请主动退出登录。",
				"level": "info", "createdAt": base.Add(-25 * time.Minute).UTC().Format(time.RFC3339), "read": false,
			},
		},
	}
}

func pcMenus(s *State, actor *Actor) []Menu {
	ids := map[int64]bool{}
	for _, role := range s.Roles {
		if roleEnabled(&role) && contains(actor.Roles, role.Code) {
			for _, id := range role.MenuIds {
				ids[id] = true
			}
		}
	}
	result := []Menu{}
	for _, menu := range s.Menus {
		visited := map[int64]bool{}
		current := &menu
		allowed := true
		for current != nil {
			if visited[current.ID] || !ids[current.ID] {
				allowed = false
				break
			}
			if current.Permission != nil && *current.Permission != "" && !contains(actor.Permissions, *current.Permission) {
				allowed = false
				break
			}
			if current.Type == "button" {
				if authCode, _ := current.Meta["authCode"].(string); authCode != "" && !contains(actor.Permissions, authCode) {
					allowed = false
					break
				}
			}
			visited[current.ID] = true
			var parent *Menu
			if current.ParentID != nil {
				parent = menuByID(s, *current.ParentID)
			}
			current = parent
		}
		if allowed {
			result = append(result, menu)
		}
	}
	sortMenus(result)
	return result
}
func grantMenuIds(s *State, actor *Actor, values any) []int64 {
	items, ok := values.([]any)
	if !ok {
		if values == nil {
			return nil
		}
		invalid()
	}
	if len(items) > 1000 {
		invalid()
	}
	allowed := map[int64]bool{}
	for _, menu := range pcMenus(s, actor) {
		allowed[menu.ID] = true
	}
	ids := []int64{}
	for _, raw := range items {
		if !integer(raw) || intValue(raw) < 1 {
			invalid()
		}
		id := intValue(raw)
		menu := menuByID(s, id)
		if menu == nil {
			invalid("菜单不存在")
		}
		if !allowed[id] {
			forbidden()
		}
		perms := []string{}
		if menu.Permission != nil && *menu.Permission != "" {
			perms = append(perms, *menu.Permission)
		}
		if menu.Type == "button" {
			if authCode, _ := menu.Meta["authCode"].(string); authCode != "" {
				perms = append(perms, authCode)
			}
		}
		for _, p := range perms {
			if !contains(actor.Permissions, p) {
				forbidden()
			}
		}
		ids = append(ids, id)
	}
	ids = uniqueInt64(ids)
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	return ids
}
func uniqueInt64(values []int64) []int64 {
	seen := map[int64]bool{}
	result := []int64{}
	for _, v := range values {
		if !seen[v] {
			seen[v] = true
			result = append(result, v)
		}
	}
	return result
}
func pcRoleFields(s *State, actor *Actor, b map[string]any, old *Role) (bool, string, string, []int64) {
	enabled := true
	if old != nil && !old.Enabled {
		enabled = false
	}
	if v, ok := b["enabled"]; ok {
		if !boolean(v) {
			invalid()
		}
		enabled = boolValue(v)
	}
	remark := ""
	if old != nil {
		remark = old.Remark
	}
	remark = optionalText(b, "remark", 500, remark)
	created := timestamp()
	if old != nil && old.CreatedAt != "" {
		created = old.CreatedAt
	}
	defaults := []int64{}
	if old != nil && len(old.MenuIds) > 0 {
		defaults = append(defaults, old.MenuIds...)
	} else {
		perms := []string{}
		if items, ok := b["permissions"].([]any); ok {
			for _, item := range items {
				perms = append(perms, str(item))
			}
		} else if old != nil {
			perms = old.Permissions
		}
		for _, m := range s.Menus {
			if m.Permission == nil || *m.Permission == "" || contains(perms, *m.Permission) {
				defaults = append(defaults, m.ID)
			}
		}
	}
	menuIDs := defaults
	if _, ok := b["menuIds"]; ok {
		menuIDs = grantMenuIds(s, actor, b["menuIds"])
	}
	return enabled, remark, created, menuIDs
}
func safeInternalPath(value string) bool {
	return regexp.MustCompile(`^/(?:[a-zA-Z0-9_-]+/?)*$`).MatchString(value) && !strings.HasPrefix(value, "/api") && !contains([]string{"/", "/login", "/403", "/404"}, value)
}
func trustedExternal(value string) string {
	if len(value) > 1000 || regexp.MustCompile(`[\x00-\x20\\]`).MatchString(value) {
		invalid("外部地址无效")
	}
	parsed, err := url.Parse(value)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.User != nil || strings.HasPrefix(parsed.Path, "/api") {
		invalid("外部地址无效")
	}
	loopback := contains([]string{"localhost", "127.0.0.1", "[::1]"}, parsed.Hostname())
	origins := []string{}
	for _, part := range strings.Split(os.Getenv("MULTIENDSTACK_TRUSTED_EXTERNAL_ORIGINS"), ",") {
		part = strings.TrimSpace(part)
		if part != "" {
			origins = append(origins, part)
		}
	}
	if !loopback && (parsed.Scheme != "https" || !contains(origins, parsed.Scheme+"://"+parsed.Host)) {
		invalid("外部地址不在可信来源白名单")
	}
	return parsed.String()
}
func pcMenuFields(s *State, actor *Actor, b map[string]any, old *Menu) (string, map[string]any, string) {
	menuType := "page"
	if old != nil && old.Type != "" {
		menuType = old.Type
	}
	if v, ok := b["type"]; ok {
		menuType = str(v)
	}
	if !contains([]string{"directory", "page", "iframe", "external", "button"}, menuType) {
		invalid("菜单类型无效")
	}
	rawMeta := map[string]any{}
	if old != nil && old.Meta != nil {
		rawMeta = old.Meta
	}
	if v, ok := b["meta"]; ok {
		if v == nil {
			rawMeta = map[string]any{}
		} else if m, isMap := v.(map[string]any); isMap {
			rawMeta = m
		} else {
			invalid()
		}
	}
	meta := map[string]any{}
	for _, key := range []string{"keepAlive", "hiddenTag", "fixedTag", "showParent", "frameLoading"} {
		if v, ok := rawMeta[key]; ok {
			if !boolean(v) {
				invalid()
			}
			meta[key] = boolValue(v)
		}
	}
	for _, key := range []string{"routeName", "redirect", "externalUrl", "activePath", "extraIcon", "enterTransition", "leaveTransition", "authCode"} {
		if v, ok := rawMeta[key]; ok {
			sv := str(v)
			max := 100
			if key == "externalUrl" {
				max = 1000
			}
			if !text(v, max, "") {
				invalid()
			}
			meta[key] = sv
		}
	}
	if routeName, _ := meta["routeName"].(string); routeName != "" {
		if !regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]{0,63}$`).MatchString(routeName) || contains([]string{"login", "profile", "root", "forbidden", "not-found"}, routeName) {
			invalid("路由名称无效或重复")
		}
		for _, m := range s.Menus {
			if (old == nil || m.ID != old.ID) && m.Meta != nil && m.Meta["routeName"] == routeName {
				invalid("路由名称无效或重复")
			}
		}
	}
	for _, key := range []string{"redirect", "activePath"} {
		if pathValue, _ := meta[key].(string); pathValue != "" {
			if !safeInternalPath(pathValue) {
				invalid("站内路径无效")
			}
			var destination *Menu
			for i := range s.Menus {
				if s.Menus[i].Path == pathValue {
					destination = &s.Menus[i]
					break
				}
			}
			if destination == nil || destination.Type == "button" || destination.Type == "directory" {
				forbidden()
			}
			found := false
			for _, m := range pcMenus(s, actor) {
				if m.ID == destination.ID {
					found = true
					break
				}
			}
			if !found {
				forbidden()
			}
		}
	}
	if authCode, _ := meta["authCode"].(string); authCode != "" {
		if !contains(codes(), authCode) {
			invalid("未知按钮权限")
		}
		if !contains(actor.Permissions, authCode) {
			forbidden()
		}
	}
	if menuType == "button" && meta["authCode"] == nil {
		invalid("按钮必须绑定已登记权限")
	}
	if external, ok := meta["externalUrl"].(string); ok && external != "" {
		meta["externalUrl"] = trustedExternal(external)
	}
	if contains([]string{"iframe", "external"}, menuType) && meta["externalUrl"] == nil {
		invalid("请配置可信外部地址")
	}
	if !contains([]string{"iframe", "external"}, menuType) {
		delete(meta, "externalUrl")
	}
	if menuType != "button" {
		delete(meta, "authCode")
	}
	pageKey := str(b["pageKey"])
	if menuType != "page" {
		pageKey = "generic"
	}
	return menuType, meta, pageKey
}
func pcDispatch(s *State, r *http.Request, b map[string]any, actor *Actor, uid int64, audit func(string, any), grantRoles func([]string) []string, invalidate func()) (Result, bool) {
	p, method := r.URL.Path, r.Method
	require := func(values ...string) {
		for _, v := range values {
			if contains(actor.Permissions, v) {
				return
			}
		}
		forbidden()
	}
	if p == "/api/admin/department-options" && method == "GET" {
		require("users:read", "departments:read")
		rows := append([]Department{}, s.Departments...)
		filtered := []Department{}
		for _, d := range rows {
			if d.Enabled {
				filtered = append(filtered, d)
			}
		}
		sort.Slice(filtered, func(i, j int) bool {
			if filtered[i].SortOrder == filtered[j].SortOrder {
				return filtered[i].ID < filtered[j].ID
			}
			return filtered[i].SortOrder < filtered[j].SortOrder
		})
		return Result{200, filtered}, true
	}
	if parts := regexp.MustCompile(`^/api/admin/departments(?:/(\d+))?$`).FindStringSubmatch(p); parts != nil {
		var id *int64
		if parts[1] != "" {
			value, _ := strconv.ParseInt(parts[1], 10, 64)
			id = &value
		}
		perm := "write"
		if method == "GET" {
			perm = "read"
		}
		if method == "DELETE" {
			perm = "delete"
		}
		require("departments:" + perm)
		if method == "GET" && id == nil {
			rows := append([]Department{}, s.Departments...)
			sort.Slice(rows, func(i, j int) bool {
				if rows[i].SortOrder == rows[j].SortOrder {
					return rows[i].ID < rows[j].ID
				}
				return rows[i].SortOrder < rows[j].SortOrder
			})
			return Result{200, rows}, true
		}
		var old *Department
		if id != nil {
			for i := range s.Departments {
				if s.Departments[i].ID == *id {
					old = &s.Departments[i]
					break
				}
			}
			if old == nil {
				missing()
			}
		}
		if method == "DELETE" && old != nil {
			for _, d := range s.Departments {
				if d.ParentID != nil && *d.ParentID == old.ID {
					fail(409, "DEPARTMENT_IN_USE", "部门仍有子部门或用户引用")
				}
			}
			for _, u := range s.Users {
				if u.DeptID != nil && *u.DeptID == old.ID {
					fail(409, "DEPARTMENT_IN_USE", "部门仍有子部门或用户引用")
				}
			}
			for i, d := range s.Departments {
				if d.ID == old.ID {
					s.Departments = append(s.Departments[:i], s.Departments[i+1:]...)
					break
				}
			}
			audit("departments:delete", *id)
			return Result{204, nil}, true
		}
		if (method == "POST" && id == nil) || (method == "PUT" && old != nil) {
			parentID := nullableInt(b["parentId"])
			name := str(b["name"])
			sortOrder := intValue(b["sortOrder"])
			leader := optionalText(b, "leader", 80, "")
			phone := optionalText(b, "phone", 32, "")
			emailAddress := optionalText(b, "email", 254, "")
			remark := optionalText(b, "remark", 500, "")
			if old != nil {
				if parentID == nil && b["parentId"] == nil {
					parentID = old.ParentID
				}
				leader = optionalText(b, "leader", 80, old.Leader)
				phone = optionalText(b, "phone", 32, old.Phone)
				emailAddress = optionalText(b, "email", 254, old.Email)
				remark = optionalText(b, "remark", 500, old.Remark)
			}
			if !text(name, 100, "") || !integer(b["sortOrder"]) || sortOrder < 0 || sortOrder > 9999 || !boolean(b["enabled"]) || !regexp.MustCompile(`^[0-9+(). -]*$`).MatchString(phone) || (emailAddress != "" && !email(emailAddress)) {
				invalid()
			}
			ancestor := parentID
			seen := map[int64]bool{}
			for ancestor != nil {
				if id != nil && *ancestor == *id || seen[*ancestor] {
					invalid("部门层级不能形成循环")
				}
				seen[*ancestor] = true
				if !departmentExists(s, *ancestor) {
					invalid("父部门不存在")
				}
				for _, d := range s.Departments {
					if d.ID == *ancestor {
						ancestor = d.ParentID
						break
					}
				}
			}
			rowID := int64(0)
			if id != nil {
				rowID = *id
			} else {
				rowID = s.Next["departments"]
				s.Next["departments"]++
			}
			created := timestamp()
			if old != nil {
				created = old.CreatedAt
			}
			value := Department{ID: rowID, ParentID: parentID, Name: name, SortOrder: sortOrder, Enabled: boolValue(b["enabled"]), Leader: leader, Phone: phone, Email: emailAddress, Remark: remark, CreatedAt: created}
			if old != nil {
				*old = value
				audit("departments:save", rowID)
				return Result{204, nil}, true
			}
			s.Departments = append(s.Departments, value)
			audit("departments:save", rowID)
			return Result{201, map[string]int64{"id": rowID}}, true
		}
		missing()
	}
	if p == "/api/admin/users/batch-delete" && method == "POST" {
		require("users:delete")
		items, ok := b["ids"].([]any)
		if !ok || len(items) == 0 || len(items) > 100 {
			invalid()
		}
		ids := uniqueInt64(grantMenuIdsFromAny(items))
		for _, id := range ids {
			user := userByID(s, id)
			if user == nil {
				missing()
			}
			if id == uid || contains(user.Roles, "admin") {
				fail(409, "PROTECTED_ADMIN", "不能删除当前账号或超级管理员")
			}
		}
		keep := []User{}
		for _, u := range s.Users {
			if !containsInt64(ids, u.ID) {
				keep = append(keep, u)
			}
		}
		s.Users = keep
		for _, id := range ids {
			delete(s.Settings, strconv.FormatInt(id, 10))
			clearAiUserData(s, id)
			audit("users:delete", id)
		}
		return Result{204, nil}, true
	}
	if parts := regexp.MustCompile(`^/api/admin/users/(\d+)/(roles|status|password)$`).FindStringSubmatch(p); parts != nil && method == "PUT" {
		require("users:write")
		id, _ := strconv.ParseInt(parts[1], 10, 64)
		user := userByID(s, id)
		if user == nil {
			missing()
		}
		isAdmin := contains(user.Roles, "admin")
		switch parts[2] {
		case "roles":
			roles, ok := texts(b["roles"], 64)
			if !ok || len(roles) < 1 || len(roles) > 20 {
				invalid()
			}
			roles = grantRoles(roles)
			if isAdmin && (!contains(actor.Roles, "admin") || !contains(roles, "admin")) {
				fail(409, "PROTECTED_ADMIN", "不能移除管理员角色")
			}
			user.Roles = roles
		case "status":
			if !boolean(b["enabled"]) {
				invalid()
			}
			if isAdmin && (!contains(actor.Roles, "admin") || !boolValue(b["enabled"])) {
				fail(409, "PROTECTED_ADMIN", "不能停用超级管理员")
			}
			if id == uid && !boolValue(b["enabled"]) {
				invalid("不能停用当前登录账号")
			}
			user.Enabled = boolValue(b["enabled"])
		case "password":
			if isAdmin && !contains(actor.Roles, "admin") {
				forbidden()
			}
			user.Password = passwordHash(b["newPassword"])
		}
		user.AuthVersion++
		audit("users:"+parts[2], id)
		if id == uid {
			invalidate()
		}
		return Result{204, nil}, true
	}
	if parts := regexp.MustCompile(`^/api/admin/roles/(\d+)/menus$`).FindStringSubmatch(p); parts != nil {
		roleID, _ := strconv.ParseInt(parts[1], 10, 64)
		var role *Role
		for i := range s.Roles {
			if s.Roles[i].ID == roleID {
				role = &s.Roles[i]
				break
			}
		}
		if role == nil {
			missing()
		}
		if method == "GET" {
			require("roles:read")
			accessible := pcMenus(s, actor)
			allowed := map[int64]bool{}
			for _, m := range accessible {
				allowed[m.ID] = true
			}
			menuIDs := []int64{}
			for _, id := range role.MenuIds {
				if allowed[id] {
					menuIDs = append(menuIDs, id)
				}
			}
			return Result{200, map[string]any{"menuIds": menuIDs, "menus": accessible}}, true
		}
		if method == "PUT" {
			require("roles:write")
			if role.BuiltIn {
				fail(409, "PROTECTED_ROLE", "内置管理员角色不能修改")
			}
			role.MenuIds = grantMenuIds(s, actor, b["menuIds"])
			if perms, ok := b["permissions"]; ok {
				permList, ok := texts(perms, 64)
				if !ok || len(permList) > 100 {
					invalid()
				}
				for _, p := range permList {
					if !contains(codes(), p) {
						invalid()
					}
					if !contains(actor.Permissions, p) {
						forbidden()
					}
				}
				role.Permissions = unique(permList)
			}
			audit("roles:menus", role.ID)
			return Result{204, nil}, true
		}
		missing()
	}
	return Result{}, false
}
func grantMenuIdsFromAny(items []any) []int64 {
	result := []int64{}
	for _, raw := range items {
		if !integer(raw) || intValue(raw) < 1 {
			invalid()
		}
		result = append(result, intValue(raw))
	}
	return uniqueInt64(result)
}
func containsInt64(values []int64, target int64) bool {
	for _, v := range values {
		if v == target {
			return true
		}
	}
	return false
}
func migratePC(db *sql.DB) {
	tx, err := db.Begin()
	if err != nil {
		panic(err)
	}
	defer tx.Rollback()
	var version int64
	if err := tx.QueryRow("SELECT version FROM os_schema_version").Scan(&version); err == nil && version == 2 {
		if err = tx.Commit(); err != nil {
			panic(err)
		}
		return
	}
	sqlStatements := `
CREATE TABLE IF NOT EXISTS os_department(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES os_department(id) DEFERRABLE INITIALLY DEFERRED,name TEXT NOT NULL,sort_order INTEGER NOT NULL,enabled INTEGER NOT NULL,leader TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',remark TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);
ALTER TABLE os_user ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE os_user ADD COLUMN gender TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE os_user ADD COLUMN dept_id INTEGER REFERENCES os_department(id);
ALTER TABLE os_user ADD COLUMN remark TEXT NOT NULL DEFAULT '';
ALTER TABLE os_user ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
ALTER TABLE os_role ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE os_role ADD COLUMN remark TEXT NOT NULL DEFAULT '';
ALTER TABLE os_role ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE os_menu ADD COLUMN type TEXT NOT NULL DEFAULT 'page';
ALTER TABLE os_menu ADD COLUMN meta TEXT NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS os_role_menu(role_id INTEGER NOT NULL REFERENCES os_role(id) ON DELETE CASCADE,menu_id INTEGER NOT NULL REFERENCES os_menu(id) ON DELETE CASCADE,PRIMARY KEY(role_id,menu_id));
CREATE INDEX IF NOT EXISTS os_user_department_idx ON os_user(dept_id);
CREATE INDEX IF NOT EXISTS os_department_parent_idx ON os_department(parent_id);
`
	for _, stmt := range strings.Split(sqlStatements, ";") {
		stmt = strings.TrimSpace(stmt)
		if stmt == "" {
			continue
		}
		if _, err = tx.Exec(stmt); err != nil {
			if strings.Contains(stmt, "ADD COLUMN") && strings.Contains(err.Error(), "duplicate column") {
				continue
			}
			panic(err)
		}
	}
	for _, p := range permissionRows {
		_, _ = tx.Exec("INSERT OR IGNORE INTO os_permission VALUES (?,?,?)", p[0], p[1], p[2])
	}
	var adminID int64
	if err = tx.QueryRow("SELECT id FROM os_role WHERE code='admin'").Scan(&adminID); err != nil {
		panic(err)
	}
	for _, code := range codes() {
		_, _ = tx.Exec("INSERT OR IGNORE INTO os_role_permission VALUES (?,?)", adminID, code)
	}
	nowText := timestamp()
	_, _ = tx.Exec("UPDATE os_role SET created_at=? WHERE created_at=''", nowText)
	_, _ = tx.Exec("UPDATE os_menu SET title='角色管理' WHERE path='/system/roles' AND title='角色权限'")
	_, _ = tx.Exec("UPDATE os_menu SET title='菜单管理' WHERE path='/system/menus' AND title='路由与菜单'")
	var nextMenu int64
	_ = tx.QueryRow("SELECT next_id FROM os_sequence WHERE name='menus'").Scan(&nextMenu)
	var exists int
	_ = tx.QueryRow("SELECT id FROM os_menu WHERE path='/system/departments'").Scan(&exists)
	if exists == 0 {
		_, _ = tx.Exec("INSERT INTO os_menu(id,path,title,icon,permission,sort_order,visible,page_key) VALUES (?,?,?,?,?,?,?,?)", nextMenu, "/system/departments", "部门管理", "folder", "departments:read", 45, 1, "departments")
		_, _ = tx.Exec("UPDATE os_sequence SET next_id=? WHERE name='menus'", nextMenu+1)
	}
	_, _ = tx.Exec("INSERT OR IGNORE INTO os_department(id,name,sort_order,enabled,created_at) VALUES (1,?,?,?,?)", "默认部门", 10, 1, nowText)
	_, _ = tx.Exec("INSERT OR IGNORE INTO os_sequence VALUES ('departments',2)")
	menus, roles, grants := all(tx, "os_menu"), all(tx, "os_role"), all(tx, "os_role_permission")
	for _, role := range roles {
		for _, menu := range menus {
			permissions := []string{}
			for _, g := range grants {
				if intValue(g["role_id"]) == intValue(role["id"]) {
					permissions = append(permissions, str(g["permission_code"]))
				}
			}
			allowed := true
			seen := map[int64]bool{}
			current := menu
			for current != nil {
				if seen[intValue(current["id"])] {
					allowed = false
					break
				}
				seen[intValue(current["id"])] = true
				if perm := str(current["permission"]); perm != "" && !contains(permissions, perm) {
					allowed = false
					break
				}
				var parent map[string]any
				if current["parent_id"] != nil {
					for _, m := range menus {
						if intValue(m["id"]) == intValue(current["parent_id"]) {
							parent = m
							break
						}
					}
				}
				current = parent
			}
			if str(role["code"]) == "admin" || allowed {
				_, _ = tx.Exec("INSERT OR IGNORE INTO os_role_menu VALUES (?,?)", intValue(role["id"]), intValue(menu["id"]))
			}
		}
	}
	mustExec(tx, "UPDATE os_schema_version SET version=2")
	if err = tx.Commit(); err != nil {
		panic(err)
	}
}
func cookieName() string {
	value, ok := os.LookupEnv("MULTIENDSTACK_COOKIE_NAME")
	if !ok {
		return "JSESSIONID"
	}
	if !regexp.MustCompile(`^[A-Za-z0-9_-]{1,80}$`).MatchString(value) {
		panic(errors.New("MULTIENDSTACK_COOKIE_NAME is invalid"))
	}
	return value
}
func dispatch(s *State, w http.ResponseWriter, r *http.Request, b map[string]any) Result {
	p, method := r.URL.Path, r.Method
	now := time.Now().UnixMilli()
	sid := ""
	if cookie, err := r.Cookie(cookieName()); err == nil && regexp.MustCompile(`^[a-f0-9]{64}$`).MatchString(cookie.Value) {
		sid = cookie.Value
	}
	setCookie := func(value string) {
		cookie := &http.Cookie{Name: cookieName(), Value: value, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: os.Getenv("MULTIENDSTACK_COOKIE_SECURE") == "true"}
		if value == "" {
			cookie.MaxAge = -1
		}
		http.SetCookie(w, cookie)
	}
	for id, session := range s.Sessions {
		if session.Expires <= now {
			delete(s.Sessions, id)
		}
	}
	session := s.Sessions[sid]
	var actor *Actor
	invalidate := func() { delete(s.Sessions, sid); session = nil; setCookie("") }
	if session != nil && session.UserID != nil {
		actor = actorFor(s, *session.UserID)
		if actor == nil || session.AuthVersion == nil || userByID(s, *session.UserID).AuthVersion != *session.AuthVersion {
			invalidate()
			actor = nil
		}
	}
	if session != nil {
		session.Expires = now + sessionTTL
	}
	audit := func(action string, target any) {
		username := "system"
		if actor != nil {
			username = actor.Username
		}
		s.Audit = append(s.Audit, Audit{username, action, fmt.Sprint(target), timestamp()})
	}
	grantPermissions := func(values []string) {
		for _, c := range values {
			if !contains(codes(), c) {
				invalid("存在未知权限标识")
			}
			if !contains(actor.Permissions, c) {
				forbidden()
			}
		}
	}
	grantRoles := func(values []string) []string {
		for _, code := range unique(values) {
			var role *Role
			for i := range s.Roles {
				if s.Roles[i].Code == code {
					role = &s.Roles[i]
				}
			}
			if role == nil {
				invalid("角色不存在")
			}
			if role.BuiltIn && !contains(actor.Roles, "admin") {
				forbidden()
			}
			grantPermissions(rolePermissions(s, role))
			items := make([]any, len(role.MenuIds))
			for i, id := range role.MenuIds {
				items[i] = float64(id)
			}
			grantMenuIds(s, actor, items)
		}
		return unique(values)
	}
	require := func(values ...string) {
		for _, v := range values {
			if contains(actor.Permissions, v) {
				return
			}
		}
		forbidden()
	}
	if method == "GET" && p == "/api/auth/sso/providers" {
		return Result{200, ssoProviders()}
	}
	if method == "GET" && p == "/api/health" {
		return Result{200, map[string]string{"status": "UP"}}
	}
	if method == "GET" && p == "/api/auth/csrf" {
		if session == nil {
			sid = token()
			session = &Session{CSRF: token(), Expires: now + sessionTTL}
			s.Sessions[sid] = session
			setCookie(sid)
		}
		return Result{200, map[string]string{"token": session.CSRF, "headerName": "X-CSRF-TOKEN"}}
	}
	if !contains([]string{"GET", "HEAD", "OPTIONS"}, method) && (session == nil || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-CSRF-TOKEN")), []byte(session.CSRF)) != 1) {
		fail(403, "FORBIDDEN", "没有权限，或页面凭据已过期，请刷新重试")
	}
	if method == "POST" && p == "/api/auth/login" {
		if !text(b["username"], 64, "") || !text(b["password"], 128, "") {
			invalid()
		}
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		digest := sha256.Sum256([]byte(strings.ToLower(host + ":" + str(b["username"]))))
		key := hex.EncodeToString(digest[:])
		for id, a := range s.Attempts {
			if a.Start <= now-600000 {
				delete(s.Attempts, id)
			}
		}
		attempt := s.Attempts[key]
		if attempt == nil {
			if len(s.Attempts) >= 10000 {
				fail(429, "LOGIN_LIMIT", "登录请求繁忙，请稍后重试")
			}
			attempt = &Attempt{Start: now}
			s.Attempts[key] = attempt
		}
		if attempt.Count >= 5 {
			fail(429, "LOGIN_LIMIT", "尝试次数过多，请十分钟后再试")
		}
		attempt.Count++
		var user *User
		for i := range s.Users {
			if s.Users[i].Username == str(b["username"]) && s.Users[i].Enabled {
				user = &s.Users[i]
			}
		}
		hash := dummyHash
		if user != nil {
			hash = user.Password
		}
		valid := matches(str(b["password"]), hash)
		if !valid || user == nil {
			fail(401, "INVALID_CREDENTIALS", "账号或密码不正确")
		}
		delete(s.Attempts, key)
		delete(s.Sessions, sid)
		sid = token()
		uid, version := user.ID, user.AuthVersion
		s.Sessions[sid] = &Session{&uid, &version, token(), now + sessionTTL}
		setCookie(sid)
		actor = actorFor(s, user.ID)
		audit("auth:login", actor.Username)
		return Result{200, map[string]any{"user": actor}}
	}
	if actor == nil {
		fail(401, "UNAUTHENTICATED", "请先登录或重新登录")
	}
	uid, _ := strconv.ParseInt(actor.ID, 10, 64)
	if result, handled := pcDispatch(s, r, b, actor, uid, audit, grantRoles, invalidate); handled {
		return result
	}
	if method == "POST" && p == "/api/auth/logout" {
		audit("auth:logout", actor.Username)
		invalidate()
		return Result{204, nil}
	}
	if method == "GET" && p == "/api/auth/me" {
		return Result{200, map[string]any{"user": actor}}
	}
	if method == "GET" && p == "/api/me/menus" {
		return Result{200, pcMenus(s, actor)}
	}
	if method == "GET" && p == "/api/me/notifications" {
		return Result{200, myNotifications(actor)}
	}
	if method == "POST" && p == "/api/me/copilot/chat" {
		payload, ok := copilotChat(s, uid, b)
		if !ok {
			missing()
		}
		return Result{200, payload}
	}
	if p == "/api/me/settings" {
		if method == "GET" {
			settings, ok := s.Settings[actor.ID]
			if !ok {
				settings = Settings{"light", "#10b981", "vertical", true, false}
			}
			return Result{200, settings}
		}
		if method == "PUT" {
			if !contains([]string{"light", "dark"}, str(b["theme"])) || !text(b["accent"], 7, `#[0-9a-fA-F]{6}`) || !contains([]string{"vertical", "horizontal"}, str(b["layout"])) || !boolean(b["tags"]) || !boolean(b["dense"]) {
				invalid()
			}
			settings := Settings{str(b["theme"]), str(b["accent"]), str(b["layout"]), boolValue(b["tags"]), boolValue(b["dense"])}
			s.Settings[actor.ID] = settings
			return Result{200, settings}
		}
	}
	if p == "/api/me/ai-profiles" {
		if method == "GET" {
			require("ai:read")
			return Result{200, aiProfilesView(s, uid)}
		}
		if method == "POST" {
			require("ai:write")
			input := validateAiProfileInput(b, nil)
			list := s.AiProfiles[uid]
			created := input
			created.ID = s.Next["aiProfiles"]
			s.Next["aiProfiles"]++
			created.UpdatedAt = timestamp()
			if created.IsDefault {
				for i := range list {
					list[i].IsDefault = false
				}
			}
			list = append(list, created)
			s.AiProfiles[uid] = list
			if s.AiActive[uid] == nil && created.Enabled {
				activeID := created.ID
				s.AiActive[uid] = &activeID
			}
			audit("ai:create", created.ID)
			return Result{201, publicAiProfile(created)}
		}
	}
	if method == "PUT" && p == "/api/me/ai-profiles/active" {
		require("ai:write")
		var activeID *int64
		if b["activeProfileId"] == nil {
			activeID = nil
		} else if integer(b["activeProfileId"]) {
			value := int64(b["activeProfileId"].(float64))
			activeID = &value
			profile := aiProfileByID(s, uid, value)
			if profile == nil {
				missing()
			}
			if !profile.Enabled {
				invalid("只能激活已启用的配置")
			}
		} else {
			invalid()
		}
		s.AiActive[uid] = activeID
		target := ""
		if activeID != nil {
			target = strconv.FormatInt(*activeID, 10)
		}
		audit("ai:activate", target)
		return Result{200, aiProfilesView(s, uid)}
	}
	if method == "POST" && p == "/api/me/ai-profiles/test-connection" {
		require("ai:write")
		baseURL := str(b["baseUrl"])
		apiKey := ""
		if value, ok := b["apiKey"].(string); ok {
			apiKey = value
		}
		if strings.TrimSpace(apiKey) == "" && b["profileId"] != nil {
			if !integer(b["profileId"]) {
				invalid()
			}
			profile := aiProfileByID(s, uid, int64(b["profileId"].(float64)))
			if profile == nil {
				missing()
			}
			apiKey = profile.ApiKey
		}
		return Result{200, testAiConnection(baseURL, apiKey)}
	}
	if method == "POST" && p == "/api/me/ai-profiles/probe-models" {
		require("ai:write")
		baseURL := str(b["baseUrl"])
		apiKey := ""
		if value, ok := b["apiKey"].(string); ok {
			apiKey = value
		}
		if strings.TrimSpace(apiKey) == "" && b["profileId"] != nil {
			if !integer(b["profileId"]) {
				invalid()
			}
			profile := aiProfileByID(s, uid, int64(b["profileId"].(float64)))
			if profile == nil {
				missing()
			}
			apiKey = profile.ApiKey
		}
		return Result{200, probeAiModels(baseURL, apiKey)}
	}
	if method == "POST" && p == "/api/me/ai-chat" {
		require("ai:read")
		result := aiChat(s, uid, b)
		audit("ai:chat", result["profileId"])
		return Result{200, result}
	}
	if method == "POST" && p == "/api/me/ai-chat/stream" {
		require("ai:read")
		planned := planAiChat(s, uid, b)
		audit("ai:chat", planned.ProfileID)
		return Result{200, sseStream(func(w http.ResponseWriter) {
			aiChatStream(planned, w)
		})}
	}
	if aiMatch := regexp.MustCompile(`^/api/me/ai-profiles/(\d+)(?:/(test))?$`).FindStringSubmatch(p); aiMatch != nil {
		profileID, _ := strconv.ParseInt(aiMatch[1], 10, 64)
		profile := aiProfileByID(s, uid, profileID)
		if profile == nil {
			missing()
		}
		if aiMatch[2] == "test" && method == "POST" {
			require("ai:write")
			result := testAiConnection(profile.BaseURL, profile.ApiKey)
			if !result["ok"].(bool) && result["message"] == "尚未填写 API Key" {
				result["message"] = "尚未保存 API Key"
			}
			return Result{200, result}
		}
		if method == "PUT" {
			require("ai:write")
			input := validateAiProfileInput(b, profile)
			profile.Name = input.Name
			profile.ProviderID = input.ProviderID
			profile.BaseURL = input.BaseURL
			profile.ApiKey = input.ApiKey
			profile.Model = input.Model
			profile.SystemPrompt = input.SystemPrompt
			profile.EnvironmentTag = input.EnvironmentTag
			profile.Enabled = input.Enabled
			profile.IsDefault = input.IsDefault
			profile.Note = input.Note
			profile.UpdatedAt = timestamp()
			if profile.IsDefault {
				for i := range s.AiProfiles[uid] {
					if s.AiProfiles[uid][i].ID != profile.ID {
						s.AiProfiles[uid][i].IsDefault = false
					}
				}
			}
			if s.AiActive[uid] != nil && *s.AiActive[uid] == profile.ID && !profile.Enabled {
				s.AiActive[uid] = nil
			}
			audit("ai:update", profile.ID)
			return Result{200, publicAiProfile(*profile)}
		}
		if method == "DELETE" {
			require("ai:write")
			keep := []AiProfile{}
			for _, item := range s.AiProfiles[uid] {
				if item.ID != profileID {
					keep = append(keep, item)
				}
			}
			s.AiProfiles[uid] = keep
			if s.AiActive[uid] != nil && *s.AiActive[uid] == profileID {
				s.AiActive[uid] = nil
			}
			audit("ai:delete", profileID)
			return Result{204, nil}
		}
	}
	if aiResult, handled := dispatchAiStudio(s, method, p, b, r.URL.Query(), uid, require, audit); handled {
		return *aiResult
	}
	if method == "PUT" && p == "/api/me/profile" {
		if !text(b["displayName"], 80, "") || !email(b["email"]) {
			invalid()
		}
		u := userByID(s, uid)
		u.DisplayName = str(b["displayName"])
		u.Email = str(b["email"])
		audit("profile:update", uid)
		return Result{204, nil}
	}
	if method == "PUT" && p == "/api/me/password" {
		if !text(b["currentPassword"], 128, "") || !text(b["newPassword"], 128, "") {
			invalid()
		}
		u := userByID(s, uid)
		if len(str(b["currentPassword"])) > 72 || !matches(str(b["currentPassword"]), u.Password) {
			invalid("当前密码不正确")
		}
		u.Password = passwordHash(b["newPassword"])
		u.AuthVersion++
		audit("profile:password", uid)
		invalidate()
		return Result{204, nil}
	}
	if method == "GET" && p == "/api/admin/dashboard" {
		require("dashboard:read")
		enabled := 0
		for _, u := range s.Users {
			if u.Enabled {
				enabled++
			}
		}
		return Result{200, map[string]int{"users": len(s.Users), "enabledUsers": enabled, "roles": len(s.Roles), "menus": len(s.Menus)}}
	}
	if method == "GET" && p == "/api/admin/plugins" {
		require("menus:read")
		return Result{200, adminPlugins()}
	}
	if method == "GET" && p == "/api/admin/webhooks" {
		require("audit:read")
		return Result{200, adminWebhooks()}
	}
	if method == "GET" && p == "/api/admin/message-channels" {
		require("menus:read")
		return Result{200, adminMessageChannels()}
	}
	if method == "GET" && p == "/api/admin/observability/health" {
		require("audit:read")
		return Result{200, map[string]any{
			"status": "UP",
			"database": map[string]any{"ok": true, "mode": "sqlite"},
			"sessionStore": map[string]any{"mode": "sqlite", "listable": true},
			"rateLimit": map[string]any{"activeKeys": len(s.Attempts), "maxKeys": 10000},
		}}
	}
	if method == "GET" && p == "/api/admin/sessions" {
		require("sessions:read")
		items := []map[string]any{}
		for id, sessionRow := range s.Sessions {
			if sessionRow == nil || sessionRow.UserID == nil {
				continue
			}
			username, displayName := "", ""
			for _, user := range s.Users {
				if user.ID == *sessionRow.UserID {
					username = user.Username
					displayName = user.DisplayName
					break
				}
			}
			items = append(items, map[string]any{
				"id": sessionHandle(id),
				"userId": *sessionRow.UserID,
				"username": username,
				"displayName": displayName,
				"expiresAt": time.UnixMilli(sessionRow.Expires).UTC().Format("2006-01-02T15:04:05.000Z"),
				"current": id == sid,
			})
		}
		return Result{200, map[string]any{"items": items}}
	}
	if method == "DELETE" && strings.HasPrefix(p, "/api/admin/sessions/") {
		require("sessions:write")
		handle, _ := url.PathUnescape(strings.TrimPrefix(p, "/api/admin/sessions/"))
		matched := ""
		for key, row := range s.Sessions {
			if row != nil && row.UserID != nil && sessionHandle(key) == handle {
				matched = key
				break
			}
		}
		if handle == "" || matched == "" {
			missing()
		}
		if matched == sid {
			fail(409, "CURRENT_SESSION", "不能强制下线当前会话")
		}
		delete(s.Sessions, matched)
		audit("sessions:revoke", handle)
		return Result{204, nil}
	}
	if method == "GET" && p == "/api/admin/audit" {
		require("audit:read")
		q := r.URL.Query()
		actorQ := strings.ToLower(strings.TrimSpace(q.Get("actor")))
		actionQ := strings.ToLower(strings.TrimSpace(q.Get("action")))
		fromQ := q.Get("from")
		toQ := q.Get("to")
		pageRaw := q.Get("page")
		size := 20
		if raw := q.Get("size"); raw != "" {
			if v, err := strconv.Atoi(raw); err == nil {
				if v < 1 {
					v = 1
				}
				if v > 100 {
					v = 100
				}
				size = v
			}
		}
		rows := []Audit{}
		for i := len(s.Audit) - 1; i >= 0; i-- {
			item := s.Audit[i]
			if actorQ != "" && !strings.Contains(strings.ToLower(item.Actor), actorQ) {
				continue
			}
			if actionQ != "" && !strings.Contains(strings.ToLower(item.Action), actionQ) {
				continue
			}
			if fromQ != "" && item.CreatedAt < fromQ {
				continue
			}
			if toQ != "" && item.CreatedAt > toQ {
				continue
			}
			rows = append(rows, item)
		}
		if pageRaw == "" {
			if len(rows) > 30 {
				rows = rows[:30]
			}
			return Result{200, rows}
		}
		page := 1
		if v, err := strconv.Atoi(pageRaw); err == nil && v > 1 {
			page = v
		}
		total := len(rows)
		start := (page - 1) * size
		if start > total {
			start = total
		}
		end := start + size
		if end > total {
			end = total
		}
		return Result{200, map[string]any{"items": rows[start:end], "total": total, "page": page, "size": size}}
	}
	if method == "GET" && p == "/api/admin/role-options" {
		require("users:read")
		rows := []map[string]string{}
		for _, role := range s.Roles {
			if roleEnabled(&role) {
				rows = append(rows, map[string]string{"code": role.Code, "name": role.Name})
			}
		}
		return Result{200, rows}
	}
	if method == "GET" && (p == "/api/admin/permissions" || p == "/api/admin/permission-options") {
		if strings.HasSuffix(p, "permission-options") {
			require("roles:read", "menus:read")
		} else {
			require("roles:read")
		}
		rows := []map[string]string{}
		for _, row := range permissionRows {
			rows = append(rows, map[string]string{"code": row[0], "name": row[1], "module": row[2]})
		}
		return Result{200, rows}
	}
	parts := regexp.MustCompile(`^/api/admin/(users|roles|menus)(?:/(\d+))?$`).FindStringSubmatch(p)
	if parts == nil {
		missing()
	}
	collection := parts[1]
	rowID := int64(0)
	if parts[2] != "" {
		value, err := strconv.ParseInt(parts[2], 10, 64)
		if err != nil {
			missing()
		}
		rowID = value
	}
	hasID := parts[2] != ""
	if ((method == "GET" || method == "POST") && hasID) || ((method == "PUT" || method == "DELETE") && !hasID) || !contains([]string{"GET", "POST", "PUT", "DELETE"}, method) {
		missing()
	}
	permission := "write"
	if method == "GET" {
		permission = "read"
	}
	if method == "DELETE" {
		permission = "delete"
	}
	require(collection + ":" + permission)
	if method == "GET" {
		if collection == "users" {
			q := r.URL.Query()
			search := q.Get("q")
			page, err := queryInt(q, "page", 1)
			if err != nil {
				invalid("分页参数无效")
			}
			size, err := queryInt(q, "size", 10)
			if err != nil {
				invalid("分页参数无效")
			}
			enabled, filteredEnabled := q["enabled"]
			phone := q.Get("phone")
			deptValues, filteredDept := q["deptId"]
			if utf8.RuneCountInString(search) > 80 || page < 1 || page > 100000 || size < 1 || size > 100 || (filteredEnabled && (len(enabled) != 1 || !contains([]string{"true", "false"}, enabled[0]))) || utf8.RuneCountInString(phone) > 32 {
				invalid("分页参数无效")
			}
			var deptID *int64
			if filteredDept {
				if len(deptValues) != 1 || !regexp.MustCompile(`^\d+$`).MatchString(deptValues[0]) {
					invalid()
				}
				value, _ := strconv.ParseInt(deptValues[0], 10, 64)
				if value < 1 {
					invalid()
				}
				deptID = &value
			}
			filtered := []User{}
			for _, u := range s.Users {
				if !strings.Contains(u.Phone, phone) {
					continue
				}
				if deptID != nil && (u.DeptID == nil || *u.DeptID != *deptID) {
					continue
				}
				if !(strings.Contains(strings.ToLower(u.Username), strings.ToLower(search)) || strings.Contains(strings.ToLower(u.DisplayName), strings.ToLower(search))) {
					continue
				}
				if filteredEnabled && u.Enabled != (enabled[0] == "true") {
					continue
				}
				filtered = append(filtered, u)
			}
			items := []map[string]any{}
			for i := (page - 1) * size; i < len(filtered) && i < page*size; i++ {
				u := filtered[i]
				roles := append([]string{}, u.Roles...)
				sort.Strings(roles)
				items = append(items, map[string]any{"id": u.ID, "username": u.Username, "displayName": u.DisplayName, "email": u.Email, "enabled": u.Enabled, "roles": roles, "createdAt": u.CreatedAt, "phone": u.Phone, "gender": genderOrDefault(u.Gender), "deptId": u.DeptID, "remark": u.Remark, "avatar": u.Avatar})
			}
			return Result{200, map[string]any{"items": items, "total": len(filtered), "page": page, "size": size}}
		}
		if collection == "roles" {
			for i := range s.Roles {
				sort.Strings(s.Roles[i].Permissions)
			}
			return Result{200, s.Roles}
		}
		sortMenus(s.Menus)
		return Result{200, s.Menus}
	}
	if collection == "users" {
		existing := userByID(s, rowID)
		if method == "DELETE" {
			if rowID == uid || (existing != nil && contains(existing.Roles, "admin")) {
				fail(409, "PROTECTED_ADMIN", "不能删除当前账号或超级管理员")
			}
			if existing == nil {
				missing()
			}
			for i, u := range s.Users {
				if u.ID == rowID {
					s.Users = append(s.Users[:i], s.Users[i+1:]...)
					break
				}
			}
			delete(s.Settings, strconv.FormatInt(rowID, 10))
			clearAiUserData(s, rowID)
			audit("users:delete", rowID)
			return Result{204, nil}
		}
		if hasID && existing == nil {
			missing()
		}
		roles := grantRoles(validateUser(b))
		for _, u := range s.Users {
			if u.ID != rowID && u.Username == str(b["username"]) {
				conflict()
			}
		}
		if existing != nil && contains(existing.Roles, "admin") && (!contains(actor.Roles, "admin") || !boolValue(b["enabled"]) || !contains(roles, "admin")) {
			fail(409, "PROTECTED_ADMIN", "不能停用超级管理员或移除其管理员角色")
		}
		if rowID == uid && !boolValue(b["enabled"]) {
			invalid("不能停用当前登录账号")
		}
		newPassword := strings.TrimSpace(str(b["password"])) != ""
		password := ""
		version := int64(1)
		created := timestamp()
		oldUser := User{}
		if existing != nil {
			password = existing.Password
			version = existing.AuthVersion
			created = existing.CreatedAt
			oldUser = *existing
		}
		if existing == nil || newPassword {
			password = passwordHash(b["password"])
		}
		if existing != nil {
			oldRoles := append([]string{}, existing.Roles...)
			newRoles := append([]string{}, roles...)
			sort.Strings(oldRoles)
			sort.Strings(newRoles)
			if newPassword || existing.Enabled != boolValue(b["enabled"]) || strings.Join(oldRoles, ",") != strings.Join(newRoles, ",") {
				version++
			}
		}
		if !hasID {
			rowID = s.Next["users"]
			s.Next["users"]++
		}
		phone, gender, deptID, remark, avatar := pcUserFields(s, b, oldUser)
		value := User{ID: rowID, Username: str(b["username"]), DisplayName: str(b["displayName"]), Email: str(b["email"]), Password: password, Enabled: boolValue(b["enabled"]), AuthVersion: version, Roles: roles, CreatedAt: created, Phone: phone, Gender: gender, DeptID: deptID, Remark: remark, Avatar: avatar}
		if existing != nil {
			*existing = value
			audit("users:update", rowID)
			return Result{204, nil}
		}
		s.Users = append(s.Users, value)
		audit("users:create", rowID)
		return Result{201, map[string]int64{"id": rowID}}
	}
	if collection == "roles" {
		index := -1
		for i, role := range s.Roles {
			if role.ID == rowID {
				index = i
			}
		}
		if hasID && index < 0 {
			missing()
		}
		var existing *Role
		if index >= 0 {
			existing = &s.Roles[index]
		}
		if method == "DELETE" {
			inUse := false
			for _, u := range s.Users {
				inUse = inUse || contains(u.Roles, existing.Code)
			}
			if existing.BuiltIn || inUse {
				fail(409, "ROLE_IN_USE", "内置角色或已分配的角色不能删除")
			}
			s.Roles = append(s.Roles[:index], s.Roles[index+1:]...)
			audit("roles:delete", rowID)
			return Result{204, nil}
		}
		permissions := validateRole(b)
		grantPermissions(permissions)
		if str(b["code"]) == "admin" || (existing != nil && existing.BuiltIn) {
			fail(409, "PROTECTED_ROLE", "内置管理员角色不能修改或重复创建")
		}
		for _, role := range s.Roles {
			if role.ID != rowID && role.Code == str(b["code"]) {
				conflict()
			}
		}
		if !hasID {
			rowID = s.Next["roles"]
			s.Next["roles"]++
		}
		enabled, remark, createdAt, menuIDs := pcRoleFields(s, actor, b, existing)
		value := Role{ID: rowID, Code: str(b["code"]), Name: str(b["name"]), BuiltIn: false, Permissions: unique(permissions), Enabled: enabled, Remark: remark, CreatedAt: createdAt, MenuIds: menuIDs}
		if existing != nil {
			for i := range s.Users {
				for j, code := range s.Users[i].Roles {
					if code == existing.Code {
						s.Users[i].Roles[j] = value.Code
					}
				}
			}
			*existing = value
		} else {
			s.Roles = append(s.Roles, value)
		}
		audit("roles:save", rowID)
		if hasID {
			return Result{204, nil}
		}
		return Result{201, map[string]int64{"id": rowID}}
	}
	index := -1
	for i, m := range s.Menus {
		if m.ID == rowID {
			index = i
		}
	}
	if hasID && index < 0 {
		missing()
	}
	if method == "DELETE" {
		for _, m := range s.Menus {
			if m.ParentID != nil && *m.ParentID == rowID {
				fail(409, "MENU_HAS_CHILDREN", "请先删除子菜单")
			}
		}
		s.Menus = append(s.Menus[:index], s.Menus[index+1:]...)
		audit("menus:delete", rowID)
		return Result{204, nil}
	}
	validateMenu(b)
	var menuPermission *string
	if strings.TrimSpace(str(b["permission"])) != "" {
		value := str(b["permission"])
		menuPermission = &value
		grantPermissions([]string{value})
	}
	for _, m := range s.Menus {
		if m.ID != rowID && m.Path == str(b["path"]) {
			conflict()
		}
	}
	var parent *int64
	if b["parentId"] != nil {
		value := intValue(b["parentId"])
		parent = &value
	}
	ancestor := parent
	seen := map[int64]bool{}
	for ancestor != nil {
		if (hasID && *ancestor == rowID) || seen[*ancestor] {
			invalid("菜单层级不能形成循环")
		}
		seen[*ancestor] = true
		var found *Menu
		for i := range s.Menus {
			if s.Menus[i].ID == *ancestor {
				found = &s.Menus[i]
			}
		}
		if found == nil {
			invalid("父菜单不存在")
		}
		ancestor = found.ParentID
	}
	if !hasID {
		rowID = s.Next["menus"]
		s.Next["menus"]++
	}
	var oldMenu *Menu
	if hasID {
		oldMenu = &s.Menus[index]
	}
	menuType, meta, pageKey := pcMenuFields(s, actor, b, oldMenu)
	value := Menu{ID: rowID, ParentID: parent, Path: str(b["path"]), Title: str(b["title"]), Icon: str(b["icon"]), Permission: menuPermission, SortOrder: intValue(b["sortOrder"]), Visible: boolValue(b["visible"]), PageKey: pageKey, Type: menuType, Meta: meta}
	if hasID {
		s.Menus[index] = value
	} else {
		s.Menus = append(s.Menus, value)
		for i := range s.Roles {
			if s.Roles[i].BuiltIn {
				s.Roles[i].MenuIds = append(s.Roles[i].MenuIds, value.ID)
			}
		}
	}
	audit("menus:save", rowID)
	if hasID {
		return Result{204, nil}
	}
	return Result{201, map[string]int64{"id": rowID}}
}
func sortMenus(menus []Menu) {
	sort.Slice(menus, func(i, j int) bool {
		if menus[i].SortOrder == menus[j].SortOrder {
			return menus[i].ID < menus[j].ID
		}
		return menus[i].SortOrder < menus[j].SortOrder
	})
}
func queryInt(q url.Values, name string, fallback int) (int, error) {
	values, ok := q[name]
	if !ok {
		return fallback, nil
	}
	if len(values) != 1 {
		return 0, errors.New("invalid query")
	}
	return strconv.Atoi(values[0])
}

type Service struct {
	DB        *sql.DB
	Mutex     sync.Mutex
	StaticDir string
}

func (service *Service) transaction(w http.ResponseWriter, r *http.Request, body map[string]any) (result Result) {
	service.Mutex.Lock()
	defer service.Mutex.Unlock()
	var tx *sql.Tx
	defer func() {
		if caught := recover(); caught != nil {
			if tx != nil {
				_ = tx.Rollback()
			}
			if business, ok := caught.(ApiError); ok {
				result = Result{business.Status, map[string]string{"code": business.Code, "message": business.Message}}
			} else {
				fmt.Printf("%s [multiendstack] 错误 · 服务内部异常：%T\n", time.Now().Format("3:04:05 PM"), caught)
				result = Result{500, map[string]string{"code": "INTERNAL", "message": "服务暂时不可用，请稍后重试"}}
			}
		}
	}()
	var err error
	tx, err = service.DB.Begin()
	if err != nil {
		panic(err)
	}
	defer tx.Rollback()
	mustExec(tx, "UPDATE os_security_lock SET id=id WHERE id=1")
	state := loadState(tx)
	before := clone(state)
	var business *ApiError
	func() {
		defer func() {
			if caught := recover(); caught != nil {
				if e, ok := caught.(ApiError); ok {
					business = &e
				} else {
					panic(caught)
				}
			}
		}()
		result = dispatch(state, w, r, body)
	}()
	if business != nil {
		rollback := clone(before)
		rollback.Sessions = state.Sessions
		rollback.Attempts = state.Attempts
		saveState(tx, rollback, before)
		result = Result{business.Status, map[string]string{"code": business.Code, "message": business.Message}}
	} else {
		saveState(tx, state, before)
	}
	if err = tx.Commit(); err != nil {
		panic(err)
	}
	return result
}
func respond(w http.ResponseWriter, r *http.Request, result Result) {
	if stream, ok := result.Value.(sseStream); ok {
		if r.Method == "HEAD" {
			w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
			w.WriteHeader(result.Status)
			return
		}
		stream(w)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(result.Status)
	if result.Value != nil && r.Method != "HEAD" {
		if err := json.NewEncoder(w).Encode(result.Value); err != nil {
			fmt.Printf("%s [multiendstack] 注意 · 响应已中断\n", time.Now().Format("3:04:05 PM"))
		}
	}
}
func (service *Service) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if !strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/api" {
		service.serveStatic(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if (r.Method == "GET" || r.Method == "HEAD") && r.URL.Path == "/api/health" {
		respond(w, r, Result{200, map[string]string{"status": "UP"}})
		return
	}
	body := map[string]any{}
	bytes, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1048576))
	if err != nil {
		respond(w, r, Result{413, map[string]string{"code": "PAYLOAD_TOO_LARGE", "message": "请求内容过大"}})
		return
	}
	if len(bytes) > 0 {
		if json.Unmarshal(bytes, &body) != nil || body == nil {
			respond(w, r, Result{400, map[string]string{"code": "VALIDATION", "message": "请求 JSON 无效"}})
			return
		}
	}
	respond(w, r, service.transaction(w, r, body))
}
func (service *Service) serveStatic(w http.ResponseWriter, r *http.Request) {
	p := r.URL.Path
	if (r.Method != "GET" && r.Method != "HEAD") || strings.ContainsRune(p, 0) || strings.Contains(p, "\\") || contains(strings.Split(p, "/"), "..") || strings.HasPrefix(p, "/api/") || p == "/api" {
		http.NotFound(w, r)
		return
	}
	root, err := filepath.EvalSymlinks(service.StaticDir)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	root, err = filepath.Abs(root)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	candidate := filepath.Join(root, filepath.FromSlash(strings.TrimPrefix(p, "/")))
	info, err := os.Stat(candidate)
	if err != nil || !info.Mode().IsRegular() {
		if filepath.Ext(p) != "" || strings.HasPrefix(p, "/assets/") {
			http.NotFound(w, r)
			return
		}
		candidate = filepath.Join(root, "index.html")
	}
	candidate, err = filepath.EvalSymlinks(candidate)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	relative, err := filepath.Rel(root, candidate)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		http.NotFound(w, r)
		return
	}
	file, err := os.Open(candidate)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err = file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	contentType := mime.TypeByExtension(filepath.Ext(candidate))
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	http.ServeContent(w, r, info.Name(), info.ModTime(), file)
}
func initialize(db *sql.DB) {
	if _, err := db.Exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000;" + store.Schema); err != nil {
		panic(err)
	}
	tx, err := db.Begin()
	if err != nil {
		panic(err)
	}
	defer tx.Rollback()
	mustExec(tx, "INSERT OR IGNORE INTO os_security_lock VALUES (1),(2)")
	mustExec(tx, "UPDATE os_security_lock SET id=id WHERE id=1")
	rows := all(tx, "os_schema_version")
	if len(rows) == 0 {
		mustExec(tx, "INSERT INTO os_schema_version VALUES (1)")
		for _, p := range permissionRows {
			mustExec(tx, "INSERT INTO os_permission VALUES (?,?,?)", p[0], p[1], p[2])
		}
		saveState(tx, seed(), nil)
	} else if v := intValue(rows[0]["version"]); v != 1 && v != 2 {
		panic(errors.New("Unsupported database schema version"))
	}
	if err = tx.Commit(); err != nil {
		panic(err)
	}
	migratePC(db)
	ensureAiTables(db)
}
// Run starts the HTTP listener using process environment configuration.
func Run() {
	_ = cookieName()
	dbFile := os.Getenv("MULTIENDSTACK_DB_URL")
	if dbFile == "" {
		dbFile = os.Getenv("MULTIENDSTACK_DB_FILE")
	}
	if dbFile == "" {
		dbFile = "data/multiendstack-go.sqlite"
	}
	if strings.HasPrefix(dbFile, "sqlite:") {
		dbFile = strings.TrimPrefix(dbFile, "sqlite:")
		dbFile = strings.TrimPrefix(dbFile, "//")
	} else if regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9+.-]*:`).MatchString(dbFile) {
		log.Fatal("Only SQLite URLs are supported; see docs/backend-variants.md")
	}
	if dbFile != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(dbFile), 0700); err != nil {
			log.Fatal(err)
		}
	}
	db, err := sql.Open("sqlite", dbFile)
	if err != nil {
		log.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	defer db.Close()
	initialize(db)
	executable, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	staticDir := os.Getenv("MULTIENDSTACK_STATIC_DIR")
	if staticDir == "" {
		staticDir = filepath.Join(filepath.Dir(executable), "static")
	}
	port := os.Getenv("MULTIENDSTACK_BACKEND_PORT")
	if port == "" {
		port = os.Getenv("SERVER_PORT")
	}
	if port == "" {
		port = "8088"
	}
	host := os.Getenv("MULTIENDSTACK_BIND_ADDRESS")
	if host == "" {
		host = "127.0.0.1"
	}
	server := &http.Server{Addr: net.JoinHostPort(host, port), Handler: &Service{DB: db, StaticDir: staticDir}, ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 200 * time.Second, IdleTimeout: 60 * time.Second}
	display := host
	if display == "0.0.0.0" || display == "::" {
		display = "127.0.0.1"
	}
	fmt.Printf("%s [multiendstack] 服务已就绪 · http://%s:%s/\n", time.Now().Format("3:04:05 PM"), display, port)
	log.Fatal(server.ListenAndServe())
}
