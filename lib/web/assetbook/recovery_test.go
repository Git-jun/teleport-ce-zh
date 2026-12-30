// SPDX-License-Identifier: AGPL-3.0-only
package assetbook

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestQueueStop(t *testing.T) {
	const self = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
	const id = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
	calls := 0
	failed := errors.New("disconnected")
	run := func(ctx context.Context, args []string) error {
		calls++
		if len(args) != 1 || !strings.Contains(args[0], "/var/lib/teleport/host_uuid") || !strings.Contains(args[0], id) || !strings.HasSuffix(args[0], "disable --now teleport.service") {
			t.Fatal(args)
		}
		return failed
	}
	for _, bad := range []string{"", self, id + ";exit", id + "\n", "test"} {
		if QueueStop(t.Context(), bad, self, run) != Invalid {
			t.Fatal(bad)
		}
	}
	if QueueStop(t.Context(), id, "", run) != Invalid || calls != 0 {
		t.Fatal("unsafe dispatch")
	}
	if QueueStop(t.Context(), id, self, run) != failed || calls != 1 {
		t.Fatal("lost failure or retried")
	}
}
func TestAtomicBatch(t *testing.T) {
	b := Book{Assets: map[string]Asset{"1": {Name: "one"}, "2": {Name: "two"}}, Groups: []string{"ops"}}
	c := Change{Action: "batch", Rows: []Patch{{ID: "1", Alias: "一", Group: "ops"}, {ID: "2", IP: "bad"}}}
	if b.Apply("operator", c) == nil || b.Assets["1"].Alias != "" {
		t.Fatal("partial write")
	}
	c.Rows[1].IP = "192.0.2.2"
	if b.Apply("operator", c) != nil || b.Assets["2"].IP != "192.0.2.2" || b.Assets["1"].Alias != "一" || len(b.History[0].IDs) != 2 {
		t.Fatal("batch failed")
	}
	c.Revision = b.Revision
	c.Rows[1].ID = "1"
	if b.Apply("operator", c) == nil {
		t.Fatal("duplicate accepted")
	}
}
