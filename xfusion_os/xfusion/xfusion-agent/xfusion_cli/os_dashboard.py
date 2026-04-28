"""Runtime helpers for the XFusion OS Agent v2 dashboard APIs."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import platform
import shutil
import socket
import subprocess
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Optional

import yaml

from xfusion_cli import __version__, __release_date__
from xfusion_cli.config import get_xfusion_home
from plugins import os_manager
from plugins.os_manager.risk_engine import RiskDecisionEngine
from plugins.os_manager.task_manager import (
    STEP_COMPLETED,
    STEP_PENDING,
    STEP_RUNNING,
    TASK_COMPLETED,
    TASK_FAILED,
    TASK_PAUSED,
    TASK_PENDING,
    TASK_RUNNING,
    TASK_TEMPLATES,
)


PROJECT_ROOT = Path(__file__).resolve().parent.parent

_METRIC_HISTORY: deque[dict[str, Any]] = deque(maxlen=720)
_METRIC_LOCK = threading.Lock()
_LAST_CPU_SNAPSHOT: tuple[float, float, float] | None = None
_LAST_NET_SNAPSHOT: tuple[float, int, int] | None = None
_SAMPLER_THREAD: threading.Thread | None = None

_TASK_LOCK = threading.Lock()
_TASK_EXECUTIONS: dict[str, "_TaskExecution"] = {}


def _security_rules_path() -> Path:
    return get_xfusion_home() / "os_manager" / "security_rules.yaml"


def _skill_search_roots() -> list[Path]:
    return [
        get_xfusion_home() / "skills",
        PROJECT_ROOT / "skills",
        PROJECT_ROOT / "optional-skills",
    ]


@dataclass
class _TaskExecution:
    task_id: str
    stop_event: threading.Event = field(default_factory=threading.Event)
    thread: threading.Thread | None = None
    lock: threading.Lock = field(default_factory=threading.Lock)
    process: subprocess.Popen[str] | None = None
    current_step_id: str | None = None


def collect_system_info() -> dict[str, Any]:
    distro = os_manager._DISTRO.detect_distribution()
    return {
        "hostname": socket.gethostname(),
        "kernel": platform.release(),
        "platform": platform.platform(),
        "architecture": platform.machine(),
        "python_version": platform.python_version(),
        "hermes_version": __version__,
        "release_date": __release_date__,
        "hermes_home": str(get_xfusion_home()),
        "is_root": bool(hasattr(os, "geteuid") and os.geteuid() == 0),
        "distro": distro,
    }


def _read_proc_stat() -> tuple[float, float]:
    stat_line = Path("/proc/stat").read_text(encoding="utf-8").splitlines()[0]
    values = [float(part) for part in stat_line.split()[1:]]
    idle = values[3] + values[4]
    total = sum(values)
    return total, idle


def _read_meminfo() -> dict[str, int]:
    meminfo: dict[str, int] = {}
    for line in Path("/proc/meminfo").read_text(encoding="utf-8").splitlines():
        if ":" not in line:
            continue
        key, raw_value = line.split(":", 1)
        first = raw_value.strip().split()[0]
        try:
            meminfo[key] = int(first) * 1024
        except ValueError:
            continue
    return meminfo


def _read_network_totals() -> tuple[int, int]:
    rx_total = 0
    tx_total = 0
    for line in Path("/proc/net/dev").read_text(encoding="utf-8").splitlines()[2:]:
        if ":" not in line:
            continue
        _, payload = line.split(":", 1)
        cols = payload.split()
        if len(cols) < 16:
            continue
        rx_total += int(cols[0])
        tx_total += int(cols[8])
    return rx_total, tx_total


def _count_processes() -> int:
    return sum(1 for item in Path("/proc").iterdir() if item.name.isdigit())


def _sample_mounts(limit: int = 6) -> list[dict[str, Any]]:
    mounts: list[dict[str, Any]] = []
    seen: set[str] = set()
    try:
        output = subprocess.check_output(
            ["df", "-P", "-B1"],
            text=True,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        return mounts

    for line in output.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 6:
            continue
        filesystem, total, used, free, percent, mountpoint = parts[:6]
        if mountpoint in seen:
            continue
        seen.add(mountpoint)
        mounts.append(
            {
                "filesystem": filesystem,
                "mountpoint": mountpoint,
                "total": int(total),
                "used": int(used),
                "free": int(free),
                "percent": float(percent.rstrip("%") or 0.0),
            }
        )
        if len(mounts) >= limit:
            break
    return mounts


def _uptime_seconds() -> float:
    try:
        return float(Path("/proc/uptime").read_text(encoding="utf-8").split()[0])
    except Exception:
        return 0.0


def collect_system_metrics(*, record_history: bool = True) -> dict[str, Any]:
    global _LAST_CPU_SNAPSHOT, _LAST_NET_SNAPSHOT

    now = time.time()
    meminfo = _read_meminfo()
    disk_total, disk_used, disk_free = shutil.disk_usage("/")
    load1, load5, load15 = os.getloadavg()
    total_cpu, idle_cpu = _read_proc_stat()
    rx_total, tx_total = _read_network_totals()

    with _METRIC_LOCK:
        cpu_percent = 0.0
        if _LAST_CPU_SNAPSHOT is not None:
            _, last_total, last_idle = _LAST_CPU_SNAPSHOT
            total_delta = total_cpu - last_total
            idle_delta = idle_cpu - last_idle
            if total_delta > 0:
                cpu_percent = max(0.0, min(100.0, (1.0 - idle_delta / total_delta) * 100.0))
        _LAST_CPU_SNAPSHOT = (now, total_cpu, idle_cpu)

        rx_rate = 0.0
        tx_rate = 0.0
        if _LAST_NET_SNAPSHOT is not None:
            last_ts, last_rx, last_tx = _LAST_NET_SNAPSHOT
            interval = max(now - last_ts, 0.001)
            rx_rate = max(0.0, (rx_total - last_rx) / interval)
            tx_rate = max(0.0, (tx_total - last_tx) / interval)
        _LAST_NET_SNAPSHOT = (now, rx_total, tx_total)

        mem_total = int(meminfo.get("MemTotal", 0))
        mem_available = int(meminfo.get("MemAvailable", meminfo.get("MemFree", 0)))
        mem_used = max(mem_total - mem_available, 0)
        swap_total = int(meminfo.get("SwapTotal", 0))
        swap_free = int(meminfo.get("SwapFree", 0))
        swap_used = max(swap_total - swap_free, 0)

        sample = {
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
            "epoch": now,
            "cpu": {
                "percent": round(cpu_percent, 2),
                "cores": os.cpu_count() or 0,
                "load1": round(load1, 2),
                "load5": round(load5, 2),
                "load15": round(load15, 2),
            },
            "memory": {
                "total": mem_total,
                "available": mem_available,
                "used": mem_used,
                "percent": round((mem_used / mem_total) * 100.0, 2) if mem_total else 0.0,
                "swap_total": swap_total,
                "swap_used": swap_used,
                "swap_percent": round((swap_used / swap_total) * 100.0, 2) if swap_total else 0.0,
            },
            "disk": {
                "total": int(disk_total),
                "used": int(disk_used),
                "free": int(disk_free),
                "percent": round((disk_used / disk_total) * 100.0, 2) if disk_total else 0.0,
                "mounts": _sample_mounts(),
            },
            "network": {
                "rx_total": int(rx_total),
                "tx_total": int(tx_total),
                "rx_rate": round(rx_rate, 2),
                "tx_rate": round(tx_rate, 2),
            },
            "process_count": _count_processes(),
            "uptime_seconds": round(_uptime_seconds(), 2),
        }

        if record_history:
            _METRIC_HISTORY.append(sample)
        return sample


def _sampler_loop() -> None:
    while True:
        try:
            collect_system_metrics(record_history=True)
        except Exception:
            pass
        time.sleep(5)


def ensure_metric_sampler() -> None:
    global _SAMPLER_THREAD
    if _SAMPLER_THREAD and _SAMPLER_THREAD.is_alive():
        return
    collect_system_metrics(record_history=True)
    _SAMPLER_THREAD = threading.Thread(target=_sampler_loop, name="xfusion-metric-sampler", daemon=True)
    _SAMPLER_THREAD.start()


def get_metric_history(limit: int = 120) -> list[dict[str, Any]]:
    ensure_metric_sampler()
    with _METRIC_LOCK:
        if not _METRIC_HISTORY:
            collect_system_metrics(record_history=True)
        if limit <= 0:
            return list(_METRIC_HISTORY)
        return list(_METRIC_HISTORY)[-limit:]


def list_processes(limit: int = 20, sort: str = "cpu") -> list[dict[str, Any]]:
    sort_column = "%cpu" if sort.lower() != "memory" else "%mem"
    try:
        output = subprocess.check_output(
            [
                "ps",
                "-eo",
                "pid=,ppid=,user=,%cpu=,%mem=,stat=,comm=,args=",
                f"--sort=-{sort_column}",
            ],
            text=True,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        return []

    processes: list[dict[str, Any]] = []
    for line in output.splitlines():
        parts = line.strip().split(None, 7)
        if len(parts) < 8:
            continue
        pid, ppid, user, cpu_pct, mem_pct, state, name, command = parts
        try:
            processes.append(
                {
                    "pid": int(pid),
                    "ppid": int(ppid),
                    "user": user,
                    "cpu_percent": float(cpu_pct),
                    "memory_percent": float(mem_pct),
                    "state": state,
                    "name": name,
                    "command": command,
                }
            )
        except ValueError:
            continue
        if len(processes) >= limit:
            break
    return processes


def list_services(limit: int = 40) -> dict[str, Any]:
    manager = os_manager._DISTRO.detect_distribution().get("service_manager") or "systemctl"
    if shutil.which("systemctl") is None:
        return {"service_manager": manager, "items": []}
    try:
        output = subprocess.check_output(
            [
                "systemctl",
                "list-units",
                "--type=service",
                "--all",
                "--no-legend",
                "--no-pager",
                "--plain",
            ],
            text=True,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        return {"service_manager": manager, "items": []}

    items: list[dict[str, Any]] = []
    for line in output.splitlines():
        parts = line.split(None, 4)
        if len(parts) < 4:
            continue
        unit, load, active, sub = parts[:4]
        description = parts[4] if len(parts) > 4 else ""
        items.append(
            {
                "name": unit,
                "load": load,
                "active": active,
                "sub": sub,
                "description": description,
            }
        )
        if len(items) >= limit:
            break
    return {"service_manager": manager, "items": items}


def _task_progress(task: dict[str, Any]) -> dict[str, Any]:
    steps = task.get("steps") or []
    total = len(steps)
    completed = sum(1 for step in steps if step.get("status") == STEP_COMPLETED)
    failed = sum(1 for step in steps if step.get("status") == TASK_FAILED or step.get("status") == "FAILED")
    running = sum(1 for step in steps if step.get("status") == STEP_RUNNING)
    return {
        **task,
        "total_steps": total,
        "completed_steps": completed,
        "failed_steps": failed,
        "running_steps": running,
        "progress_percent": round((completed / total) * 100.0, 2) if total else 0.0,
    }


def _load_task(task_id: str) -> dict[str, Any]:
    return os_manager._TASKS._load_task(task_id)


def get_task(task_id: str) -> dict[str, Any]:
    return _task_progress(_load_task(task_id))


def list_tasks() -> list[dict[str, Any]]:
    return [_task_progress(task) for task in os_manager._TASKS.list_tasks()]


def list_task_templates() -> list[dict[str, Any]]:
    templates: list[dict[str, Any]] = []
    for name, steps in TASK_TEMPLATES.items():
        templates.append(
            {
                "id": name,
                "name": name.replace("_", " ").title(),
                "step_count": len(steps),
                "steps": steps,
            }
        )
    return templates


def create_task(task_name: str, steps: list[dict[str, Any]] | None = None, template_name: str | None = None) -> dict[str, Any]:
    if template_name:
        return _task_progress(os_manager._TASKS.create_task_from_template(template_name))
    task_id = os_manager._TASKS.create_task(task_name, steps or [])
    return get_task(task_id)


def _save_task(task: dict[str, Any]) -> None:
    os_manager._TASKS._save_task(task)


def _mark_task_paused(task_id: str, reason: str = "Paused from dashboard") -> dict[str, Any]:
    task = _load_task(task_id)
    task["status"] = TASK_PAUSED
    for step in task.get("steps") or []:
        if step.get("status") == STEP_RUNNING:
            step["status"] = STEP_PENDING
            step["error"] = reason
            step["result"] = {"success": False, "paused": True, "reason": reason}
    _save_task(task)
    return _task_progress(task)


class _ShellTaskExecutor:
    def __init__(self, task_id: str, execution: _TaskExecution):
        self.task_id = task_id
        self.execution = execution

    def execute_step(self, step: dict[str, Any]) -> dict[str, Any]:
        command = str(step.get("command") or "").strip()
        started = time.time()
        decision = os_manager.assess_command(command)
        metadata = {
            "decision": decision,
            "task_id": self.task_id,
            "step_id": step.get("id"),
            "source": "dashboard",
        }

        if decision.get("action") == "block":
            payload = {
                "success": False,
                "blocked": True,
                "error": "Blocked by os_manager policy: {}".format(decision.get("explanation") or "policy"),
                "exit_code": 126,
                "stdout": "",
                "stderr": "",
                "command": command,
                "decision": decision,
            }
            os_manager._AUDIT.log_event(
                session_id=f"task:{self.task_id}",
                user_id=os.getenv("USER", "dashboard"),
                operation_type="terminal",
                input_payload={"command": command},
                output_payload=payload,
                result="blocked",
                risk_level=decision.get("risk_level", "high"),
                duration_ms=(time.time() - started) * 1000.0,
                metadata=metadata,
            )
            return payload

        if self.execution.stop_event.is_set():
            raise KeyboardInterrupt

        try:
            process = subprocess.Popen(
                ["bash", "-lc", command],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
        except Exception as exc:
            payload = {
                "success": False,
                "error": str(exc),
                "exit_code": 127,
                "stdout": "",
                "stderr": str(exc),
                "command": command,
                "decision": decision,
            }
            os_manager._RISK_ENGINE.record_feedback(command, decision, "failed")
            os_manager._AUDIT.log_event(
                session_id=f"task:{self.task_id}",
                user_id=os.getenv("USER", "dashboard"),
                operation_type="terminal",
                input_payload={"command": command},
                output_payload=payload,
                result="error",
                risk_level=decision.get("risk_level", "medium"),
                duration_ms=(time.time() - started) * 1000.0,
                metadata=metadata,
            )
            return payload

        with self.execution.lock:
            self.execution.process = process
            self.execution.current_step_id = str(step.get("id") or "")

        stdout = ""
        stderr = ""
        try:
            while process.poll() is None:
                if self.execution.stop_event.is_set():
                    process.terminate()
                    try:
                        stdout, stderr = process.communicate(timeout=2)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        stdout, stderr = process.communicate()
                    payload = {
                        "success": False,
                        "paused": True,
                        "exit_code": process.returncode,
                        "stdout": stdout,
                        "stderr": stderr,
                        "command": command,
                        "decision": decision,
                    }
                    os_manager._AUDIT.log_event(
                        session_id=f"task:{self.task_id}",
                        user_id=os.getenv("USER", "dashboard"),
                        operation_type="terminal",
                        input_payload={"command": command},
                        output_payload=payload,
                        result="paused",
                        risk_level=decision.get("risk_level", "medium"),
                        duration_ms=(time.time() - started) * 1000.0,
                        metadata=metadata,
                    )
                    raise KeyboardInterrupt
                time.sleep(0.2)

            stdout, stderr = process.communicate()
            success = process.returncode == 0
            payload = {
                "success": success,
                "exit_code": int(process.returncode or 0),
                "stdout": stdout,
                "stderr": stderr,
                "output": stdout.strip() or stderr.strip(),
                "command": command,
                "decision": decision,
            }
            os_manager._RISK_ENGINE.record_feedback(command, decision, "executed" if success else "failed")
            os_manager._AUDIT.log_event(
                session_id=f"task:{self.task_id}",
                user_id=os.getenv("USER", "dashboard"),
                operation_type="terminal",
                input_payload={"command": command},
                output_payload=payload,
                result="success" if success else "error",
                risk_level=decision.get("risk_level", "low"),
                duration_ms=(time.time() - started) * 1000.0,
                metadata=metadata,
            )
            return payload
        finally:
            with self.execution.lock:
                self.execution.process = None
                self.execution.current_step_id = None


def run_task(task_id: str) -> dict[str, Any]:
    with _TASK_LOCK:
        execution = _TASK_EXECUTIONS.get(task_id)
        if execution and execution.thread and execution.thread.is_alive():
            return get_task(task_id)

        execution = _TaskExecution(task_id=task_id)
        _TASK_EXECUTIONS[task_id] = execution

        def _runner() -> None:
            try:
                os_manager._TASKS.run_task(task_id, _ShellTaskExecutor(task_id, execution))
            except Exception:
                task = _load_task(task_id)
                task["status"] = TASK_FAILED
                _save_task(task)
            finally:
                if execution.stop_event.is_set():
                    try:
                        _mark_task_paused(task_id)
                    except Exception:
                        pass
                with _TASK_LOCK:
                    current = _TASK_EXECUTIONS.get(task_id)
                    if current is execution:
                        _TASK_EXECUTIONS.pop(task_id, None)

        execution.thread = threading.Thread(target=_runner, name=f"xfusion-task-{task_id}", daemon=True)
        execution.thread.start()
    return get_task(task_id)


def pause_task(task_id: str) -> dict[str, Any]:
    with _TASK_LOCK:
        execution = _TASK_EXECUTIONS.get(task_id)
    if execution is not None:
        execution.stop_event.set()
        with execution.lock:
            process = execution.process
        if process and process.poll() is None:
            try:
                process.terminate()
            except Exception:
                pass
        if execution.thread:
            execution.thread.join(timeout=3)
    return _mark_task_paused(task_id)


def delete_task(task_id: str) -> bool:
    try:
        pause_task(task_id)
    except Exception:
        pass
    path = os_manager._TASKS._task_path(task_id)
    if not path.exists():
        return False
    path.unlink()
    with _TASK_LOCK:
        _TASK_EXECUTIONS.pop(task_id, None)
    return True


def _iter_audit_entries() -> Iterable[dict[str, Any]]:
    logger = os_manager._AUDIT
    for path in reversed(logger._log_files()):
        if not path.exists():
            continue
        lines = path.read_text(encoding="utf-8").splitlines()
        for line_no, line in enumerate(reversed(lines), 1):
            if not line.strip():
                continue
            try:
                entry = json.loads(line)
            except Exception:
                continue
            digest = hashlib.sha1(f"{path.name}:{line_no}:{line}".encode("utf-8")).hexdigest()[:16]
            yield {
                "id": digest,
                "source_file": path.name,
                "source_line": line_no,
                **entry,
            }


def list_audit_logs(
    *,
    page: int = 1,
    page_size: int = 20,
    session_id: str | None = None,
    operation_type: str | None = None,
    risk_level: str | None = None,
    result: str | None = None,
    search: str | None = None,
) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    needle = (search or "").strip().lower()
    for entry in _iter_audit_entries():
        if session_id and entry.get("session_id") != session_id:
            continue
        if operation_type and entry.get("operation_type") != operation_type:
            continue
        if risk_level and entry.get("risk_level") != risk_level:
            continue
        if result and entry.get("result") != result:
            continue
        if needle:
            haystack = json.dumps(entry, ensure_ascii=False).lower()
            if needle not in haystack:
                continue
        items.append(entry)

    total = len(items)
    start = max(page - 1, 0) * max(page_size, 1)
    end = start + max(page_size, 1)
    return {
        "items": items[start:end],
        "total": total,
        "page": max(page, 1),
        "page_size": max(page_size, 1),
    }


def get_audit_log(log_id: str) -> dict[str, Any]:
    for entry in _iter_audit_entries():
        if entry.get("id") == log_id:
            return entry
    raise FileNotFoundError(f"Audit log '{log_id}' not found")


def export_audit_logs(fmt: str = "json", **filters: Any) -> tuple[bytes, str, str]:
    data = list_audit_logs(page=1, page_size=10_000, **filters)["items"]
    if fmt.lower() == "csv":
        buffer = io.StringIO()
        writer = csv.DictWriter(
            buffer,
            fieldnames=[
                "id",
                "timestamp",
                "session_id",
                "user_id",
                "operation_type",
                "result",
                "risk_level",
                "duration_ms",
            ],
        )
        writer.writeheader()
        for entry in data:
            writer.writerow(
                {
                    "id": entry.get("id"),
                    "timestamp": entry.get("timestamp"),
                    "session_id": entry.get("session_id"),
                    "user_id": entry.get("user_id"),
                    "operation_type": entry.get("operation_type"),
                    "result": entry.get("result"),
                    "risk_level": entry.get("risk_level"),
                    "duration_ms": entry.get("duration_ms"),
                }
            )
        return buffer.getvalue().encode("utf-8"), "text/csv", "xfusion-audit.csv"
    return (
        json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"),
        "application/json",
        "xfusion-audit.json",
    )


def list_security_rules() -> dict[str, Any]:
    config = os_manager._security_rules()
    rules = []
    for index, rule in enumerate(config.get("command_rules") or []):
        rules.append(
            {
                "id": rule.get("id") or rule.get("category") or f"rule-{index + 1}",
                "enabled": rule.get("enabled", True),
                **rule,
            }
        )
    return {
        "risk_levels": config.get("risk_levels") or {},
        "decision_map": config.get("decision_map") or {},
        "protected_paths": config.get("protected_paths") or [],
        "rules": rules,
    }


def _reload_security_engine(config: dict[str, Any]) -> None:
    os_manager._RISK_ENGINE = RiskDecisionEngine(config)


def _write_security_rules(config: dict[str, Any]) -> None:
    target = _security_rules_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        yaml.safe_dump(config, sort_keys=False, allow_unicode=False),
        encoding="utf-8",
    )
    _reload_security_engine(config)


def create_security_rule(rule: dict[str, Any]) -> dict[str, Any]:
    config = os_manager._security_rules()
    command_rules = list(config.get("command_rules") or [])
    category = str(rule.get("category") or rule.get("id") or f"custom-{len(command_rules) + 1}").strip()
    item = {
        "id": category,
        "category": category,
        "risk": str(rule.get("risk") or "medium"),
        "description": str(rule.get("description") or "Custom dashboard rule"),
        "mutating": bool(rule.get("mutating", True)),
        "enabled": bool(rule.get("enabled", True)),
        "patterns": [str(pattern) for pattern in (rule.get("patterns") or []) if str(pattern).strip()],
    }
    if not item["patterns"]:
        raise ValueError("Security rule patterns cannot be empty")
    command_rules.append(item)
    config["command_rules"] = command_rules
    _write_security_rules(config)
    return item


def update_security_rule(rule_id: str, updates: dict[str, Any]) -> dict[str, Any]:
    config = os_manager._security_rules()
    command_rules = list(config.get("command_rules") or [])
    for rule in command_rules:
        candidate_id = str(rule.get("id") or rule.get("category") or "")
        if candidate_id != rule_id and str(rule.get("category") or "") != rule_id:
            continue
        for key in ("category", "risk", "description", "mutating", "enabled"):
            if key in updates:
                rule[key] = updates[key]
        if "patterns" in updates:
            patterns = [str(pattern) for pattern in (updates.get("patterns") or []) if str(pattern).strip()]
            if not patterns:
                raise ValueError("Security rule patterns cannot be empty")
            rule["patterns"] = patterns
        if "id" not in rule:
            rule["id"] = rule.get("category") or rule_id
        _write_security_rules(config)
        return {"id": rule["id"], **rule}
    raise FileNotFoundError(f"Security rule '{rule_id}' not found")


def list_security_decisions(limit: int = 50) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []

    for key, payload in list(os_manager._DECISIONS.items()):
        items.append(
            {
                "id": hashlib.sha1(key.encode("utf-8")).hexdigest()[:16],
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(payload.get("stored_at", time.time()))),
                "status": "pending",
                "command": payload.get("command"),
                "risk_level": payload.get("risk_level"),
                "base_risk": payload.get("base_risk"),
                "action": payload.get("action"),
                "explanation": payload.get("explanation"),
                "context": payload.get("context") or {},
                "source": "live",
            }
        )

    for entry in _iter_audit_entries():
        decision = (entry.get("metadata") or {}).get("decision")
        if not decision:
            continue
        items.append(
            {
                "id": entry.get("id"),
                "timestamp": entry.get("timestamp"),
                "status": entry.get("result"),
                "command": (entry.get("input") or {}).get("command"),
                "risk_level": decision.get("risk_level"),
                "base_risk": decision.get("base_risk"),
                "action": decision.get("action"),
                "explanation": decision.get("explanation"),
                "context": decision.get("context") or {},
                "source": "audit",
                "session_id": entry.get("session_id"),
            }
        )
        if len(items) >= max(limit * 3, 150):
            break

    items.sort(key=lambda item: item.get("timestamp") or "", reverse=True)
    deduped: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in items:
        key = f"{item.get('timestamp')}|{item.get('command')}|{item.get('status')}"
        if key in seen:
            continue
        seen.add(key)
        deduped.append(item)
        if len(deduped) >= limit:
            break
    return deduped


def get_security_stats() -> dict[str, Any]:
    decisions = list_security_decisions(limit=200)
    by_risk = {"low": 0, "medium": 0, "high": 0, "fatal": 0}
    by_status = {"success": 0, "error": 0, "blocked": 0, "paused": 0, "pending": 0}
    for item in decisions:
        risk = str(item.get("risk_level") or "low")
        if risk in by_risk:
            by_risk[risk] += 1
        status = str(item.get("status") or "pending")
        if status in by_status:
            by_status[status] += 1
    rules = list_security_rules()
    return {
        "total_decisions": len(decisions),
        "pending_decisions": sum(1 for item in decisions if item.get("status") == "pending"),
        "by_risk": by_risk,
        "by_status": by_status,
        "rule_count": len(rules["rules"]),
        "protected_path_count": len(rules["protected_paths"]),
    }


def list_pending_skills() -> list[dict[str, Any]]:
    return os_manager._SKILL_QC.list_pending_skills()


def approve_skill_review(skill_id: str) -> dict[str, Any]:
    return os_manager._SKILL_QC.approve_skill(skill_id)


def reject_skill_review(skill_id: str, reason: str) -> dict[str, Any]:
    return os_manager._SKILL_QC.reject_skill(skill_id, reason or "Rejected from dashboard")


def _skill_review_detail(skill_id: str) -> dict[str, Any] | None:
    for queue in ("pending", "approved", "rejected"):
        base_dir = os_manager._SKILL_QC.base_dir / queue / skill_id
        metadata_path = base_dir / "metadata.json"
        skill_path = base_dir / "SKILL.md"
        if metadata_path.exists():
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            metadata["queue"] = queue
            metadata["content"] = skill_path.read_text(encoding="utf-8") if skill_path.exists() else ""
            metadata["path"] = str(skill_path)
            return metadata
    return None


def _installed_skill_detail(skill_name: str) -> dict[str, Any] | None:
    for root in _skill_search_roots():
        if not root.exists():
            continue
        for path in root.rglob("SKILL.md"):
            if path.parent.name != skill_name:
                continue
            content = path.read_text(encoding="utf-8")
            return {
                "skill_name": skill_name,
                "queue": "installed",
                "content": content,
                "path": str(path),
            }
    return None


def get_skill_detail(identifier: str) -> dict[str, Any]:
    review = _skill_review_detail(identifier)
    if review is not None:
        return review
    skill = _installed_skill_detail(identifier)
    if skill is not None:
        return skill
    raise FileNotFoundError(f"Skill '{identifier}' not found")


def api_server_base_url() -> str:
    proxy = os.getenv("GATEWAY_PROXY_URL", "").strip()
    if proxy:
        return proxy.rstrip("/")
    host = os.getenv("API_SERVER_HOST", "127.0.0.1").strip() or "127.0.0.1"
    if host in {"0.0.0.0", "::"}:
        host = "127.0.0.1"
    port = os.getenv("API_SERVER_PORT", "8642").strip() or "8642"
    return f"http://{host}:{port}"


def api_server_key() -> str:
    return os.getenv("API_SERVER_KEY", "").strip()
