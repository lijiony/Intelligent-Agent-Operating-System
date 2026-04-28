---
name: security-auditor
description: Perform a lightweight Linux security review focused on accounts, services, ports, and exposure.
metadata:
  hermes:
    tags: [linux, security, audit]
    requires_toolsets: [terminal]
---

# Security Auditor

Procedure:
1. Review interactive users and privileged groups.
2. Check SSH daemon status and effective exposure.
3. Inspect listening ports with `ss -tulpn`.
4. Identify failed or unexpected services.
5. Summarize findings by severity and propose the least disruptive remediation.

Rules:
- Prefer observation and evidence gathering over immediate hardening changes.
- Separate confirmed exposure from speculative risk.
