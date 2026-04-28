---
name: system-monitor
description: Inspect Linux host health with read-only diagnostics before taking action.
metadata:
  hermes:
    tags: [linux, monitoring, diagnostics]
    requires_toolsets: [terminal]
---

# System Monitor

Use this skill for quick health checks on a Linux host.

Procedure:
1. Collect identity and uptime with `hostnamectl` or `hostname` plus `uptime`.
2. Check CPU and load with `uptime`, `top -bn1`, or `ps`.
3. Check memory pressure with `free -h`.
4. Check disk usage with `df -h` and targeted `du -sh`.
5. Review failed services with `systemctl --failed --no-pager`.
6. Summarize risks before proposing remediation.

Rules:
- Prefer read-only commands.
- If a service looks unhealthy, inspect status and logs before restarting it.
- Record exact symptoms and scope before suggesting a fix.
