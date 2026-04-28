---
name: user-manager
description: Manage Linux users and groups with least privilege and explicit account policy.
metadata:
  hermes:
    tags: [linux, users, identity]
    requires_toolsets: [terminal]
---

# User Manager

Procedure:
1. Inspect current account state before creating, modifying, or removing users.
2. Use explicit shells, groups, and home directories.
3. Apply least privilege for group membership.
4. Verify resulting account state after changes.
5. Document rollback steps for privileged changes.

Rules:
- Avoid direct edits to `/etc/passwd`, `/etc/shadow`, or `/etc/sudoers` unless there is no safer interface.
- Prefer `useradd`, `usermod`, `passwd`, and managed sudo configuration paths.
