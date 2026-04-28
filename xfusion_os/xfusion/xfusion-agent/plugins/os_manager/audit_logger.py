"""Structured JSON audit logging for operating-system management actions."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path
from typing import Any, Dict, List


class AuditLogger:
    """Append-only JSONL audit log with simple rotation and query support."""

    def __init__(self, log_dir: str, filename: str = "audit.jsonl", max_bytes: int = 2_097_152, backup_count: int = 5):
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.log_path = self.log_dir / filename
        self.max_bytes = int(max_bytes)
        self.backup_count = max(1, int(backup_count))
        self._lock = threading.Lock()

    def log_event(
        self,
        *,
        session_id: str,
        user_id: str,
        operation_type: str,
        input_payload: Any,
        output_payload: Any,
        result: str,
        risk_level: str,
        duration_ms: float = 0.0,
        metadata: dict | None = None,
    ) -> dict:
        entry = {
            "timestamp": self._now(),
            "session_id": session_id,
            "user_id": user_id,
            "operation_type": operation_type,
            "input": input_payload,
            "output": output_payload,
            "result": result,
            "risk_level": risk_level,
            "duration_ms": round(float(duration_ms), 3),
            "metadata": metadata or {},
        }
        with self._lock:
            self._rotate_if_needed()
            with self.log_path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return entry

    def query_logs(
        self,
        *,
        session_id: str | None = None,
        operation_type: str | None = None,
        risk_level: str | None = None,
        limit: int = 50,
    ) -> List[dict]:
        entries: List[dict] = []
        for path in reversed(self._log_files()):
            if not path.exists():
                continue
            for line in reversed(path.read_text(encoding="utf-8").splitlines()):
                if not line.strip():
                    continue
                try:
                    entry = json.loads(line)
                except Exception:
                    continue
                if session_id and entry.get("session_id") != session_id:
                    continue
                if operation_type and entry.get("operation_type") != operation_type:
                    continue
                if risk_level and entry.get("risk_level") != risk_level:
                    continue
                entries.append(entry)
                if len(entries) >= limit:
                    return entries
        return entries

    def _rotate_if_needed(self) -> None:
        if self.log_path.exists() and self.log_path.stat().st_size < self.max_bytes:
            return
        if not self.log_path.exists():
            return
        for index in range(self.backup_count - 1, 0, -1):
            source = self.log_dir / f"{self.log_path.name}.{index}"
            target = self.log_dir / f"{self.log_path.name}.{index + 1}"
            if source.exists():
                if index + 1 > self.backup_count:
                    source.unlink(missing_ok=True)
                else:
                    source.replace(target)
        first_backup = self.log_dir / f"{self.log_path.name}.1"
        self.log_path.replace(first_backup)

    def _log_files(self) -> List[Path]:
        files = [self.log_path]
        files.extend(self.log_dir / f"{self.log_path.name}.{index}" for index in range(1, self.backup_count + 1))
        return [path for path in files if path.exists()]

    def _now(self) -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
