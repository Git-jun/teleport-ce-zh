// SPDX-License-Identifier: AGPL-3.0-only
package dailyaudit

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

var Zone = time.FixedZone("CST", 8*3600)

const Dir = "/var/lib/teleport-daily"
const Logs = "/var/lib/teleport/log"

type Pair struct {
	User, Host, ID, Login, Last string
	Sessions, Commands, Risks   int
}
type Hit struct{ At, User, Host, Login, Category, Level, Session, Exit string }
type Counts struct {
	Users, Hosts, Sessions, Commands, Risks, High, Missing int
	Hours                                                  [24]int
	Categories                                             map[string]int
}
type Report struct {
	Counts
	Day, Generated, AI, Summary string
	Pairs                       []Pair
	Hits                        []Hit
	Files, Skipped              int
	Archived                    bool
}
type event struct {
	Event, User, Login, Command, Proto string
	Time                               time.Time
	Host                               string          `json:"server_hostname"`
	ID                                 string          `json:"server_id"`
	UID                                string          `json:"uid"`
	SID                                string          `json:"sid"`
	Return                             json.RawMessage `json:"return_code"`
	Exit                               json.RawMessage `json:"exitCode"`
	Path                               string          `json:"path"`
	Argv                               []string        `json:"argv"`
}

var rules = []struct {
	name, level string
	re          *regexp.Regexp
}{
	{"磁盘或文件破坏", "high", regexp.MustCompile(`(?i)\b(mkfs(\.\w+)?|wipefs|shred|blkdiscard)\b|\brm\s+(-\S*[rR]|--recursive)|\bdd\s+.*of=/dev/`)},
	{"远程脚本执行", "high", regexp.MustCompile(`(?i)\b(curl|wget)\b.*\|\s*(sudo\s+)?(ba|z|k)?sh\b`)},
	{"权限与账号变更", "review", regexp.MustCompile(`(?i)\b(chmod|chown|usermod|useradd|userdel|passwd|visudo|setcap)\b|authorized_keys|/etc/sudoers`)},
	{"停服或重启", "review", regexp.MustCompile(`(?i)\b(shutdown|reboot|poweroff|killall|pkill)\b|\b(systemctl|service|docker)\b.*\b(stop|disable|restart|kill)\b`)},
	{"网络策略变更", "review", regexp.MustCompile(`(?i)\b(iptables|nft|ufw|firewall-cmd)\b.*(-[AFDI]|flush|delete|disable|add|remove)`)},
	{"数据删除", "high", regexp.MustCompile(`(?i)\b(drop (database|table)|truncate table|flushall|flushdb)\b`)},
}

func Parse(day string) (time.Time, error) { return time.ParseInLocation(time.DateOnly, day, Zone) }
func Build(ctx context.Context, root, day string) (Report, error) {
	return scanDay(ctx, root, day, nil)
}
func scanDay(ctx context.Context, root, day string, visit func(event, string, string)) (Report, error) {
	return scanSessions(ctx, root, day, visit, nil)
}
func scanSessions(ctx context.Context, root, day string, visit func(event, string, string), lifecycle func(event)) (Report, error) {
	start, err := Parse(day)
	r := Report{Day: day, Generated: time.Now().UTC().Format(time.RFC3339), AI: "live", Pairs: []Pair{}, Hits: []Hit{}}
	if err != nil {
		return r, err
	}
	end := start.Add(24 * time.Hour)
	r.Categories = map[string]int{}
	users, hosts, seen := map[string]bool{}, map[string]bool{}, map[string]bool{}
	pairs := map[[3]string]*Pair{}
	for i := -1; i <= 2; i++ {
		stamp := start.UTC().AddDate(0, 0, i).Format(time.DateOnly)
		paths, err := filepath.Glob(filepath.Join(root, "????????-????-????-????-????????????", stamp+".00:00:00.log"))
		if err != nil {
			return r, err
		}
		for _, path := range paths {
			if i == 0 || i == 1 {
				r.Files++
			}
			f, err := os.Open(path)
			if err != nil {
				return r, err
			}
			s := bufio.NewScanner(f)
			s.Buffer(make([]byte, 65536), 8<<20)
			for s.Scan() {
				if ctx.Err() != nil {
					f.Close()
					return r, ctx.Err()
				}
				var e event
				if json.Unmarshal(s.Bytes(), &e) != nil || e.Time.IsZero() {
					r.Skipped++
					continue
				}
				if e.Time.Before(start) || !e.Time.Before(end) || e.Proto != "" && e.Proto != "ssh" {
					continue
				}
				if e.Event != "exec" && e.Event != "session.start" && e.Event != "session.command" && e.Event != "session.end" {
					continue
				}
				if e.Event == "session.end" {
					if lifecycle != nil {
						lifecycle(e)
					}
					continue
				}
				if e.ID == "" && e.Host == "" {
					r.Skipped++
					continue
				}
				if e.UID != "" {
					if seen[e.UID] {
						continue
					}
					seen[e.UID] = true
				}
				if e.Host == "" {
					e.Host = e.ID
				}
				if e.ID == "" {
					e.ID = e.Host
				}
				if e.User != "" {
					users[e.User] = true
				} else {
					e.User = "—"
				}
				hosts[e.ID] = true
				key := [3]string{e.User, e.ID, e.Login}
				p := pairs[key]
				if p == nil {
					p = &Pair{User: e.User, Host: e.Host, ID: e.ID, Login: e.Login}
					pairs[key] = p
				}
				at := e.Time.In(Zone).Format("15:04:05")
				if at > p.Last {
					p.Last = at
				}
				r.Hours[e.Time.In(Zone).Hour()]++
				if e.Event == "session.start" {
					if lifecycle != nil {
						lifecycle(e)
					}
					p.Sessions++
					r.Sessions++
					continue
				}
				cmd := e.Command
				if cmd == "" {
					cmd = strings.TrimSpace(e.Path + " " + strings.Join(e.Argv, " "))
				}
				if cmd == "" {
					r.Missing++
					continue
				}
				if visit != nil {
					visit(e, cmd, at)
				}
				p.Commands++
				r.Commands++
				for _, rule := range rules {
					if rule.re.MatchString(cmd) {
						p.Risks++
						r.Risks++
						r.Categories[rule.name]++
						if rule.level == "high" {
							r.High++
						}
						exit := strings.Trim(string(e.Exit), `"`)
						if !exitCode.MatchString(exit) {
							exit = "—"
						}
						if len(r.Hits) < 500 {
							r.Hits = append(r.Hits, Hit{at, e.User, e.Host, e.Login, rule.name, rule.level, e.SID, exit})
						}
						break
					}
				}
			}
			f.Close()
			if s.Err() != nil {
				return r, s.Err()
			}
		}
	}
	r.Users = len(users)
	r.Hosts = len(hosts)
	for _, p := range pairs {
		r.Pairs = append(r.Pairs, *p)
	}
	sort.Slice(r.Pairs, func(i, j int) bool {
		a, b := r.Pairs[i], r.Pairs[j]
		if a.Risks != b.Risks {
			return a.Risks > b.Risks
		}
		return a.Last > b.Last
	})
	sort.Slice(r.Hits, func(i, j int) bool { return r.Hits[i].At > r.Hits[j].At })
	return r, nil
}

var exitCode = regexp.MustCompile(`^-?[0-9]{1,5}$`)

func Read(ctx context.Context, day string) (Report, error) {
	var r Report
	date, e := Parse(day)
	if e != nil || date.After(time.Now()) {
		return r, errors.New("invalid date")
	}
	data, e := os.ReadFile(filepath.Join(Dir, day+".json"))
	if e == nil {
		e = json.Unmarshal(data, &r)
		return r, e
	}
	if !os.IsNotExist(e) {
		return r, e
	}
	return Build(ctx, Logs, day)
}
