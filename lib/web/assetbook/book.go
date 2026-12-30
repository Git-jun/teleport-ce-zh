// SPDX-License-Identifier: AGPL-3.0-only
package assetbook

import (
	"encoding/json"
	"errors"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode"
)

type Asset struct {
	Name, IP, Alias, Note, Group string
	Labels                       map[string]string
	Online                       bool
	Seen, StopRequested          time.Time
}
type Patch struct{ ID, Alias, IP, Note, Group string }
type Change struct {
	Rows                 []Patch
	Confirm              string
	Action, Group, Value string
	IDs                  []string
	Alias, Note, IP      *string
	Revision             uint64
}
type Event struct {
	At                          time.Time
	Actor, Action, Group, Value string
	IDs                         []string
}
type Book struct {
	Cluster  string
	Revision uint64
	Groups   []string
	Assets   map[string]Asset
	History  []Event
}

var Invalid = errors.New("invalid asset change")

func valid(s string, n int) bool { return len(s) <= n && strings.IndexFunc(s, unicode.IsControl) < 0 }
func group(s string) bool {
	if s == "*" || strings.HasPrefix(s, "*/") {
		return false
	}
	parts := strings.Split(s, "/")
	if len(parts) > 8 {
		return false
	}
	for _, p := range parts {
		if p == "" || p == "." || p == ".." || strings.TrimSpace(p) != p || !valid(p, 120) {
			return false
		}
	}
	return true
}
func under(s, p string) bool { return s == p || strings.HasPrefix(s, p+"/") }
func (b *Book) Apply(actor string, c Change) error {
	if b.Revision != c.Revision {
		return errors.New("stale revision; refresh")
	}
	has := func(s string) bool { return slices.Contains(b.Groups, s) }
	switch c.Action {
	case "add", "rename", "remove":
		if c.Action != "add" && (!has(c.Group) || c.Group == "") {
			return Invalid
		}
		if c.Action != "remove" {
			if !group(c.Value) || has(c.Value) {
				return Invalid
			}
			if i := strings.LastIndex(c.Value, "/"); i >= 0 && !has(c.Value[:i]) {
				return Invalid
			}
		}
		switch c.Action {
		case "add":
			b.Groups = append(b.Groups, c.Value)
		case "remove":
			for _, g := range b.Groups {
				if g != c.Group && under(g, c.Group) {
					return Invalid
				}
			}
			for _, a := range b.Assets {
				if under(a.Group, c.Group) {
					return Invalid
				}
			}
			b.Groups = slices.DeleteFunc(b.Groups, func(s string) bool { return s == c.Group })
		case "rename":
			if under(c.Value, c.Group) {
				return Invalid
			}
			for _, g := range b.Groups {
				if under(g, c.Group) && !group(c.Value+g[len(c.Group):]) {
					return Invalid
				}
			}
			for i, g := range b.Groups {
				if under(g, c.Group) {
					b.Groups[i] = c.Value + g[len(c.Group):]
				}
			}
			for id, a := range b.Assets {
				if under(a.Group, c.Group) {
					a.Group = c.Value + a.Group[len(c.Group):]
					b.Assets[id] = a
				}
			}
		}
		slices.Sort(b.Groups)
	case "batch":
		if len(c.Rows) == 0 || len(c.Rows) > 500 {
			return Invalid
		}
		seen := map[string]bool{}
		c.IDs = nil
		for _, p := range c.Rows {
			if _, ok := b.Assets[p.ID]; !ok || seen[p.ID] || !valid(p.Alias, 240) || !valid(p.Note, 1200) || (p.IP != "" && net.ParseIP(p.IP) == nil) || (p.Group != "" && !has(p.Group)) {
				return Invalid
			}
			seen[p.ID] = true
			c.IDs = append(c.IDs, p.ID)
		}
		for _, p := range c.Rows {
			a := b.Assets[p.ID]
			a.Alias = p.Alias
			a.IP = p.IP
			a.Note = p.Note
			a.Group = p.Group
			b.Assets[p.ID] = a
		}
	case "move", "edit":
		if len(c.IDs) == 0 || len(c.IDs) > 500 || c.Action == "move" && c.Group != "" && !has(c.Group) {
			return Invalid
		}
		if c.Alias != nil && (!valid(*c.Alias, 240) || len(c.IDs) != 1) || c.Note != nil && !valid(*c.Note, 1200) || c.IP != nil && (*c.IP != "" && net.ParseIP(*c.IP) == nil || len(c.IDs) != 1) {
			return Invalid
		}
		for _, id := range c.IDs {
			if _, ok := b.Assets[id]; !ok {
				return Invalid
			}
		}
		for _, id := range c.IDs {
			a := b.Assets[id]
			if c.Action == "move" {
				a.Group = c.Group
			} else {
				if c.Alias != nil {
					a.Alias = *c.Alias
				}
				if c.Note != nil {
					a.Note = *c.Note
				}
				if c.IP != nil {
					a.IP = *c.IP
				}
			}
			b.Assets[id] = a
		}
	default:
		return Invalid
	}
	b.Record(actor, c)
	return nil
}
func (b *Book) Record(actor string, c Change) {
	b.Revision++
	b.History = append(b.History, Event{time.Now().UTC(), actor, c.Action, c.Group, c.Value, c.IDs})
	if len(b.History) > 2000 {
		b.History = b.History[len(b.History)-2000:]
	}
}
func Load(path, cluster string) (Book, error) {
	b := Book{Cluster: cluster, Assets: map[string]Asset{}, Groups: []string{}, History: []Event{}}
	data, e := os.ReadFile(path)
	if errors.Is(e, os.ErrNotExist) {
		return b, nil
	}
	if e != nil {
		return b, e
	}
	if e = json.Unmarshal(data, &b); e != nil || b.Cluster != cluster || b.Assets == nil {
		return b, Invalid
	}
	return b, nil
}
func (b Book) Save(path string) error {
	f, e := os.CreateTemp(filepath.Dir(path), ".assetbook-")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	e = json.NewEncoder(f).Encode(b)
	if e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e != nil {
		return e
	}
	if ce != nil {
		return ce
	}
	return os.Rename(f.Name(), path)
}
