package app

import "os"

func pluginsEnabled() bool  { return os.Getenv("MULTIENDSTACK_FEATURE_PLUGINS") == "true" }
func webhooksEnabled() bool { return os.Getenv("MULTIENDSTACK_FEATURE_WEBHOOKS") == "true" }
func messageChannelEnabled() bool {
	return os.Getenv("MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL") == "true"
}
func ssoEnabled() bool      { return os.Getenv("MULTIENDSTACK_FEATURE_SSO") == "true" }
func copilotEnabled() bool {
	return os.Getenv("MULTIENDSTACK_FEATURE_COPILOT") == "true"
}

func adminPlugins() map[string]any {
	if !pluginsEnabled() {
		return map[string]any{"items": []any{}}
	}
	return map[string]any{
		"items": []map[string]any{
			{"id": "audit-bridge", "name": "审计桥接插件", "enabled": true, "version": "0.1.0"},
			{"id": "menu-sync", "name": "菜单同步插件", "enabled": false, "version": "0.0.9"},
		},
	}
}

func adminWebhooks() map[string]any {
	if !webhooksEnabled() {
		return map[string]any{"items": []any{}}
	}
	return map[string]any{
		"items": []map[string]any{
			{"id": "user-created", "name": "用户创建通知", "enabled": true, "version": "1.0.0"},
			{"id": "audit-export", "name": "审计导出钩子", "enabled": false, "version": "0.2.0"},
		},
	}
}

func adminMessageChannels() map[string]any {
	if !messageChannelEnabled() {
		return map[string]any{"items": []any{}}
	}
	return map[string]any{
		"items": []map[string]any{
			{"id": "in-app", "name": "站内信", "enabled": true, "provider": "internal"},
			{"id": "sms-demo", "name": "短信演示", "enabled": false, "provider": "aliyun-sms"},
			{"id": "wechat-mp", "name": "微信模板消息", "enabled": true, "provider": "wechat"},
		},
	}
}

func ssoProviders() map[string]any {
	if !ssoEnabled() {
		return map[string]any{"items": []any{}}
	}
	return map[string]any{
		"items": []map[string]any{
			{"id": "oidc-demo", "name": "OIDC 演示", "enabled": true},
			{"id": "saml-demo", "name": "SAML 演示", "enabled": false},
		},
	}
}

func copilotChat(s *State, uid int64, body map[string]any) (map[string]any, bool) {
	if !copilotEnabled() {
		return nil, false
	}
	message := str(body["message"])
	if !text(message, 4000, "") {
		invalid()
	}
	view := aiProfilesView(s, uid)
	var active *AiProfileView
	if view.ActiveProfileID != nil {
		for i := range view.Profiles {
			if view.Profiles[i].ID == *view.ActiveProfileID {
				active = &view.Profiles[i]
				break
			}
		}
	}
	prefix := "【演示】"
	if active != nil && active.Enabled {
		prefix = "【" + active.Model + "】"
	}
	snippet := message
	if len([]rune(snippet)) > 500 {
		snippet = string([]rune(snippet)[:500])
	}
	return map[string]any{"reply": prefix + " 已收到：" + snippet, "latencyMs": int64(1)}, true
}

func seedFlagMenu(s *State, path, title, icon, perm string, sortOrder int64, pageKey string) {
	for _, menu := range s.Menus {
		if menu.Path == path {
			return
		}
	}
	id := s.Next["menus"]
	s.Next["menus"] = id + 1
	p := perm
	s.Menus = append(s.Menus, Menu{ID: id, Path: path, Title: title, Icon: icon, Permission: &p, SortOrder: sortOrder, Visible: true, PageKey: pageKey, Type: "page", Meta: map[string]any{}})
	for i := range s.Roles {
		if s.Roles[i].Code == "admin" {
			s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
			break
		}
	}
}

func ensurePluginsSupport(s *State) {
	if !pluginsEnabled() {
		return
	}
	seedFlagMenu(s, "/admin/plugins", "插件管理", "layers", "menus:read", 58, "plugins")
}

func ensureWebhooksSupport(s *State) {
	if !webhooksEnabled() {
		return
	}
	seedFlagMenu(s, "/admin/webhooks", "Webhook", "file", "audit:read", 59, "webhooks")
}

func ensureMessageChannelsSupport(s *State) {
	if !messageChannelEnabled() {
		return
	}
	seedFlagMenu(s, "/admin/message-channels", "消息通道", "layers", "menus:read", 60, "message-channels")
}