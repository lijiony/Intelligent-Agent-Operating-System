---
name: log-analyzer
description: Analyze Linux logs methodically and extract the smallest set of evidence needed for diagnosis.
metadata:
  hermes:
    tags: [linux, logs, diagnostics]
    requires_toolsets: [terminal]
---

# Log Analyzer

Procedure:
1. Start with the relevant unit or application log source.
2. Narrow the time window before widening search terms.
3. Prefer `journalctl` for systemd services and `grep` or `tail` for flat files.
4. Extract error signatures, timestamps, and repeated patterns.
5. Correlate with service restarts, resource pressure, or dependency failures.

Rules:
- Do not dump huge logs into the conversation if a narrow slice is enough.
- Preserve timestamps and source context for every quoted symptom.
