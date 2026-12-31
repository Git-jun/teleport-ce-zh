// SPDX-License-Identifier: AGPL-3.0-only
package dailyaudit

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

var configAccess = regexp.MustCompile(`(?i)/etc/|\.ssh/|\.kube/|\.env|config|\.(conf|ini|yaml|yml|json|toml|pem|key|crt|properties|cnf)|\b(cat|less|more|head|tail|grep|awk|sed|vim?|nano|echo|printf|read|history|ps|base64|openssl|curl|wget|mysql|redis-cli|kubectl|inspect|show)\b|\s-c\s|[=;|\n]`)

const sessionDir = Dir + "/sessions"

type Action struct {
	At                    time.Time
	Category, Risk, Level string
}
type Conclusion struct{ Purpose, Risk, Advice string }
type Review struct {
	SID, User, Host, Login, Status string
	Start, End                     time.Time
	Actions                        []Action
	Hits, High                     int
	AI                             *Conclusion
	Replay                         bool
}
type savedReview struct {
	Digest   string
	Result   *Conclusion
	Attempts int
	Retry    time.Time
}

func classify(cmd string) Action {
	a := Action{Category: "其他程序"}
	for _, r := range rules {
		if r.re.MatchString(cmd) {
			a.Risk = r.name
			a.Level = r.level
			break
		}
	}
	fields := strings.Fields(cmd)
	if len(fields) == 0 {
		return a
	}
	switch filepath.Base(fields[0]) {
	case "hostname", "id", "whoami", "date", "uname", "uptime", "df", "free", "top", "ps", "du", "lsblk":
		a.Category = "系统巡检"
	case "tail", "journalctl", "dmesg":
		a.Category = "日志查询"
	case "cat", "less", "head", "more", "grep", "awk", "find", "ls", "stat":
		a.Category = "文件查询"
	case "vim", "vi", "nano", "sed", "cp", "mv", "tee", "touch":
		a.Category = "文件编辑或复制"
	case "systemctl", "service", "docker", "kubectl", "helm":
		a.Category = "服务或容器管理"
	case "curl", "wget", "scp", "rsync":
		a.Category = "网络或文件传输"
	case "ping", "ip", "ss", "dig":
		a.Category = "网络诊断"
	case "git", "apt", "yum", "dnf", "make":
		a.Category = "软件维护"
	case "mysql", "psql", "redis-cli":
		a.Category = "数据访问"
	case "bash", "sh", "zsh", "python", "python3":
		a.Category = "解释器"
	}
	if configAccess.MatchString(cmd) && strings.Contains(cmd, "/etc/") || strings.Contains(cmd, ".env") || strings.Contains(cmd, ".yaml") || strings.Contains(cmd, ".conf") {
		a.Category = "配置相关操作"
		if a.Risk == "" {
			a.Risk = "敏感配置访问待核"
			a.Level = "review"
		}
	}
	if a.Risk == "" && sensitive.MatchString(cmd) {
		a.Risk = "疑似敏感参数"
		a.Level = "review"
	}
	return a
}

// Only locally assigned vocabulary and counts may cross the model boundary.
func payload(actions []Action) string {
	type step struct {
		Action, Risk string
		Count        int
	}
	var seq []step
	counts := map[string]int{}
	risks := map[string]int{}
	for _, a := range actions {
		counts[a.Category]++
		if a.Risk != "" {
			risks[a.Risk]++
		}
		n := len(seq)
		if n > 0 && seq[n-1].Action == a.Category && seq[n-1].Risk == a.Risk {
			seq[n-1].Count++
		} else {
			seq = append(seq, step{a.Category, a.Risk, 1})
		}
	}
	truncated := len(seq) > 100
	if truncated {
		seq = append(seq[:50], seq[len(seq)-50:]...)
	}
	b, _ := json.Marshal(map[string]any{"动作": seq, "中段省略": truncated, "总计": counts, "风险": risks})
	return string(b)
}
func collect(ctx context.Context, root string, from, to time.Time) ([]*Review, error) {
	m := map[string]*Review{}
	get := func(e event) *Review {
		if !sessionID.MatchString(e.SID) {
			return nil
		}
		s := m[e.SID]
		if s == nil {
			s = &Review{SID: e.SID, Actions: []Action{}}
			m[e.SID] = s
		}
		if e.Event == "session.start" || s.User == "" {
			s.User = e.User
			s.Host = e.Host
			s.Login = e.Login
		}
		return s
	}
	for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
		_, err := scanSessions(ctx, root, d.Format(time.DateOnly), func(e event, cmd, _ string) {
			if s := get(e); s != nil {
				a := classify(cmd)
				a.At = e.Time
				s.Actions = append(s.Actions, a)
				if a.Risk != "" {
					s.Hits++
				}
				if a.Level == "high" {
					s.High++
				}
			}
		}, func(e event) {
			if s := get(e); s != nil {
				if e.Event == "session.start" {
					s.Start = e.Time
				} else {
					s.End = e.Time
				}
			}
		})
		if err != nil {
			return nil, err
		}
	}
	out := []*Review{}
	for _, s := range m {
		sort.SliceStable(s.Actions, func(i, j int) bool { return s.Actions[i].At.Before(s.Actions[j].At) })
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Start.After(out[j].Start) })
	return out, nil
}
func cache(s *Review) (string, savedReview) {
	path := filepath.Join(sessionDir, s.SID+".json")
	var r savedReview
	b, _ := os.ReadFile(path)
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte(payload(s.Actions))))
	if json.Unmarshal(b, &r) != nil || r.Digest != digest {
		r = savedReview{Digest: digest}
	}
	return path, r
}
func SessionView(ctx context.Context, day string) ([]*Review, error) {
	d, err := Parse(day)
	if err != nil || d.After(time.Now()) {
		return nil, errors.New("invalid day")
	}
	rows, err := collect(ctx, Logs, d.AddDate(0, 0, -1), d.AddDate(0, 0, 1))
	if err != nil {
		return nil, err
	}
	out := []*Review{}
	eng, _ := LoadEngine()
	start, _ := os.Stat(sessionDir + "/since")
	for _, s := range rows {
		if s.Start.In(Zone).Format(time.DateOnly) != day && s.End.In(Zone).Format(time.DateOnly) != day {
			continue
		}
		_, r := cache(s)
		s.AI = r.Result
		switch {
		case s.AI != nil:
			s.Status = "AI 已分析"
		case s.End.IsZero():
			s.Status = "未见结束事件"
		case len(s.Actions) == 0 || s.Start.IsZero():
			s.Status = "证据不足"
		case r.Attempts >= 3:
			s.Status = "AI 失败 · 本地规则"
		case !eng.Enabled:
			s.Status = "AI 未启用"
		case start == nil || s.End.Before(start.ModTime()):
			s.Status = "历史 · 本地规则"
		default:
			s.Status = "待分析"
		}
		_, err := os.Stat(filepath.Join(Logs, "records", s.SID+".tar"))
		s.Replay = err == nil
		out = append(out, s)
	}
	return out, nil
}

const instruction = `你是 SSH 审计员。仅依据匿名动作序列和风险标签推测目的、指出需复核的动作与理由，给出核查建议。包含初始化或子进程，未命中不等于安全，不推断成功，不编造命令或身份。不输出代码块，只返回 JSON，三个中文短句字段 Purpose、Risk、Advice。`

func analyzeOne(ctx context.Context, s *Review, chat func(context.Context, string, string) (string, error)) *Conclusion {
	answer, err := chat(ctx, instruction, payload(s.Actions))
	var c Conclusion
	if err != nil || json.Unmarshal([]byte(answer), &c) != nil || c.Purpose == "" || c.Risk == "" || c.Advice == "" || len(answer) > 4000 {
		return nil
	}
	return &c
}
func RunSessions() error {
	if err := os.MkdirAll(sessionDir, 0700); err != nil {
		return err
	}
	marker := sessionDir + "/since"
	f, err := os.OpenFile(marker, os.O_CREATE|os.O_RDONLY, 0600)
	if err != nil {
		return err
	}
	f.Close()
	st, err := os.Stat(marker)
	if err != nil {
		return err
	}
	eng, err := LoadEngine()
	if err != nil || !eng.Enabled {
		return err
	}
	now := time.Now().In(Zone)
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Second)
	defer cancel()
	rows, err := collect(ctx, Logs, now.AddDate(0, 0, -2), now)
	if err != nil {
		return err
	}
	calls := 0
	for i := len(rows) - 1; i >= 0; i-- {
		s := rows[i]
		if s.Start.IsZero() || s.End.Before(st.ModTime()) || now.Sub(s.End) < 30*time.Second || len(s.Actions) == 0 {
			continue
		}
		path, r := cache(s)
		if r.Result != nil || r.Attempts >= 3 || now.Before(r.Retry) {
			continue
		}
		eng, err = LoadEngine()
		if err != nil || !eng.Enabled {
			return err
		}
		r.Result = analyzeOne(ctx, s, eng.Chat)
		r.Attempts++
		r.Retry = now.Add(time.Duration(r.Attempts) * 5 * time.Minute)
		b, _ := json.Marshal(r)
		if err = os.WriteFile(path+".tmp", b, 0600); err != nil {
			return err
		}
		if err = os.Rename(path+".tmp", path); err != nil {
			return err
		}
		calls++
		if calls >= 12 || ctx.Err() != nil {
			break
		}
	}
	return nil
}
