// SPDX-License-Identifier: AGPL-3.0-only
package assetbook

import (
	"os"
	"path/filepath"
	"testing"
)

func TestInventory(t *testing.T) {
	p := filepath.Join(t.TempDir(), "book")
	b, e := Load(p, "A")
	if e != nil {
		t.Fatal(e)
	}
	b.Assets["a"] = Asset{Name: "a"}
	b.Assets["b"] = Asset{Name: "b"}
	ids := []string{"a", "b"}
	alias := "测试机"
	note := "批量"
	ip := "not-an-ip"
	apply := func(c Change, want bool) {
		t.Helper()
		c.Revision = b.Revision
		rev := b.Revision
		if e := b.Apply("admin", c); (e == nil) != want || !want && rev != b.Revision {
			t.Fatalf("%+v: %v", c, e)
		}
	}
	for _, g := range []string{"ops", "ops/web"} {
		apply(Change{Action: "add", Value: g}, true)
	}
	for _, g := range []string{"ops", "ops/../x", "a/b", "/x", "ops/"} {
		apply(Change{Action: "add", Value: g}, false)
	}
	apply(Change{Action: "move", IDs: ids, Group: "ops/web"}, true)
	apply(Change{Action: "remove", Group: "ops/web"}, false)
	apply(Change{Action: "remove", Group: "ops"}, false)
	apply(Change{Action: "rename", Group: "ops", Value: "ops/web/sub"}, false)
	apply(Change{Action: "rename", Group: "ops", Value: "运维"}, true)
	apply(Change{Action: "edit", IDs: ids, Alias: &alias}, false)
	apply(Change{Action: "edit", IDs: ids[:1], IP: &ip}, false)
	apply(Change{Action: "edit", IDs: ids[:1], Alias: &alias}, true)
	apply(Change{Action: "edit", IDs: ids, Note: &note}, true)
	apply(Change{Action: "move", IDs: []string{"a", "unknown"}}, false)
	if b.Apply("x", Change{Action: "add", Value: "bad"}) == nil {
		t.Fatal("stale accepted")
	}
	if e = b.Save(p); e != nil {
		t.Fatal(e)
	}
	st, _ := os.Stat(p)
	if st.Mode().Perm() != 0600 {
		t.Fatal(st.Mode())
	}
	if _, e = Load(p, "B"); e == nil {
		t.Fatal("cross cluster")
	}
	b, e = Load(p, "A")
	if e != nil || b.Assets["a"].Alias != alias || b.Assets["a"].Group != "运维/web" || b.Assets["b"].Note != note || len(b.History) != 6 {
		t.Fatal(b, e)
	}
	apply(Change{Action: "move", IDs: ids}, true)
	apply(Change{Action: "remove", Group: "运维/web"}, true)
}
