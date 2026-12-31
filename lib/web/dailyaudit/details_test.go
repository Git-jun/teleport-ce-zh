// SPDX-License-Identifier: AGPL-3.0-only
package dailyaudit

import (
	"encoding/json"
	"net/netip"
	"strings"
	"testing"
)

func TestDetailCodes(t *testing.T) {
	e := event{Event: "session.command", Return: json.RawMessage("0"), Exit: json.RawMessage(`"1"`)}
	if detail(e, "/usr/bin/id -u", "").Code != "0" {
		t.Fatal()
	}
	e.Event = "exec"
	if detail(e, "hostname", "").Code != "1" {
		t.Fatal()
	}
	for _, v := range []string{"curl -H 'Authorization: Bearer demo'", "app --password demo", "mysql -pdemo", "export FOO=demo"} {
		if strings.Contains(display(v), "demo") {
			t.Fatal(v)
		}
	}
}
func TestEngine(t *testing.T) {
	old := Engine{Name: "one", Base: "https://example.org/v1", Model: "chat", Key: "example-only"}
	e := old
	e.Key = ""
	if e.Validate(old) != nil || e.Key != old.Key {
		t.Fatal()
	}
	e.Key = ""
	e.Base = "https://example.net/v1"
	if e.Validate(old) == nil {
		t.Fatal("key reuse")
	}
	for _, ip := range []string{"127.0.0.1", "10.0.0.1", "169.254.169.254", "100.100.100.200", "::1", "::ffff:192.168.1.10", "fd00::1"} {
		if public(netip.MustParseAddr(ip)) {
			t.Fatal(ip)
		}
	}
}
