"""Persistent state manager for multi-step operating-system tasks."""

from __future__ import annotations

import json
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List


TASK_PENDING = "PENDING"
TASK_RUNNING = "RUNNING"
TASK_COMPLETED = "COMPLETED"
TASK_FAILED = "FAILED"
TASK_PAUSED = "PAUSED"

STEP_PENDING = "PENDING"
STEP_RUNNING = "RUNNING"
STEP_COMPLETED = "COMPLETED"
STEP_FAILED = "FAILED"
STEP_SKIPPED = "SKIPPED"


TASK_TEMPLATES: Dict[str, List[Dict[str, Any]]] = {
    "clean_disk_space": [
        {
            "id": "inspect-disk",
            "name": "Inspect disk usage",
            "description": "Review filesystem usage and large directories.",
            "command": "df -h && du -sh /var/log /tmp /var/tmp 2>/dev/null",
            "operation_type": "disk_usage",
        },
        {
            "id": "inspect-journal",
            "name": "Inspect journal size",
            "description": "Check whether journal logs dominate disk usage.",
            "command": "journalctl --disk-usage 2>/dev/null || true",
            "operation_type": "log_analysis",
        },
        {
            "id": "clean-package-cache",
            "name": "Clean package cache",
            "description": "Remove package manager cache using distro-aware command.",
            "command": "if command -v apt-get >/dev/null 2>&1; then sudo apt-get clean; elif command -v dnf >/dev/null 2>&1; then sudo dnf clean all; elif command -v yum >/dev/null 2>&1; then sudo yum clean all; fi",
            "operation_type": "package_management",
        },
        {
            "id": "vacuum-journal",
            "name": "Vacuum journal logs",
            "description": "Shrink systemd journal if available.",
            "command": "sudo journalctl --vacuum-time=7d 2>/dev/null || true",
            "operation_type": "log_analysis",
        },
        {
            "id": "report-disk",
            "name": "Report final disk usage",
            "description": "Show final disk state after cleanup.",
            "command": "df -h",
            "operation_type": "disk_usage",
        },
    ],
    "deploy_nginx": [
        {
            "id": "install-nginx",
            "name": "Install nginx",
            "description": "Install nginx using the host package manager.",
            "command": "if command -v apt-get >/dev/null 2>&1; then sudo apt-get update && sudo apt-get install -y nginx; elif command -v dnf >/dev/null 2>&1; then sudo dnf install -y nginx; elif command -v yum >/dev/null 2>&1; then sudo yum install -y nginx; elif command -v zypper >/dev/null 2>&1; then sudo zypper --non-interactive install nginx; fi",
            "operation_type": "package_management",
        },
        {
            "id": "enable-nginx",
            "name": "Enable nginx",
            "description": "Enable nginx to start at boot.",
            "command": "sudo systemctl enable nginx",
            "operation_type": "service_start",
        },
        {
            "id": "start-nginx",
            "name": "Start nginx",
            "description": "Start nginx service.",
            "command": "sudo systemctl start nginx",
            "operation_type": "service_start",
        },
        {
            "id": "verify-nginx",
            "name": "Verify nginx",
            "description": "Check service health and local HTTP response.",
            "command": "systemctl status nginx --no-pager --lines=20 && curl -I http://127.0.0.1 2>/dev/null || true",
            "operation_type": "service_start",
        },
    ],
    "system_health_check": [
        {
            "id": "host-basics",
            "name": "Host basics",
            "description": "Collect hostname, kernel, uptime, and load.",
            "command": "hostnamectl 2>/dev/null || hostname && uptime",
            "operation_type": "system_query",
        },
        {
            "id": "disk-check",
            "name": "Disk check",
            "description": "Check filesystem usage.",
            "command": "df -h",
            "operation_type": "disk_usage",
        },
        {
            "id": "memory-check",
            "name": "Memory check",
            "description": "Check memory and swap pressure.",
            "command": "free -h",
            "operation_type": "system_query",
        },
        {
            "id": "service-failures",
            "name": "Service failures",
            "description": "Inspect failed systemd units.",
            "command": "systemctl --failed --no-pager 2>/dev/null || true",
            "operation_type": "service_query",
        },
    ],
    "security_audit": [
        {
            "id": "account-audit",
            "name": "Account audit",
            "description": "Review users with interactive shells.",
            "command": "getent passwd | awk -F: '$7 !~ /(nologin|false)$/ {print $1\":\"$7}'",
            "operation_type": "user_query",
        },
        {
            "id": "sudo-audit",
            "name": "Sudo audit",
            "description": "Review sudo-capable accounts.",
            "command": "getent group sudo 2>/dev/null || getent group wheel 2>/dev/null || true",
            "operation_type": "user_query",
        },
        {
            "id": "ssh-audit",
            "name": "SSH audit",
            "description": "Check SSH daemon configuration and status.",
            "command": "systemctl status sshd --no-pager 2>/dev/null || systemctl status ssh --no-pager 2>/dev/null || true",
            "operation_type": "service_query",
        },
        {
            "id": "open-ports",
            "name": "Open ports",
            "description": "Inspect listening ports.",
            "command": "ss -tulpn",
            "operation_type": "network_query",
        },
    ],
}


class ContinuousTaskManager:
    """Persistent task state with resumable execution."""

    def __init__(self, tasks_dir: str = "./tasks", max_retries: int = 2):
        self.tasks_dir = Path(tasks_dir)
        self.tasks_dir.mkdir(parents=True, exist_ok=True)
        self.max_retries = max(0, int(max_retries))

    def create_task(self, task_name: str, steps: list[dict]) -> str:
        task_id = uuid.uuid4().hex[:12]
        task = {
            "task_id": task_id,
            "task_name": task_name,
            "status": TASK_PENDING,
            "created_at": self._now(),
            "updated_at": self._now(),
            "max_retries": self.max_retries,
            "steps": [self._normalize_step(index, step) for index, step in enumerate(steps)],
        }
        self._save_task(task)
        return task_id

    def create_task_from_template(self, template_name: str) -> dict:
        if template_name not in TASK_TEMPLATES:
            raise ValueError(f"Unknown template '{template_name}'")
        task_id = self.create_task(template_name, TASK_TEMPLATES[template_name])
        return self._load_task(task_id)

    def run_task(self, task_id: str, executor: object) -> dict:
        task = self._load_task(task_id)
        task["status"] = TASK_RUNNING
        self._save_task(task)

        try:
            for step in task["steps"]:
                if step["status"] == STEP_COMPLETED:
                    continue
                if step["status"] == STEP_SKIPPED:
                    continue
                step["status"] = STEP_RUNNING
                step["started_at"] = self._now()
                self._save_task(task)
                result = self._invoke_executor(executor, step)
                if not result.get("success", True):
                    step["retries"] += 1
                    step["status"] = STEP_FAILED
                    step["error"] = result.get("error") or "step failed"
                    step["result"] = result
                    self._save_task(task)
                    if step["retries"] > task["max_retries"]:
                        task["status"] = TASK_FAILED
                        self._save_task(task)
                        return task
                    task["status"] = TASK_PAUSED
                    self._save_task(task)
                    return task
                step["status"] = STEP_COMPLETED
                step["error"] = ""
                step["completed_at"] = self._now()
                step["result"] = result
                self._save_task(task)
        except KeyboardInterrupt:
            task["status"] = TASK_PAUSED
            self._save_task(task)
            return task

        task["status"] = TASK_COMPLETED
        self._save_task(task)
        return task

    def get_task_progress(self, task_id: str) -> dict:
        task = self._load_task(task_id)
        steps = task.get("steps") or []
        total = len(steps)
        completed = sum(1 for step in steps if step["status"] == STEP_COMPLETED)
        failed = sum(1 for step in steps if step["status"] == STEP_FAILED)
        running = sum(1 for step in steps if step["status"] == STEP_RUNNING)
        return {
            "task_id": task_id,
            "task_name": task.get("task_name"),
            "status": task.get("status"),
            "total_steps": total,
            "completed_steps": completed,
            "failed_steps": failed,
            "running_steps": running,
            "progress_percent": 0 if total == 0 else round((completed / total) * 100, 2),
            "steps": steps,
        }

    def list_tasks(self) -> list[dict]:
        tasks = []
        for path in sorted(self.tasks_dir.glob("*.json")):
            try:
                tasks.append(json.loads(path.read_text(encoding="utf-8")))
            except Exception:
                continue
        return sorted(tasks, key=lambda task: task.get("updated_at", ""), reverse=True)

    def _invoke_executor(self, executor: object, step: dict) -> dict:
        if hasattr(executor, "execute_step"):
            result = executor.execute_step(step)
        elif callable(executor):
            result = executor(step)
        else:
            raise TypeError("executor must be callable or expose execute_step(step)")
        if isinstance(result, dict):
            return result
        return {"success": True, "result": result}

    def _task_path(self, task_id: str) -> Path:
        return self.tasks_dir / f"{task_id}.json"

    def _load_task(self, task_id: str) -> dict:
        path = self._task_path(task_id)
        if not path.exists():
            raise FileNotFoundError(f"Task '{task_id}' not found")
        return json.loads(path.read_text(encoding="utf-8"))

    def _save_task(self, task: dict) -> None:
        task["updated_at"] = self._now()
        path = self._task_path(task["task_id"])
        tmp_path = path.with_suffix(".json.tmp")
        tmp_path.write_text(
            json.dumps(task, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        tmp_path.replace(path)

    def _normalize_step(self, index: int, step: dict) -> dict:
        return {
            "id": step.get("id") or f"step-{index + 1}",
            "name": step.get("name") or step.get("id") or f"Step {index + 1}",
            "description": step.get("description") or "",
            "command": step.get("command") or "",
            "operation_type": step.get("operation_type") or "generic",
            "status": step.get("status") or STEP_PENDING,
            "retries": int(step.get("retries") or 0),
            "result": step.get("result") or {},
            "error": step.get("error") or "",
        }

    def _now(self) -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
