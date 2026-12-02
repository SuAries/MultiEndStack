package app

import (
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

type AiPrompt struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	Content       string `json:"content"`
	VariablesJSON string `json:"variablesJson"`
	UpdatedAt     string `json:"updatedAt"`
}

type AiKnowledge struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	SourceURI string `json:"sourceUri"`
	Note      string `json:"note"`
	UpdatedAt string `json:"updatedAt"`
}

type AiCall struct {
	ID           int64   `json:"id"`
	ProfileID    *int64  `json:"profileId"`
	PromptID     *int64  `json:"promptId"`
	Model        string  `json:"model"`
	Status       string  `json:"status"`
	LatencyMs    int64   `json:"latencyMs"`
	ErrorMessage *string `json:"errorMessage"`
	CreatedAt    string  `json:"createdAt"`
}

type AiTool struct {
	Name            string `json:"name"`
	Description     string `json:"description"`
	ParametersJSON  string `json:"parametersJson"`
}

var aiStudioTools = []AiTool{
	{Name: "list_recent_audit", Description: "查询近期管理审计记录（只读）", ParametersJSON: `{"type":"object","properties":{"limit":{"type":"integer","minimum":1,"maximum":30}},"required":[]}`},
	{Name: "get_dashboard_counts", Description: "读取工作台统计数字（用户/角色/菜单数量）", ParametersJSON: `{"type":"object","properties":{},"required":[]}`},
}

func aiStudioEnabled() bool { return os.Getenv("MULTIENDSTACK_FEATURE_AI_STUDIO") == "true" }

func ensureAiStudioSupport(s *State) {
	if s.AiPrompts == nil {
		s.AiPrompts = map[int64][]AiPrompt{}
	}
	if s.AiKnowledge == nil {
		s.AiKnowledge = map[int64][]AiKnowledge{}
	}
	if s.AiCalls == nil {
		s.AiCalls = map[int64][]AiCall{}
	}
	if s.Next["aiPrompts"] < 1 {
		s.Next["aiPrompts"] = 1
	}
	for _, list := range s.AiPrompts {
		for _, item := range list {
			if item.ID+1 > s.Next["aiPrompts"] {
				s.Next["aiPrompts"] = item.ID + 1
			}
		}
	}
	if s.Next["aiKnowledge"] < 1 {
		s.Next["aiKnowledge"] = 1
	}
	for _, list := range s.AiKnowledge {
		for _, item := range list {
			if item.ID+1 > s.Next["aiKnowledge"] {
				s.Next["aiKnowledge"] = item.ID + 1
			}
		}
	}
	if s.Next["aiCalls"] < 1 {
		s.Next["aiCalls"] = 1
	}
	for _, list := range s.AiCalls {
		for _, item := range list {
			if item.ID+1 > s.Next["aiCalls"] {
				s.Next["aiCalls"] = item.ID + 1
			}
		}
	}
	if !aiStudioEnabled() {
		return
	}
	for _, menu := range s.Menus {
		if menu.Path == "/ai/studio" {
			return
		}
	}
	id := s.Next["menus"]
	s.Next["menus"] = id + 1
	perm := "ai:read"
	s.Menus = append(s.Menus, Menu{ID: id, Path: "/ai/studio", Title: "AI Studio", Icon: "settings", Permission: &perm, SortOrder: 56, Visible: true, PageKey: "ai-studio", Type: "page", Meta: map[string]any{}})
	for i := range s.Roles {
		if s.Roles[i].Code == "admin" {
			s.Roles[i].MenuIds = uniqueInt64(append(s.Roles[i].MenuIds, id))
			break
		}
	}
}

func dispatchAiStudio(s *State, method, p string, b map[string]any, query map[string][]string, uid int64, require func(...string), audit func(string, any)) (*Result, bool) {
	if p == "/api/me/ai-studio/prompts" {
		if method == "GET" {
			require("ai:read")
			items := []AiPrompt{}
			if aiStudioEnabled() {
				items = append(items, s.AiPrompts[uid]...)
			}
			return &Result{200, map[string]any{"items": items}}, true
		}
		if method == "POST" {
			if !aiStudioEnabled() {
				missing()
			}
			require("ai:write")
			if !text(b["name"], 80, "") || !text(b["content"], 4000, "") {
				invalid()
			}
			variablesJSON := str(b["variablesJson"])
			if variablesJSON == "" {
				variablesJSON = "{}"
			}
			created := AiPrompt{ID: s.Next["aiPrompts"], Name: strings.TrimSpace(str(b["name"])), Content: str(b["content"]), VariablesJSON: variablesJSON, UpdatedAt: timestamp()}
			s.Next["aiPrompts"]++
			s.AiPrompts[uid] = append(s.AiPrompts[uid], created)
			audit("ai-studio:prompt:create", created.ID)
			return &Result{201, created}, true
		}
	}
	if match := regexp.MustCompile(`^/api/me/ai-studio/prompts/(\d+)$`).FindStringSubmatch(p); match != nil {
		if !aiStudioEnabled() {
			missing()
		}
		id, _ := strconv.ParseInt(match[1], 10, 64)
		idx := -1
		for i, row := range s.AiPrompts[uid] {
			if row.ID == id {
				idx = i
				break
			}
		}
		if idx < 0 {
			missing()
		}
		if method == "PUT" {
			require("ai:write")
			if !text(b["name"], 80, "") || !text(b["content"], 4000, "") {
				invalid()
			}
			variablesJSON := str(b["variablesJson"])
			if variablesJSON == "" {
				variablesJSON = "{}"
			}
			s.AiPrompts[uid][idx] = AiPrompt{ID: id, Name: strings.TrimSpace(str(b["name"])), Content: str(b["content"]), VariablesJSON: variablesJSON, UpdatedAt: timestamp()}
			audit("ai-studio:prompt:update", id)
			return &Result{200, s.AiPrompts[uid][idx]}, true
		}
		if method == "DELETE" {
			require("ai:write")
			s.AiPrompts[uid] = append(s.AiPrompts[uid][:idx], s.AiPrompts[uid][idx+1:]...)
			audit("ai-studio:prompt:delete", id)
			return &Result{204, nil}, true
		}
	}
	if p == "/api/me/ai-studio/knowledge" {
		if method == "GET" {
			require("ai:read")
			items := []AiKnowledge{}
			if aiStudioEnabled() {
				items = append(items, s.AiKnowledge[uid]...)
			}
			return &Result{200, map[string]any{"items": items}}, true
		}
		if method == "POST" {
			if !aiStudioEnabled() {
				missing()
			}
			require("ai:write")
			if !text(b["name"], 80, "") || !text(b["sourceUri"], 500, "") {
				invalid()
			}
			created := AiKnowledge{ID: s.Next["aiKnowledge"], Name: strings.TrimSpace(str(b["name"])), SourceURI: strings.TrimSpace(str(b["sourceUri"])), Note: optionalText(b, "note", 500, ""), UpdatedAt: timestamp()}
			s.Next["aiKnowledge"]++
			s.AiKnowledge[uid] = append(s.AiKnowledge[uid], created)
			audit("ai-studio:knowledge:create", created.ID)
			return &Result{201, created}, true
		}
	}
	if match := regexp.MustCompile(`^/api/me/ai-studio/knowledge/(\d+)$`).FindStringSubmatch(p); match != nil && method == "DELETE" {
		if !aiStudioEnabled() {
			missing()
		}
		require("ai:write")
		id, _ := strconv.ParseInt(match[1], 10, 64)
		keep := []AiKnowledge{}
		found := false
		for _, row := range s.AiKnowledge[uid] {
			if row.ID == id {
				found = true
				continue
			}
			keep = append(keep, row)
		}
		if !found {
			missing()
		}
		s.AiKnowledge[uid] = keep
		audit("ai-studio:knowledge:delete", id)
		return &Result{204, nil}, true
	}
	if p == "/api/me/ai-studio/calls" {
		page := int64(1)
		size := int64(20)
		if v := query["page"]; len(v) > 0 {
			page, _ = strconv.ParseInt(v[0], 10, 64)
		}
		if v := query["size"]; len(v) > 0 {
			size, _ = strconv.ParseInt(v[0], 10, 64)
		}
		if page < 1 {
			page = 1
		}
		if size < 1 {
			size = 20
		}
		if size > 100 {
			size = 100
		}
		if method == "GET" {
			require("ai:read")
			if !aiStudioEnabled() {
				return &Result{200, map[string]any{"items": []AiCall{}, "total": 0, "page": page, "size": size}}, true
			}
			items := append([]AiCall(nil), s.AiCalls[uid]...)
			sort.Slice(items, func(i, j int) bool { return items[i].ID > items[j].ID })
			total := int64(len(items))
			start := (page - 1) * size
			if start > total {
				start = total
			}
			end := start + size
			if end > total {
				end = total
			}
			return &Result{200, map[string]any{"items": items[start:end], "total": total, "page": page, "size": size}}, true
		}
		if method == "POST" {
			if !aiStudioEnabled() {
				missing()
			}
			require("ai:write")
			if !text(b["model"], 120, "") || !text(b["status"], 40, "") {
				invalid()
			}
			latency, ok := b["latencyMs"].(float64)
			if !ok || latency < 0 {
				invalid()
			}
			var profileID, promptID *int64
			if b["profileId"] != nil {
				if integer(b["profileId"]) {
					v := int64(b["profileId"].(float64))
					if aiProfileByID(s, uid, v) == nil {
						missing()
					}
					profileID = &v
				} else {
					invalid()
				}
			}
			if b["promptId"] != nil {
				if integer(b["promptId"]) {
					v := int64(b["promptId"].(float64))
					found := false
					for _, row := range s.AiPrompts[uid] {
						if row.ID == v {
							found = true
							break
						}
					}
					if !found {
						missing()
					}
					promptID = &v
				} else {
					invalid()
				}
			}
			var errMsg *string
			if raw := optionalText(b, "errorMessage", 500, ""); raw != "" {
				errMsg = &raw
			}
			created := AiCall{ID: s.Next["aiCalls"], ProfileID: profileID, PromptID: promptID, Model: strings.TrimSpace(str(b["model"])), Status: strings.TrimSpace(str(b["status"])), LatencyMs: int64(latency), ErrorMessage: errMsg, CreatedAt: timestamp()}
			s.Next["aiCalls"]++
			s.AiCalls[uid] = append(s.AiCalls[uid], created)
			audit("ai-studio:call:create", created.ID)
			return &Result{201, created}, true
		}
	}
	if method == "GET" && p == "/api/me/ai-studio/tools" {
		require("ai:read")
		items := []AiTool{}
		if aiStudioEnabled() {
			items = aiStudioTools
		}
		return &Result{200, map[string]any{"items": items}}, true
	}
	return nil, false
}