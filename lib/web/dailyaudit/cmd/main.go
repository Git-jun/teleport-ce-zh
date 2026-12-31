// SPDX-License-Identifier: AGPL-3.0-only
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/gravitational/teleport/lib/web/dailyaudit"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func analyze(ctx context.Context, c dailyaudit.Counts) (string, error) {
	endpoint := os.Getenv("AUDIT_AI_URL")
	model := os.Getenv("AUDIT_AI_MODEL")
	key := os.Getenv("AUDIT_AI_KEY")
	u, e := url.Parse(endpoint)
	if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || model == "" {
		return "", errors.New("invalid configuration")
	}
	stats, _ := json.Marshal(c)
	body, _ := json.Marshal(map[string]any{"model": model, "messages": []map[string]string{{"role": "system", "content": "你是运维审计员。根据脱敏统计用中文写不超过250字的风险概览和人工核查建议。Sessions是会话开始数，Commands是可识别命令事件数，Risks是规则命中数，Hours是北京时间分时事件数。不得推断未记录操作、攻击成功或绝对安全。不给可执行命令。"}, {"role": "user", "content": string(stats)}}})
	req, e := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(body))
	if e != nil {
		return "", e
	}
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	client := http.Client{Timeout: 45 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, e := client.Do(req)
	if e != nil {
		return "", e
	}
	defer resp.Body.Close()
	var out struct {
		Choices []struct{ Message struct{ Content string } }
	}
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&out) != nil || len(out.Choices) == 0 {
		return "", errors.New("model failed")
	}
	text := strings.TrimSpace(out.Choices[0].Message.Content)
	if text == "" || len(text) > 10000 {
		return "", errors.New("invalid response")
	}
	return text, nil
}
func main() {
	if len(os.Args) == 2 && os.Args[1] == "sessions" {
		if dailyaudit.RunSessions() != nil {
			fmt.Fprintln(os.Stderr, "session audit processing failed")
			os.Exit(1)
		}
		return
	}
	if e := generate(); e != nil {
		fmt.Fprintln(os.Stderr, "daily audit failed:", e)
		os.Exit(1)
	}
}
func generate() error {
	now := time.Now().In(dailyaudit.Zone)
	day := now.AddDate(0, 0, -1).Format(time.DateOnly)
	if len(os.Args) > 1 {
		day = os.Args[1]
	}
	if day >= now.Format(time.DateOnly) {
		return errors.New("closed dates only")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	r, e := dailyaudit.Build(ctx, dailyaudit.Logs, day)
	if e != nil {
		return e
	}
	r.Archived = true
	r.AI = "disabled"
	engine, configErr := dailyaudit.LoadEngine()
	if configErr != nil {
		r.AI = "failed"
	} else if engine.Version > 0 {
		if engine.Enabled {
			r.AI = "failed"
			if r.Files > 0 && r.Skipped == 0 {
				stats, _ := json.Marshal(r.Counts)
				if text, err := engine.Chat(ctx, "用中文基于匿名 SSH 统计给出不超过250字的审计结论和复核建议。命令事件不等于输入行，规则命中不等于成功，缺少事件不代表安全。禁止提供可执行命令。", string(stats)); err == nil {
					r.Summary = text
					r.AI = "ok"
				}
			}
		}
	} else if os.Getenv("AUDIT_AI_ENABLED") == "true" {
		r.AI = "failed"
		if r.Files > 0 && r.Skipped == 0 {
			if text, err := analyze(ctx, r.Counts); err == nil {
				r.Summary = text
				r.AI = "ok"
			}
		}
	}
	f, e := os.CreateTemp(dailyaudit.Dir, ".daily-")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	if e = json.NewEncoder(f).Encode(r); e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e != nil {
		return e
	}
	if ce != nil {
		return ce
	}
	fmt.Println(day, "report", r.AI, "files", r.Files, "skipped", r.Skipped)
	return os.Rename(f.Name(), filepath.Join(dailyaudit.Dir, day+".json"))
}
