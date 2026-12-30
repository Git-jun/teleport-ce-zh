// SPDX-License-Identifier: AGPL-3.0-only
package assetbook

import (
	"context"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"testing"
)

func TestRecovery(t *testing.T) {
	dir, e := os.MkdirTemp("/tmp", "tp-recovery-")
	if e != nil {
		t.Fatal(e)
	}
	defer os.Remove(dir)
	path := filepath.Join(dir, "s")
	ctx := context.Background()
	r := Request{"root", "operator", "stop", "one"}
	if Recovery(ctx, path, r) == nil {
		t.Fatal("unbound")
	}
	l, e := net.Listen("unix", path)
	if e != nil {
		t.Fatal(e)
	}
	defer l.Close()
	for _, v := range []struct {
		reply Reply
		pass  bool
	}{{Reply{"one", "inactive", true}, true}, {Reply{"other", "inactive", true}, false}, {Reply{"one", "active", true}, false}, {Reply{"one", "inactive", false}, false}} {
		go func() {
			c, err := l.Accept()
			if err != nil {
				return
			}
			defer c.Close()
			var got Request
			if json.NewDecoder(c).Decode(&got) == nil && got == r {
				json.NewEncoder(c).Encode(v.reply)
			}
		}()
		if (Recovery(ctx, path, r) == nil) != v.pass {
			t.Fatal(v)
		}
	}
}
