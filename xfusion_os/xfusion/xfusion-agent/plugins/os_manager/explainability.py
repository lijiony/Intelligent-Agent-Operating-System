"""Human-readable explanation helpers for operating-system actions."""

from __future__ import annotations

from typing import Any, Dict


EXPLANATION_TEMPLATES = {
    "disk_usage": {
        "purpose": "Inspect how storage is consumed before deleting or moving data.",
        "best_practice": "Measure first, then clean the largest safe targets.",
        "alternative": "Use targeted cleanup of logs or caches instead of broad deletion.",
    },
    "file_search": {
        "purpose": "Locate files before modifying or deleting them.",
        "best_practice": "Confirm path ownership and size before acting.",
        "alternative": "Search with read-only tools such as find, locate, or grep first.",
    },
    "process_query": {
        "purpose": "Understand process state before stopping or restarting services.",
        "best_practice": "Capture PID, owner, CPU, and memory first.",
        "alternative": "Prefer systemctl status or journalctl before kill commands.",
    },
    "user_create": {
        "purpose": "Provision a user account with explicit shell, groups, and home policy.",
        "best_practice": "Apply least privilege and confirm group membership.",
        "alternative": "Use temporary sudo elevation instead of creating a privileged account.",
    },
    "file_delete": {
        "purpose": "Remove files only after verifying they are disposable and recoverable.",
        "best_practice": "Back up or move to quarantine before permanent deletion.",
        "alternative": "Archive or compress files instead of deleting immediately.",
    },
    "service_start": {
        "purpose": "Change service state in a controlled, observable way.",
        "best_practice": "Inspect status and logs before and after the action.",
        "alternative": "Reload configuration instead of a full restart when possible.",
    },
}


class ExplainabilityModule:
    """Generate compact operational explanations."""

    def __init__(self):
        self.templates = dict(EXPLANATION_TEMPLATES)

    def generate_explanation(self, operation_type: str, context: dict | None = None) -> str:
        context = context or {}
        template = self.templates.get(operation_type)
        if template is None:
            return self.generate_generic_explanation(operation_type)

        lines = [
            f"Purpose: {template['purpose']}",
            f"Risk: {context.get('risk_summary') or 'Assess current system state and prefer reversible changes.'}",
            f"Best practice: {template['best_practice']}",
            f"Alternative: {template['alternative']}",
        ]
        if context.get("command"):
            lines.append(f"Command: {context['command']}")
        if context.get("distro"):
            lines.append(f"Context: target distro is {context['distro']}.")
        return "\n".join(lines)

    def generate_generic_explanation(self, operation_type: str) -> str:
        return (
            f"Purpose: perform the '{operation_type}' operation safely.\n"
            "Risk: confirm scope, target, and rollback path before mutating the system.\n"
            "Best practice: inspect current state first and prefer incremental changes.\n"
            "Alternative: use a read-only diagnostic step to validate assumptions."
        )

    def generate_risk_explanation(self, risk_level: str, risk_details: dict) -> str:
        reasons = risk_details.get("reasons") or []
        if not reasons and risk_details.get("sensitive_paths"):
            reasons = [f"protected paths involved: {', '.join(risk_details['sensitive_paths'])}"]
        if not reasons:
            reasons = ["policy matched a potentially disruptive command family"]
        return f"Risk {risk_level}: " + "; ".join(str(reason) for reason in reasons)
