---
name: service-manager
description: Operate Linux services safely by inspecting status and logs before restart or reload.
metadata:
  hermes:
    tags: [linux, services, systemd]
    requires_toolsets: [terminal]
---

# Service Manager

Procedure:
1. Inspect service health with `systemctl status <service> --no-pager`.
2. Review recent logs with `journalctl -u <service> --no-pager -n 100`.
3. Decide whether a reload is sufficient before using restart.
4. Only enable or disable services after confirming persistence requirements.
5. Verify state after the action and report the delta.

Rules:
- Prefer `reload` over `restart` when configuration re-read is enough.
- Avoid masking or disabling critical services unless explicitly justified.
