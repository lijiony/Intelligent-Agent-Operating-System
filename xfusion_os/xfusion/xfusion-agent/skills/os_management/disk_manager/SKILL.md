---
name: disk-manager
description: Diagnose disk pressure and clean reclaimable space with reversible steps first.
metadata:
  hermes:
    tags: [linux, disk, cleanup]
    requires_toolsets: [terminal]
---

# Disk Manager

Use this skill when storage is near capacity or cleanup is requested.

Procedure:
1. Measure filesystem usage with `df -h`.
2. Identify large directories with `du -sh` on obvious targets such as `/var/log`, `/tmp`, `/var/tmp`, and application data directories.
3. Check package caches and journal size before deleting arbitrary files.
4. Prefer targeted cleanup commands such as package-manager cache cleanup or journal vacuuming.
5. Re-run `df -h` after cleanup and report reclaimed space.

Rules:
- Do not start with `rm -rf`.
- Prefer cache cleanup, log rotation, or archival before deletion.
- If user data might be touched, stop and confirm scope.
