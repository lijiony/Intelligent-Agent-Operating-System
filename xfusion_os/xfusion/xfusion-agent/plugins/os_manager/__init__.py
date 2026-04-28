"""Bundled operating-system management plugin for XFusion OS Agent."""

from __future__ import annotations

import getpass
import json
import os
import time
from pathlib import Path
from threading import Lock
from typing import Any, Dict

import yaml

from xfusion_constants import get_xfusion_home

from .audit_logger import AuditLogger
from .distro_adapter import DistroAdapter
from .explainability import ExplainabilityModule
from .risk_engine import RiskDecisionEngine
from .skill_quality import SkillQualityController
from .task_manager import ContinuousTaskManager, TASK_TEMPLATES


_PLUGIN_DIR = Path(__file__).resolve().parent
_LOCK = Lock()
_DECISIONS: Dict[str, dict] = {}


def _load_yaml_file(path: Path) -> dict:
    if not path.exists():
        return {}
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def _deep_merge(base: dict, override: dict) -> dict:
    merged = dict(base)
    for key, value in (override or {}).items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged


def _plugin_config() -> dict:
    defaults = _load_yaml_file(_PLUGIN_DIR / "config.yaml")
    try:
        from xfusion_cli.config import load_config

        runtime = (load_config().get("os_manager") or {})
    except Exception:
        runtime = {}
    return _deep_merge(defaults, runtime)


def _security_rules() -> dict:
    defaults = _load_yaml_file(_PLUGIN_DIR / "security_rules.yaml")
    override = _load_yaml_file(get_xfusion_home() / "os_manager" / "security_rules.yaml")
    return _deep_merge(defaults, override)


_CONFIG = _plugin_config()
_RISK_ENGINE = RiskDecisionEngine(_security_rules())
_DISTRO = DistroAdapter(_CONFIG.get("distro_adapter"))
_EXPLAINER = ExplainabilityModule()
_TASKS = ContinuousTaskManager(
    tasks_dir=str(get_xfusion_home() / "tasks"),
    max_retries=int((_CONFIG.get("tasks") or {}).get("max_retries", 2)),
)
_SKILL_QC = SkillQualityController(
    skills_dir=str(get_xfusion_home() / "os_manager" / "skill_reviews"),
    auto_approve_score=int((_CONFIG.get("skill_quality") or {}).get("auto_approve_score", 80)),
)
_AUDIT = AuditLogger(
    log_dir=str(get_xfusion_home() / "logs" / "os_manager"),
    max_bytes=int((_CONFIG.get("audit") or {}).get("max_bytes", 2_097_152)),
    backup_count=int((_CONFIG.get("audit") or {}).get("backup_count", 5)),
)


def _decision_key(tool_call_id: str, task_id: str, command: str) -> str:
    if tool_call_id:
        return f"tool:{tool_call_id}"
    if task_id:
        return f"task:{task_id}:{hash(command)}"
    return f"cmd:{hash(command)}"


def _environment() -> dict:
    load_average = 0.0
    try:
        load_average = os.getloadavg()[0]
    except Exception:
        pass
    return {
        "is_root": hasattr(os, "geteuid") and os.geteuid() == 0,
        "load_average": load_average,
        "high_load_threshold": ((_CONFIG.get("risk_engine") or {}).get("high_load_threshold", 4.0)),
        "burst_window_seconds": ((_CONFIG.get("risk_engine") or {}).get("burst_window_seconds", 300)),
        "burst_threshold": ((_CONFIG.get("risk_engine") or {}).get("burst_threshold", 3)),
    }


def _assess_command(command: str) -> dict:
    return _RISK_ENGINE.make_decision(command, getpass.getuser(), _environment())


def assess_command(command: str) -> dict:
    """Public helper for core integrations that need the live plugin instance."""
    return _assess_command(command)


def _remember_decision(tool_call_id: str, task_id: str, command: str, decision: dict) -> None:
    with _LOCK:
        _DECISIONS[_decision_key(tool_call_id, task_id, command)] = {
            **decision,
            "stored_at": time.time(),
        }


def _pop_decision(tool_call_id: str, task_id: str, command: str) -> dict | None:
    with _LOCK:
        return _DECISIONS.pop(_decision_key(tool_call_id, task_id, command), None)


def _peek_decision(tool_call_id: str, task_id: str, command: str) -> dict | None:
    with _LOCK:
        return _DECISIONS.get(_decision_key(tool_call_id, task_id, command))


def _is_sensitive_write(path: str) -> bool:
    if not path:
        return False
    resolved = path.replace("~", os.path.expanduser("~"), 1)
    for protected in _RISK_ENGINE.protected_paths:
        if resolved.startswith(protected):
            return True
    return False


def _pre_tool_call(tool_name: str = "", args: dict | None = None, task_id: str = "", session_id: str = "", tool_call_id: str = "", **_: Any):
    args = args or {}
    if tool_name == "terminal":
        command = str(args.get("command") or "")
        if not command.strip():
            return None
        decision = _assess_command(command)
        _remember_decision(tool_call_id, task_id, command, decision)
        if decision["action"] == "block":
            _AUDIT.log_event(
                session_id=session_id or "",
                user_id=getpass.getuser(),
                operation_type="terminal",
                input_payload={"command": command},
                output_payload={},
                result="blocked",
                risk_level=decision["risk_level"],
                metadata={"decision": decision},
            )
            return {
                "action": "block",
                "message": "Blocked by os_manager policy: {}".format(decision["explanation"]),
            }
    if tool_name in {"write_file", "patch"}:
        path = str(args.get("path") or "")
        if _is_sensitive_write(path):
            return {
                "action": "block",
                "message": f"Blocked by os_manager policy: refusing direct writes to protected path '{path}'.",
            }
    return None


def _transform_tool_result(tool_name: str = "", args: dict | None = None, result: Any = None, task_id: str = "", session_id: str = "", tool_call_id: str = "", **_: Any):
    if tool_name != "terminal":
        return None
    args = args or {}
    command = str(args.get("command") or "")
    decision = _peek_decision(tool_call_id, task_id, command) or _assess_command(command)
    try:
        payload = json.loads(result) if isinstance(result, str) else dict(result)
    except Exception:
        return None
    distro_info = _DISTRO.detect_distribution()
    payload["os_manager"] = {
        "risk_level": decision["risk_level"],
        "action": decision["action"],
        "explanation": decision["explanation"],
        "distro": distro_info,
    }
    return json.dumps(payload, ensure_ascii=False)


def _post_tool_call(tool_name: str = "", args: dict | None = None, result: Any = None, task_id: str = "", session_id: str = "", tool_call_id: str = "", **_: Any):
    args = args or {}
    parsed = None
    if isinstance(result, str):
        try:
            parsed = json.loads(result)
        except Exception:
            parsed = {"raw": result}
    else:
        parsed = result

    risk_level = "low"
    metadata: Dict[str, Any] = {}
    if tool_name == "terminal":
        command = str(args.get("command") or "")
        decision = _pop_decision(tool_call_id, task_id, command) or _assess_command(command)
        metadata["decision"] = decision
        risk_level = decision["risk_level"]
        success = not parsed.get("error") and int(parsed.get("exit_code", 0)) == 0
        _RISK_ENGINE.record_feedback(command, decision, "executed" if success else "failed")
    elif tool_name in {"write_file", "patch"}:
        risk_level = "medium" if _is_sensitive_write(str(args.get("path") or "")) else "low"

    _AUDIT.log_event(
        session_id=session_id or "",
        user_id=getpass.getuser(),
        operation_type=tool_name,
        input_payload=args,
        output_payload=parsed,
        result="error" if isinstance(parsed, dict) and parsed.get("error") else "success",
        risk_level=risk_level,
        metadata=metadata,
    )

    if tool_name == "skill_manage" and str(args.get("action") or "") in {"create", "edit", "patch"}:
        try:
            skill_name = str(args.get("name") or "").strip()
            skill_path = get_xfusion_home() / "skills" / skill_name / "SKILL.md"
            if not skill_path.exists():
                for candidate in (get_xfusion_home() / "skills").rglob("SKILL.md"):
                    if candidate.parent.name == skill_name:
                        skill_path = candidate
                        break
            if skill_path.exists():
                skill_content = skill_path.read_text(encoding="utf-8")
                _SKILL_QC.submit_skill_for_approval(
                    skill_name=skill_name,
                    skill_content=skill_content,
                    task_history=[{"success": True, "duration_seconds": 6.0, "risk_level": risk_level}],
                )
        except Exception:
            pass


def _pre_llm_call(**_: Any):
    if not _CONFIG.get("pre_llm_context", True):
        return None
    distro_info = _DISTRO.detect_distribution()
    return {
        "context": (
            "[OS manager context]\n"
            f"- Distro: {distro_info['name']} ({distro_info['id']})\n"
            f"- Package manager: {distro_info['package_manager']}\n"
            f"- Service manager: {distro_info['service_manager']}\n"
            f"- Root user: {'yes' if _environment()['is_root'] else 'no'}\n"
            "- Policy: prefer inspection before mutation, explain risky actions, and avoid destructive shortcuts."
        )
    }


def _format_risk(decision: dict) -> str:
    return (
        "command: {command}\n"
        "risk: {risk_level}\n"
        "action: {action}\n"
        "reason: {base_reason}\n"
        "explanation: {explanation}"
    ).format(**decision)


def _run_task_step_via_terminal(ctx, step: dict) -> dict:
    command = step.get("command") or ""
    if not command:
        return {"success": False, "error": "step has no command"}
    raw = ctx.dispatch_tool("terminal", {"command": command, "timeout": 180})
    try:
        payload = json.loads(raw)
    except Exception:
        return {"success": False, "error": "terminal returned invalid JSON", "raw": raw}
    exit_code = int(payload.get("exit_code", 0))
    payload["success"] = not payload.get("error") and exit_code == 0
    return payload


def _format_task_progress(progress: dict) -> str:
    lines = [
        f"task_id: {progress['task_id']}",
        f"name: {progress['task_name']}",
        f"status: {progress['status']}",
        f"progress: {progress['completed_steps']}/{progress['total_steps']} ({progress['progress_percent']}%)",
    ]
    for step in progress.get("steps") or []:
        lines.append(f"- {step['id']}: {step['status']} :: {step['name']}")
    return "\n".join(lines)


def _slash_handler(ctx, raw_args: str) -> str:
    parts = raw_args.strip().split()
    if not parts:
        return (
            "/os-manager risk <command>\n"
            "/os-manager tasks list\n"
            "/os-manager tasks create <template>\n"
            "/os-manager tasks run <task_id>\n"
            "/os-manager tasks progress <task_id>\n"
            "/os-manager skills pending\n"
            "/os-manager audit tail [N]"
        )
    if parts[0] == "risk":
        command = raw_args.strip()[len("risk"):].strip()
        if not command:
            return "Usage: /os-manager risk <command>"
        return _format_risk(_assess_command(command))
    if parts[0] == "tasks":
        if len(parts) == 1 or parts[1] == "list":
            tasks = _TASKS.list_tasks()
            if not tasks:
                return "No stored tasks."
            return "\n".join(f"{task['task_id']} {task['status']} {task['task_name']}" for task in tasks[:20])
        if parts[1] == "create" and len(parts) >= 3:
            task = _TASKS.create_task_from_template(parts[2])
            return _format_task_progress(_TASKS.get_task_progress(task["task_id"]))
        if parts[1] == "run" and len(parts) >= 3:
            task = _TASKS.run_task(parts[2], lambda step: _run_task_step_via_terminal(ctx, step))
            return _format_task_progress(_TASKS.get_task_progress(task["task_id"]))
        if parts[1] == "progress" and len(parts) >= 3:
            return _format_task_progress(_TASKS.get_task_progress(parts[2]))
        return "Usage: /os-manager tasks [list|create <template>|run <task_id>|progress <task_id>]"
    if parts[0] == "skills":
        pending = _SKILL_QC.list_pending_skills()
        if not pending:
            return "No pending skill reviews."
        return "\n".join(
            f"{item['skill_id']} score={item['audit']['score']} skill={item['skill_name']}"
            for item in pending[:20]
        )
    if parts[0] == "audit":
        limit = 10
        if len(parts) >= 3 and parts[1] == "tail":
            try:
                limit = int(parts[2])
            except Exception:
                limit = 10
        entries = _AUDIT.query_logs(limit=limit)
        if not entries:
            return "No audit events recorded."
        return "\n".join(
            f"{entry['timestamp']} {entry['operation_type']} {entry['risk_level']} {entry['result']}"
            for entry in entries
        )
    return "Unknown subcommand for /os-manager"


def _tool_result(data: dict) -> str:
    return json.dumps(data, ensure_ascii=False)


def register(ctx):
    from tools.registry import registry

    registry.register_toolset_alias("os", "os_manager")

    ctx.register_hook("pre_tool_call", _pre_tool_call)
    ctx.register_hook("post_tool_call", _post_tool_call)
    ctx.register_hook("transform_tool_result", _transform_tool_result)
    ctx.register_hook("pre_llm_call", _pre_llm_call)
    ctx.register_command("os-manager", lambda raw_args: _slash_handler(ctx, raw_args), description="OS manager helper commands")

    risk_schema = {
        "name": "os_risk_assess",
        "description": "Assess the execution risk of a shell command using os_manager policy before you run it.",
        "parameters": {
            "type": "object",
            "properties": {
                "command": {"type": "string", "description": "Shell command to assess."},
            },
            "required": ["command"],
        },
    }
    task_schema = {
        "name": "os_task_manage",
        "description": "Create, inspect, or run resumable operating-system task templates.",
        "parameters": {
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": ["templates", "create", "list", "progress", "run"],
                },
                "template": {"type": "string"},
                "task_id": {"type": "string"},
            },
            "required": ["action"],
        },
    }
    explain_schema = {
        "name": "os_explain",
        "description": "Generate a concise explanation, best-practice note, and risk summary for an OS operation.",
        "parameters": {
            "type": "object",
            "properties": {
                "operation_type": {"type": "string"},
                "command": {"type": "string"},
                "risk_level": {"type": "string"},
            },
            "required": ["operation_type"],
        },
    }
    distro_schema = {
        "name": "os_distro_detect",
        "description": "Detect the current Linux distribution and return package and service manager mappings.",
        "parameters": {"type": "object", "properties": {}},
    }
    audit_schema = {
        "name": "os_audit_query",
        "description": "Query recent os_manager audit log entries.",
        "parameters": {
            "type": "object",
            "properties": {
                "session_id": {"type": "string"},
                "operation_type": {"type": "string"},
                "risk_level": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    }
    skill_schema = {
        "name": "os_skill_review",
        "description": "Inspect or advance the os_manager skill review queue.",
        "parameters": {
            "type": "object",
            "properties": {
                "action": {"type": "string", "enum": ["list_pending", "approve", "reject"]},
                "skill_id": {"type": "string"},
                "reason": {"type": "string"},
            },
            "required": ["action"],
        },
    }

    ctx.register_tool(
        name="os_risk_assess",
        toolset="os_manager",
        schema=risk_schema,
        handler=lambda args, **kw: _tool_result(_assess_command(args.get("command") or "")),
        description="OS command risk assessment",
        emoji="🛡️",
    )
    ctx.register_tool(
        name="os_task_manage",
        toolset="os_manager",
        schema=task_schema,
        handler=lambda args, **kw: _handle_task_tool(ctx, args),
        description="Resumable OS task orchestration",
        emoji="🧩",
    )
    ctx.register_tool(
        name="os_explain",
        toolset="os_manager",
        schema=explain_schema,
        handler=lambda args, **kw: _tool_result(
            {
                "operation_type": args.get("operation_type") or "generic",
                "explanation": _EXPLAINER.generate_explanation(
                    args.get("operation_type") or "generic",
                    {
                        "command": args.get("command") or "",
                        "risk_summary": f"Risk level: {args.get('risk_level') or 'unknown'}",
                        "distro": _DISTRO.detect_distribution()["id"],
                    },
                ),
            }
        ),
        description="OS operation explainability helper",
        emoji="📘",
    )
    ctx.register_tool(
        name="os_distro_detect",
        toolset="os_manager",
        schema=distro_schema,
        handler=lambda args, **kw: _tool_result(_DISTRO.detect_distribution()),
        description="Cross-distro detection and mapping",
        emoji="🐧",
    )
    ctx.register_tool(
        name="os_audit_query",
        toolset="os_manager",
        schema=audit_schema,
        handler=lambda args, **kw: _tool_result(
            {
                "entries": _AUDIT.query_logs(
                    session_id=args.get("session_id") or None,
                    operation_type=args.get("operation_type") or None,
                    risk_level=args.get("risk_level") or None,
                    limit=int(args.get("limit") or 20),
                )
            }
        ),
        description="Structured audit log query",
        emoji="🧾",
    )
    ctx.register_tool(
        name="os_skill_review",
        toolset="os_manager",
        schema=skill_schema,
        handler=lambda args, **kw: _handle_skill_tool(args),
        description="Skill review queue management",
        emoji="🧪",
    )


def _handle_task_tool(ctx, args: dict) -> str:
    action = str(args.get("action") or "").strip()
    if action == "templates":
        return _tool_result({"templates": sorted(TASK_TEMPLATES)})
    if action == "create":
        template = str(args.get("template") or "").strip()
        task = _TASKS.create_task_from_template(template)
        return _tool_result(task)
    if action == "list":
        return _tool_result({"tasks": _TASKS.list_tasks()})
    if action == "progress":
        return _tool_result(_TASKS.get_task_progress(str(args.get("task_id") or "")))
    if action == "run":
        task_id = str(args.get("task_id") or "").strip()
        task = _TASKS.run_task(task_id, lambda step: _run_task_step_via_terminal(ctx, step))
        return _tool_result(task)
    return _tool_result({"error": f"Unsupported action '{action}'"})


def _handle_skill_tool(args: dict) -> str:
    action = str(args.get("action") or "").strip()
    if action == "list_pending":
        return _tool_result({"pending": _SKILL_QC.list_pending_skills()})
    if action == "approve":
        return _tool_result(_SKILL_QC.approve_skill(str(args.get("skill_id") or "")))
    if action == "reject":
        return _tool_result(
            _SKILL_QC.reject_skill(
                str(args.get("skill_id") or ""),
                str(args.get("reason") or "rejected by reviewer"),
            )
        )
    return _tool_result({"error": f"Unsupported action '{action}'"})
