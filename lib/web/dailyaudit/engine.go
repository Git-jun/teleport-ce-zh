// SPDX-License-Identifier: AGPL-3.0-only
package dailyaudit

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"strings"
	"time"
)

const EngineFile = Dir + "/engine.json"

type Engine struct {
	Name, Base, Model, Key string
	Enabled                bool
	Version                uint64
}

func LoadEngine() (Engine, error) {
	var e Engine
	b, err := os.ReadFile(EngineFile)
	if os.IsNotExist(err) {
		return e, nil
	}
	if err != nil {
		return e, err
	}
	err = json.Unmarshal(b, &e)
	return e, err
}
func (e Engine) Save() error {
	f, err := os.CreateTemp(Dir, ".engine-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(e)
	if err == nil {
		err = f.Sync()
	}
	ce := f.Close()
	if err != nil {
		return err
	}
	if ce != nil {
		return ce
	}
	return os.Rename(f.Name(), EngineFile)
}
func (e *Engine) Validate(old Engine) error {
	e.Base = strings.TrimRight(strings.TrimSpace(e.Base), "/")
	e.Name = strings.TrimSpace(e.Name)
	e.Model = strings.TrimSpace(e.Model)
	u, err := url.Parse(e.Base)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Hostname() == "" || u.Port() != "" && u.Port() != "443" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || strings.Contains(e.Base, "#") || len(e.Base) > 512 || strings.HasSuffix(e.Base, "/chat/completions") {
		return errors.New("请填写公网 HTTPS Base URL，例如 https://api.example.com/v1，不含 /chat/completions")
	}
	if e.Key == "" && e.Base == old.Base {
		e.Key = old.Key
	}
	if e.Key == "" || len(e.Key) > 4096 || strings.ContainsAny(e.Key, " \r\n\t") {
		return errors.New("首次配置或更换地址必须重新输入 API Key")
	}
	if e.Name == "" || len(e.Name) > 128 || e.Model == "" || len(e.Model) > 180 || strings.ContainsAny(e.Model+e.Name, "\r\n") {
		return errors.New("请检查引擎名称和模型 ID")
	}
	return nil
}
func public(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
		return false
	}
	for _, s := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "2001::/23", "2001:db8::/32", "2002::/16"} {
		if netip.MustParsePrefix(s).Contains(ip) {
			return false
		}
	}
	return ip.Is4() || netip.MustParsePrefix("2000::/3").Contains(ip)
}
func dialPublic(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil || port != "443" {
		return nil, errors.New("invalid endpoint")
	}
	ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil || len(ips) == 0 {
		return nil, errors.New("DNS failed")
	}
	for _, ip := range ips {
		if !public(ip) {
			return nil, errors.New("not public")
		}
	}
	for _, ip := range ips {
		c, err := (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, "tcp", net.JoinHostPort(ip.String(), port))
		if err == nil {
			return c, nil
		}
	}
	return nil, errors.New("unreachable")
}
func (e Engine) Chat(ctx context.Context, system, question string) (string, error) {
	if err := e.Validate(Engine{}); err != nil {
		return "", err
	}
	body, _ := json.Marshal(map[string]any{"model": e.Model, "messages": []map[string]string{{"role": "system", "content": system}, {"role": "user", "content": question}}})
	req, err := http.NewRequestWithContext(ctx, "POST", e.Base+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return "", errors.New("无效地址")
	}
	req.Header.Set("Authorization", "Bearer "+e.Key)
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{Timeout: 45 * time.Second, Transport: &http.Transport{DialContext: dialPublic, DisableKeepAlives: true}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return "", errors.New("连接失败，请检查公网 DNS、TLS 证书、443 端口或超时")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("模型接口返回 HTTP %d", resp.StatusCode)
	}
	var out struct {
		Choices []struct{ Message struct{ Content string } }
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&out) != nil || len(out.Choices) == 0 {
		return "", errors.New("非兼容的响应格式")
	}
	text := strings.TrimSpace(out.Choices[0].Message.Content)
	if text == "" || len(text) > 10000 || strings.Contains(text, e.Key) {
		return "", errors.New("响应为空或异常")
	}
	return text, nil
}
