// SPDX-License-Identifier: AGPL-3.0-only
package assetbook

import (
	"context"
	"regexp"
)

var hostID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// A successful exit confirms scheduling, not service shutdown. No shell text
// is supplied by the browser. The timer runs outside the agent cgroup.
func QueueStop(ctx context.Context, id, self string, run func(context.Context, []string) error) error {
	if !hostID.MatchString(id) || !hostID.MatchString(self) || id == self {
		return Invalid
	}
	const check = `test "$(/usr/bin/id -u)" = 0 && test "$(/usr/bin/cat /var/lib/teleport/host_uuid)" = `
	const schedule = ` && /usr/bin/systemctl is-active --quiet teleport.service && /usr/bin/systemd-run --quiet --collect --unit=teleport-inventory-stop --on-active=5s /usr/bin/systemctl disable --now teleport.service`
	return run(ctx, []string{check + id + schedule})
}
