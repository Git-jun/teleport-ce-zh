// SPDX-License-Identifier: AGPL-3.0-only
package assetbook

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"time"
)

// Recovery is a separate, administrator-provisioned service on a protected
// Unix socket. It owns the UUID allowlist and independently verified channel.
// No shell, host address, credential or command can be passed by the browser.
type Request struct{ Cluster, Actor, Action, ID string }
type Reply struct {
	ID, State   string
	Recoverable bool
}

func Recovery(ctx context.Context, socket string, r Request) error {
	if r.ID == "" || r.Actor == "" || r.Cluster == "" || (r.Action != "start" && r.Action != "stop" && r.Action != "check") {
		return Invalid
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	conn, e := (&net.Dialer{}).DialContext(ctx, "unix", socket)
	if e != nil {
		return e
	}
	defer conn.Close()
	deadline, _ := ctx.Deadline()
	if e = conn.SetDeadline(deadline); e != nil {
		return e
	}
	if e = json.NewEncoder(conn).Encode(r); e != nil {
		return e
	}
	var reply Reply
	if e = json.NewDecoder(io.LimitReader(conn, 4096)).Decode(&reply); e != nil {
		return e
	}
	if !reply.Recoverable || reply.ID != r.ID || r.Action == "stop" && reply.State != "inactive" || r.Action == "start" && reply.State != "active" {
		return Invalid
	}
	return nil
}
