// SPDX-License-Identifier: AGPL-3.0-only
package web

import (
	"context"
	"github.com/gravitational/teleport/api/types"
	"github.com/gravitational/teleport/lib/events"
	"github.com/gravitational/teleport/lib/reversetunnelclient"
	"github.com/gravitational/teleport/lib/web/dailyaudit"
	"github.com/gravitational/trace"
	"github.com/julienschmidt/httprouter"
	"net/http"
	"time"
)

var dailySlots = make(chan struct{}, 2)

func (h *Handler) dailyAudit(w http.ResponseWriter, r *http.Request, _ httprouter.Params, s *SessionContext, cluster reversetunnelclient.Cluster) (any, error) {
	w.Header().Set("Cache-Control", "no-store")
	if cluster.GetName() != h.auth.clusterName {
		return nil, trace.AccessDenied("root cluster only")
	}
	checker, e := s.GetUserAccessChecker()
	if e != nil || !checker.HasRole("auditor") {
		return nil, trace.AccessDenied("auditor role required")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	cl, e := s.GetUserClient(ctx, cluster)
	if e != nil {
		return nil, trace.Wrap(e)
	}
	now := time.Now().UTC()
	_, _, e = cl.SearchEvents(ctx, events.SearchEventsRequest{From: now.Add(-time.Minute), To: now, Limit: 1, Order: types.EventOrderDescending})
	if e != nil {
		return nil, trace.Wrap(e)
	}
	select {
	case dailySlots <- struct{}{}:
		defer func() { <-dailySlots }()
	default:
		return nil, trace.LimitExceeded("retry later")
	}
	if r.URL.Query().Get("view") == "sessions" {
		result, err := dailyaudit.SessionView(ctx, r.URL.Query().Get("day"))
		if err != nil {
			return nil, trace.BadParameter("session report unavailable")
		}
		return result, nil
	}
	if r.URL.Query().Get("view") == "commands" {
		items, err := dailyaudit.Details(ctx, r.URL.Query())
		if err != nil {
			return nil, trace.BadParameter("command details unavailable")
		}
		return items, nil
	}
	report, e := dailyaudit.Read(ctx, r.URL.Query().Get("day"))
	if e != nil {
		return nil, trace.BadParameter("daily audit unavailable")
	}
	return report, nil
}
