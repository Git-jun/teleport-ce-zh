package dailyaudit

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSessionPrivacy(t *testing.T) {
	root := t.TempDir()
	id := "00000000-0000-0000-0000-000000000001"
	dir := filepath.Join(root, id)
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	var lines []string
	for i, kind := range []string{"session.start", "session.command", "session.command", "session.end"} {
		cmd := []string{"", "cat /etc/PRIVATE_MARK.conf", "rm -rf PRIVATE_MARK", ""}[i]
		lines = append(lines, `{"time":"2026-12-31T15:59:59Z","event":"`+kind+`","sid":"`+id+`","user":"PRIVATE_MARK","server_hostname":"PRIVATE_MARK","command":"`+cmd+`","output":"PRIVATE_MARK"}`)
	}
	if err := os.WriteFile(filepath.Join(dir, "2026-12-31.00:00:00.log"), []byte(strings.Join(lines, "\n")), 0600); err != nil {
		t.Fatal(err)
	}
	d, _ := Parse("2026-12-31")
	rows, err := collect(context.Background(), root, d, d)
	if err != nil || len(rows) != 1 || rows[0].High != 1 || len(rows[0].Actions) != 2 || rows[0].End.IsZero() {
		t.Fatal(err)
	}
	s := rows[0]
	s.Actions = append(s.Actions, classify("echo PRIVATE_MARK"), classify("mysql --password PRIVATE_MARK"), classify("PRIVATE_MARK"))
	c := analyzeOne(context.Background(), s, func(_ context.Context, sys, input string) (string, error) {
		for _, v := range []string{"PRIVATE_MARK", id, "/etc/", "rm -rf", "2026-12-31"} {
			if strings.Contains(input+sys, v) {
				t.Fatal("unsafe payload")
			}
		}
		if !strings.Contains(input, "磁盘或文件破坏") {
			t.Fatal()
		}
		return `{"Purpose":"测试","Risk":"核查","Advice":"回放"}`, nil
	})
	if c == nil || strings.Contains(display("cat /etc/PRIVATE_MARK.conf"), "PRIVATE_MARK") {
		t.Fatal()
	}
	_ = time.Second
}
