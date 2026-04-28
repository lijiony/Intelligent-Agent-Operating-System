"""Risk-based approval decisions for operating-system management commands."""

from __future__ import annotations

import os
import re
import time
from typing import Any, Dict, List, Tuple


RISK_ORDER = ("low", "medium", "high", "fatal")
RISK_INDEX = {level: idx for idx, level in enumerate(RISK_ORDER)}
DEFAULT_DECISION_MAP = {
    "low": "execute",
    "medium": "prompt",
    "high": "confirm",
    "fatal": "block",
}


class RiskDecisionEngine:
    """Context-aware risk scoring for shell commands."""

    def __init__(self, rules_config: dict):
        self.rules_config = rules_config or {}
        self.decision_map = {
            **DEFAULT_DECISION_MAP,
            **(self.rules_config.get("decision_map") or {}),
        }
        self.command_rules = [
            rule
            for rule in (self.rules_config.get("command_rules") or [])
            if rule.get("enabled", True)
        ]
        self.protected_paths = tuple(self.rules_config.get("protected_paths") or [])
        self._history: List[Dict[str, Any]] = []

    def analyze_context(self, command: str, user: str, environment: dict) -> dict:
        environment = environment or {}
        normalized = self._normalize_command(command)
        load_average = float(environment.get("load_average") or 0.0)
        high_load_threshold = float(environment.get("high_load_threshold") or 4.0)
        burst_window_seconds = int(environment.get("burst_window_seconds") or 300)
        burst_threshold = int(environment.get("burst_threshold") or 3)
        paths = self._extract_paths(normalized)
        sensitive_paths = [
            path for path in paths if any(path.startswith(prefix) for prefix in self.protected_paths)
        ]
        recent_high_risk_ops = self._recent_high_risk_count(window_seconds=burst_window_seconds)
        return {
            "user": user or environment.get("user") or "",
            "is_root": bool(environment.get("is_root")),
            "load_average": load_average,
            "high_load": load_average > high_load_threshold,
            "recent_high_risk_ops": recent_high_risk_ops,
            "recent_high_risk_burst": recent_high_risk_ops >= burst_threshold,
            "paths": paths,
            "sensitive_paths": sensitive_paths,
            "operation_type": self._infer_operation_type(normalized),
        }

    def rule_based_risk_assessment(self, command: str) -> Tuple[str, str]:
        normalized = self._normalize_command(command)
        for rule in self.command_rules:
            for pattern in rule.get("patterns") or []:
                if re.search(pattern, normalized, re.IGNORECASE | re.DOTALL):
                    risk = str(rule.get("risk") or "low").lower()
                    description = str(rule.get("description") or rule.get("category") or "Matched rule")
                    return self._normalize_risk(risk), description
        if self._looks_mutating(normalized):
            return "medium", "Unclassified mutating command"
        return "low", "Read-only or unknown command"

    def context_based_risk_adjustment(self, base_risk: str, context: dict) -> str:
        risk_index = RISK_INDEX[self._normalize_risk(base_risk)]
        if context.get("is_root"):
            risk_index += 1
        if context.get("high_load") and context.get("operation_type") in {"mutating", "service", "disk"}:
            risk_index += 1
        if context.get("recent_high_risk_burst"):
            risk_index += 1
        if context.get("sensitive_paths"):
            risk_index += 1
        risk_index = min(risk_index, len(RISK_ORDER) - 1)
        return RISK_ORDER[risk_index]

    def make_decision(self, command: str, user: str, environment: dict) -> dict:
        context = self.analyze_context(command, user, environment)
        base_risk, base_reason = self.rule_based_risk_assessment(command)
        adjusted_risk = self.context_based_risk_adjustment(base_risk, context)
        decision = {
            "command": command,
            "user": user,
            "base_risk": base_risk,
            "risk_level": adjusted_risk,
            "base_reason": base_reason,
            "action": self.decision_map.get(adjusted_risk, DEFAULT_DECISION_MAP[adjusted_risk]),
            "requires_confirmation": adjusted_risk in {"medium", "high", "fatal"},
            "context": context,
        }
        decision["explanation"] = self.generate_explanation(adjusted_risk, context, base_reason)
        return decision

    def generate_explanation(self, risk_level: str, context: dict, base_reason: str | None = None) -> str:
        reasons = []
        if base_reason:
            reasons.append(base_reason)
        if context.get("is_root"):
            reasons.append("running as root increases blast radius")
        if context.get("high_load"):
            reasons.append(
                "system load is elevated ({:.2f})".format(float(context.get("load_average") or 0.0))
            )
        if context.get("recent_high_risk_burst"):
            reasons.append(
                "multiple recent high-risk operations detected ({})".format(
                    context.get("recent_high_risk_ops") or 0
                )
            )
        if context.get("sensitive_paths"):
            reasons.append(
                "touches protected paths: {}".format(", ".join(context["sensitive_paths"][:3]))
            )
        if not reasons:
            reasons.append("no extra contextual risk factors detected")
        return "Risk={} because {}.".format(risk_level, "; ".join(reasons))

    def record_feedback(self, command: str, decision: dict, feedback: str) -> None:
        self._history.append(
            {
                "timestamp": time.time(),
                "command": command,
                "risk_level": self._normalize_risk(decision.get("risk_level") or "low"),
                "action": decision.get("action") or "",
                "feedback": feedback,
            }
        )
        if len(self._history) > 100:
            self._history = self._history[-100:]

    def _recent_high_risk_count(self, window_seconds: int = 300) -> int:
        cutoff = time.time() - max(0, int(window_seconds))
        return sum(
            1
            for item in self._history
            if item["timestamp"] >= cutoff and item.get("risk_level") in {"high", "fatal"}
        )

    def _normalize_risk(self, risk_level: str) -> str:
        risk_level = str(risk_level or "low").lower().strip()
        if risk_level not in RISK_INDEX:
            return "low"
        return risk_level

    def _normalize_command(self, command: str) -> str:
        return re.sub(r"\s+", " ", str(command or "").strip())

    def _extract_paths(self, command: str) -> List[str]:
        paths = []
        for token in re.findall(r"(~?/(?:[A-Za-z0-9._@%+=:,/-]+))", command):
            expanded = token.replace("~", os.path.expanduser("~"), 1)
            if expanded not in paths:
                paths.append(expanded)
        return paths

    def _looks_mutating(self, command: str) -> bool:
        return bool(
            re.search(
                r"\b("
                r"rm|mv|cp|touch|mkdir|chmod|chown|systemctl|service|apt|apt-get|yum|dnf|zypper|"
                r"useradd|userdel|usermod|passwd|mount|umount|sed\s+-i|tee|echo\s+.*>>?"
                r")\b",
                command,
                re.IGNORECASE,
            )
        )

    def _infer_operation_type(self, command: str) -> str:
        lowered = command.lower()
        if re.search(r"\b(systemctl|service)\b", lowered):
            return "service"
        if re.search(r"\b(fdisk|parted|mount|umount|mkfs|dd)\b", lowered):
            return "disk"
        if self._looks_mutating(lowered):
            return "mutating"
        return "read_only"
