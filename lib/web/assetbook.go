// SPDX-License-Identifier: AGPL-3.0-only
package web

import (
	"context"
	"encoding/json"
	"github.com/google/uuid"
	"github.com/gravitational/teleport/api/types"
	tpclient "github.com/gravitational/teleport/lib/client"
	"github.com/gravitational/teleport/lib/reversetunnelclient"
	"github.com/gravitational/teleport/lib/web/assetbook"
	"github.com/gravitational/trace"
	"github.com/julienschmidt/httprouter"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
)

// Single-proxy deployment. Only explicitly designated inventory administrators
// can see historical (including no longer discoverable) inventory and events.
var inventoryMu sync.Mutex

func (h *Handler) assetBook(w http.ResponseWriter, r *http.Request, _ httprouter.Params, s *SessionContext, cluster reversetunnelclient.Cluster) (any, error) {
	w.Header().Set("Cache-Control", "no-store")
	identity, err := s.GetIdentity()
	if err != nil {
		return nil, trace.Wrap(err)
	}
	if cluster.GetName() != h.auth.clusterName {
		return nil, trace.AccessDenied("inventory requires root cluster")
	}
	if !slices.Contains(identity.Groups, "asset-inventory-admin") {
		return nil, trace.AccessDenied("session missing asset-inventory-admin; sign out and sign in again after a role change")
	}
	var c assetbook.Change
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536))
	d.DisallowUnknownFields()
	if d.Decode(&c) != nil {
		return nil, trace.BadParameter("invalid asset request")
	}
	ctx := r.Context()
	client, err := s.GetUserClient(ctx, cluster)
	if err != nil {
		return nil, trace.Wrap(err)
	}
	inventoryMu.Lock()
	defer inventoryMu.Unlock()
	nodes, err := client.GetNodes(ctx, "default")
	if err != nil {
		return nil, trace.Wrap(err)
	}
	dir := os.Getenv("TELEPORT_ASSETBOOK_DIR")
	if !filepath.IsAbs(dir) {
		return nil, trace.BadParameter("asset inventory storage not configured")
	}
	path := filepath.Join(dir, "inventory.json")
	b, err := assetbook.Load(path, cluster.GetName())
	if err != nil {
		return nil, trace.Wrap(err)
	}
	now := time.Now().UTC()
	dirty := false
	for id, a := range b.Assets {
		a.Online = false
		b.Assets[id] = a
	}
	for _, n := range nodes {
		id := n.GetName()
		a := b.Assets[id]
		if now.Sub(a.Seen) > time.Minute || a.Name != n.GetHostname() {
			dirty = true
		}
		a.Name = n.GetHostname()
		a.Labels = n.GetAllLabels()
		a.Online = true
		a.Seen = now
		if a.IP == "" {
			host, _, e := net.SplitHostPort(n.GetAddr())
			if ip := net.ParseIP(host); e == nil && ip != nil && !ip.IsLoopback() && !ip.IsUnspecified() {
				a.IP = host
			}
		}
		b.Assets[id] = a
	}
	if c.Action != "read" && c.Revision != b.Revision {
		return nil, trace.CompareFailed("refresh asset inventory")
	}
	actor := s.GetUser()
	switch c.Action {
	case "read":
	case "pause", "resume", "stop":
		if len(c.IDs) != 1 || h.cfg.HostUUID == "" || c.IDs[0] == h.cfg.HostUUID {
			return nil, trace.AccessDenied("protected or invalid target")
		}
		id := c.IDs[0]
		a, ok := b.Assets[id]
		if !ok || uuid.Validate(id) != nil || a.Name == "ops-teleport" {
			return nil, trace.AccessDenied("protected or unknown target")
		}
		if c.Action == "stop" {
			if !slices.Contains(identity.Groups, "asset-service-operator") || !a.Online || c.Confirm == "" || c.Confirm != a.Name {
				return nil, trace.AccessDenied("operator permission and verified target required")
			}
			if time.Since(a.StopRequested) < time.Minute {
				return nil, trace.BadParameter("stop already requested")
			}
			stopCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
			defer cancel()
			cfg, e := makeTeleportClientConfig(stopCtx, s)
			if e != nil {
				return nil, trace.Wrap(e)
			}
			if e = cfg.ParseProxyHost(h.ProxyHostPort()); e != nil {
				return nil, trace.Wrap(e)
			}
			cfg.SiteName = b.Cluster
			cfg.Host = id
			cfg.HostLogin = "root"
			cfg.ClientAddr = r.RemoteAddr
			cfg.Stdin = strings.NewReader("")
			cfg.Stdout = io.Discard
			cfg.Stderr = io.Discard
			tc, e := tpclient.NewClient(cfg)
			if e != nil {
				return nil, trace.Wrap(e)
			}
			a.StopRequested = now
			b.Assets[id] = a
			b.Record(actor, assetbook.Change{Action: c.Action + "-requested", IDs: c.IDs})
			if err := b.Save(path); err != nil {
				return nil, trace.Wrap(err)
			}
			if assetbook.QueueStop(stopCtx, id, h.cfg.HostUUID, func(ctx context.Context, args []string) error { return tc.SSH(ctx, args) }) != nil {
				b.Record(actor, assetbook.Change{Action: c.Action + "-unconfirmed", IDs: c.IDs})
				if err := b.Save(path); err != nil {
					return nil, trace.Wrap(err)
				}
				return nil, trace.BadParameter("agent state unconfirmed; verify independently before retrying")
			}
			b.Record(actor, assetbook.Change{Action: "stop-queued", IDs: c.IDs})
			dirty = true
			break
		}
		if !a.Online {
			return nil, trace.AccessDenied("node is not currently visible")
		}
		name := "assetbook-" + id
		existing, e := client.GetLock(ctx, name)
		if e != nil && !trace.IsNotFound(e) {
			return nil, trace.Wrap(e)
		}
		const reason = "SSH inventory: paused by administrator"
		if c.Action == "pause" {
			if e == nil {
				return nil, trace.AlreadyExists("already locked")
			}
			lock, e := types.NewLock(name, types.LockSpecV2{Target: types.LockTarget{ServerID: id}, Message: reason})
			if e != nil {
				return nil, trace.Wrap(e)
			}
			err = client.UpsertLock(ctx, lock)
		} else {
			if e != nil || existing.Target().ServerID != id || existing.Message() != reason {
				return nil, trace.AccessDenied("no matching inventory lock")
			}
			err = client.DeleteLock(ctx, name)
		}
		if err != nil {
			return nil, trace.Wrap(err)
		}
		b.Record(actor, assetbook.Change{Action: c.Action, IDs: c.IDs})
		dirty = true
	default:
		if err := b.Apply(actor, c); err != nil {
			return nil, trace.BadParameter("invalid change: check fields, group membership and current revision")
		}
		dirty = true
	}
	if dirty {
		if err := b.Save(path); err != nil {
			return nil, trace.Wrap(err, "inventory write failed; check native lock state before retrying")
		}
	}
	enabled := h.cfg.HostUUID != "" && slices.Contains(identity.Groups, "asset-service-operator")
	return struct {
		assetbook.Book
		ServiceControl bool
	}{b, enabled}, nil
}
