// SPDX-License-Identifier: AGPL-3.0-only
package dailyaudit

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDay(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	lines := `{"event":"exec","uid":"1","time":"2026-12-30T16:00:00Z","user":"alice","server_hostname":"test","command":"systemctl restart sample-private"}
{"event":"exec","uid":"1","time":"2026-12-30T16:00:00Z","user":"alice","server_hostname":"test","command":"systemctl restart sample-private"}
{"event":"session.start","time":"2026-12-31T15:59:59Z","user":"alice","server_hostname":"test"}
{"event":"exec","time":"2026-12-31T16:00:00Z","user":"bob","server_hostname":"two","command":"hostname"}
not-json
`
	if e := os.WriteFile(filepath.Join(dir, "2026-12-30.00:00:00.log"), []byte(lines), 0600); e != nil {
		t.Fatal(e)
	}
	r, e := Build(t.Context(), root, "2026-12-31")
	if e != nil || r.Users != 1 || r.Hosts != 1 || r.Risks != 1 || r.Commands != 1 || r.Sessions != 1 || r.Hours[0] != 1 || r.Hours[23] != 1 || r.Skipped != 1 {
		t.Fatal(r, e)
	}
	b, _ := json.Marshal(r)
	if strings.Contains(string(b), "sample-private") {
		t.Fatal("command disclosure")
	}
	b, _ = json.Marshal(r.Counts)
	if strings.Contains(string(b), "alice") || strings.Contains(string(b), "test") {
		t.Fatal("identifier disclosed")
	}
	if _, e := Read(t.Context(), "../etc"); e == nil {
		t.Fatal("invalid date")
	}
}
