---
name: network-diagnostic
description: Troubleshoot Linux networking with layered checks from interface to service reachability.
metadata:
  hermes:
    tags: [linux, network, diagnostics]
    requires_toolsets: [terminal]
---

# Network Diagnostic

Procedure:
1. Confirm interface state with `ip addr` and `ip route`.
2. Inspect listening sockets with `ss -tulpn`.
3. Test local reachability before external reachability.
4. Use `ping`, `curl`, or `nc` only after routes and listeners are verified.
5. Inspect firewall context only if traffic should already be present.

Rules:
- Distinguish between DNS, routing, firewall, and service-level failures.
- Report where the failure boundary is, not just that a request failed.
