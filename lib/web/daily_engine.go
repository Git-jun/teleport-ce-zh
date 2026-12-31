// SPDX-License-Identifier: AGPL-3.0-only
package web

import (
	"context"
	"encoding/json"
	"github.com/gravitational/teleport/lib/reversetunnelclient"
	"github.com/gravitational/teleport/lib/web/dailyaudit"
	"github.com/gravitational/trace"
	"github.com/julienschmidt/httprouter"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"
)

var engineMu sync.Mutex
var engineLast time.Time

func (h *Handler) dailyEngine(w http.ResponseWriter, r *http.Request, _ httprouter.Params, s *SessionContext, cluster reversetunnelclient.Cluster) (any, error) {
	w.Header().Set("Cache-Control", "no-store")
	c, err := s.GetUserAccessChecker()
	if err != nil || cluster.GetName() != h.auth.clusterName || !c.HasRole("auditor") || !c.HasRole("editor") {
		return nil, trace.AccessDenied("需要 auditor 与 editor 角色")
	}
	var req struct {
		Action string
		Config dailyaudit.Engine
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	dec.DisallowUnknownFields()
	if dec.Decode(&req) != nil {
		return nil, trace.BadParameter("请求格式错误")
	}
	engineMu.Lock()
	defer engineMu.Unlock()
	old, err := dailyaudit.LoadEngine()
	if err != nil {
		return nil, trace.BadParameter("配置读取失败")
	}
	view := func(e dailyaudit.Engine) any {
		return map[string]any{"Name": e.Name, "Base": e.Base, "Model": e.Model, "Enabled": e.Enabled, "Version": e.Version, "HasKey": e.Key != ""}
	}
	if req.Action == "read" {
		return view(old), nil
	}
	e := req.Config
	if e.Version != old.Version {
		return nil, trace.CompareFailed("配置已变化，请关闭后重新打开")
	}
	if err = e.Validate(old); err != nil {
		return nil, trace.BadParameter("%s", err.Error())
	}
	switch req.Action {
	case "save":
		e.Version++
		if e.Save() != nil {
			return nil, trace.BadParameter("保存失败，请检查配置目录权限")
		}
		slog.Info("daily audit engine saved", "actor", s.GetUser(), "enabled", e.Enabled, "revision", e.Version)
		return view(e), nil
	case "test":
		start := time.Now()
		if time.Since(engineLast) < 3*time.Second {
			return nil, trace.LimitExceeded("请稍后重试")
		}
		engineLast = start
		engineMu.Unlock()
		defer engineMu.Lock()
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		reply, err := e.Chat(ctx, "只返回数字 2，不添加标点。", "1+1 等于几？")
		slog.Info("daily audit engine test", "actor", s.GetUser(), "connected", err == nil)
		if err != nil {
			return nil, trace.BadParameter("%s", err.Error())
		}
		if strings.TrimSpace(reply) != "2" {
			return nil, trace.BadParameter("接口已响应，但未返回预期数字 2")
		}
		return map[string]any{"Reply": "2", "Elapsed": time.Since(start).Milliseconds(), "Model": e.Model, "Endpoint": e.Base + "/chat/completions"}, nil
	}
	return nil, trace.BadParameter("未知操作")
}
