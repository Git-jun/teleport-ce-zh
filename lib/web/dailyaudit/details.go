// SPDX-License-Identifier: AGPL-3.0-only
package dailyaudit

import (
	"context"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type Detail struct {
	At, User, Host, Login, Session, Command, Kind, Code, Risk string
	Replay                                                    bool
}
type Page struct {
	Items []Detail
	Total int
}

var sensitive = regexp.MustCompile(`(?i)pass(w(or)?d|phrase)?|secret|token|api.?key|access.?key|authorization|bearer|cookie|credential|private.key|sshpass|://[^/\s]*@|[?&][^\s=]+=|\b(sk|ghp|github_pat|AKIA)[_-]?[a-z0-9]{8}|\s-[puH]\S*|\b(env|export|setenv|printenv)\b|[A-Za-z0-9+/=_-]{36,}`)
var sessionID = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

func display(cmd string) string {
	if sensitive.MatchString(cmd) || configAccess.MatchString(cmd) {
		return "[含敏感参数，整条隐藏]"
	}
	r := []rune(strings.Map(func(c rune) rune {
		if unicode.IsControl(c) || unicode.Is(unicode.Cf, c) {
			return ' '
		}
		return c
	}, cmd))
	if len(r) > 1024 {
		return string(r[:1024]) + "…"
	}
	return string(r)
}
func detail(e event, cmd, at string) Detail {
	code := e.Exit
	if e.Event == "session.command" {
		code = e.Return
	}
	d := Detail{At: at, User: e.User, Host: e.Host, Login: e.Login, Session: e.SID, Command: display(cmd), Kind: e.Event, Code: strings.Trim(string(code), `"`)}
	if !exitCode.MatchString(d.Code) {
		d.Code = "—"
	}
	for _, r := range rules {
		if r.re.MatchString(cmd) {
			d.Risk = r.name
			break
		}
	}
	if sessionID.MatchString(e.SID) {
		st, err := os.Stat(filepath.Join(Logs, "records", e.SID+".tar"))
		d.Replay = err == nil && st.Mode().IsRegular()
	}
	return d
}
func Details(ctx context.Context, q url.Values) (Page, error) {
	p := Page{Items: []Detail{}}
	day := q.Get("day")
	start, e := Parse(day)
	off, err := strconv.Atoi(q.Get("offset"))
	if e != nil || start.After(time.Now()) || err != nil || off < 0 {
		return p, errors.New("invalid query")
	}
	needle := strings.ToLower(q.Get("q"))
	_, err = scanDay(ctx, Logs, day, func(e event, cmd, at string) {
		if q.Get("id") != "" && (q.Get("id") != e.ID || q.Get("user") != e.User || q.Get("login") != e.Login) {
			return
		}
		if needle != "" && !strings.Contains(strings.ToLower(display(cmd)+" "+e.Host+" "+e.User), needle) {
			return
		}
		if p.Total >= off && len(p.Items) < 50 {
			p.Items = append(p.Items, detail(e, cmd, at))
		}
		p.Total++
	})
	return p, err
}
