package app

import (
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func expectApiError(t *testing.T, status int, callback func()) {
	t.Helper()
	defer func() {
		caught := recover()
		business, ok := caught.(ApiError)
		if !ok || business.Status != status {
			t.Fatalf("expected API status %d, got %v", status, caught)
		}
	}()
	callback()
}
func TestPasswordBoundsAndVerification(t *testing.T) {
	expectApiError(t, 400, func() { passwordHash("short") })
	expectApiError(t, 400, func() { passwordHash(strings.Repeat("中", 25)) })
	encoded := passwordHash("Valid-password-2026!")
	if !matches("Valid-password-2026!", encoded) || matches("Different-password-2026!", encoded) || matches("anything", "malformed") {
		t.Fatal("password verification failed")
	}
}
func TestActorReloadAndMenuValidation(t *testing.T) {
	state := &State{Users: []User{{ID: 1, Username: "reader", Enabled: true, Roles: []string{"reader"}}}, Roles: []Role{{Code: "reader", Permissions: []string{"users:read"}}}}
	if len(actorFor(state, 1).Permissions) != 1 {
		t.Fatal("missing permission")
	}
	state.Roles[0].Permissions = []string{}
	if len(actorFor(state, 1).Permissions) != 0 {
		t.Fatal("stale permission")
	}
	state.Users[0].Enabled = false
	if actorFor(state, 1) != nil {
		t.Fatal("disabled actor authenticated")
	}
	expectApiError(t, 400, func() {
		validateMenu(map[string]any{"path": "/api/secret", "title": "Secret", "icon": "file", "sortOrder": float64(10), "visible": true, "pageKey": "generic"})
	})
}
func TestPCMigrateIsIdempotent(t *testing.T) {
	t.Setenv("MULTIENDSTACK_ADMIN_PASSWORD", "Test-only-password-2026!")
	t.Setenv("MULTIENDSTACK_ADMIN_USERNAME", "admin")
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	defer db.Close()
	initialize(db)
	initialize(db)
	version := int64(0)
	if err = db.QueryRow("SELECT version FROM os_schema_version").Scan(&version); err != nil || version != 2 {
		t.Fatalf("expected schema version 2, got %d err=%v", version, err)
	}
}

func TestNativeSessionRotationCSRFAndLogout(t *testing.T) {
	t.Setenv("MULTIENDSTACK_ADMIN_PASSWORD", "Test-only-password-2026!")
	t.Setenv("MULTIENDSTACK_ADMIN_USERNAME", "admin")
	t.Setenv("MULTIENDSTACK_COOKIE_SECURE", "false")
	t.Setenv("MULTIENDSTACK_COOKIE_NAME", "native_test_session")
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	defer db.Close()
	initialize(db)
	service := &Service{DB: db}
	request := func(method, path, body, cookie, csrf string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if cookie != "" {
			req.Header.Set("Cookie", cookie)
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-TOKEN", csrf)
		}
		response := httptest.NewRecorder()
		service.ServeHTTP(response, req)
		return response
	}
	preflight := request("GET", "/api/auth/csrf", "", "", "")
	var token map[string]string
	if err = json.Unmarshal(preflight.Body.Bytes(), &token); err != nil {
		t.Fatal(err)
	}
	anonymous := preflight.Result().Cookies()[0]
	if anonymous.Name != "native_test_session" {
		t.Fatal("custom cookie name was ignored")
	}
	if !anonymous.HttpOnly {
		t.Fatal("session cookie must be HttpOnly")
	}
	login := request("POST", "/api/auth/login", `{"username":"admin","password":"Test-only-password-2026!"}`, anonymous.Name+"="+anonymous.Value, token["token"])
	if login.Code != 200 {
		t.Fatal(login.Body.String())
	}
	authenticated := login.Result().Cookies()[0]
	if authenticated.Value == anonymous.Value {
		t.Fatal("session did not rotate")
	}
	cookie := authenticated.Name + "=" + authenticated.Value
	if request("POST", "/api/auth/logout", "", cookie, token["token"]).Code != 403 {
		t.Fatal("old csrf remained valid")
	}
	refreshed := request("GET", "/api/auth/csrf", "", cookie, "")
	if err = json.Unmarshal(refreshed.Body.Bytes(), &token); err != nil {
		t.Fatal(err)
	}
	if request("POST", "/api/auth/logout", "", cookie, token["token"]).Code != 204 {
		t.Fatal("logout failed")
	}
	if request("GET", "/api/auth/me", "", cookie, "").Code != 401 {
		t.Fatal("logout session remained authenticated")
	}
}
