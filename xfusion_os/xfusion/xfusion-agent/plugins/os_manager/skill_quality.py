"""Quality gates for agent-generated operating-system skills."""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import time
from pathlib import Path
from typing import Any, Dict, List


HIGH_RISK_PATTERNS = [
    (r"\brm\s+-[A-Za-z]*[rf][A-Za-z]*\b", "destructive rm command"),
    (r"\bchmod\s+777\b", "world-writable permission"),
    (r"\bdd\b.*\bif=", "raw disk copy"),
]

HARDCODED_PATH_PATTERNS = [
    (r"/home/[A-Za-z0-9._-]+", "hardcoded home path"),
    (r"/tmp/[A-Za-z0-9._-]+", "hardcoded tmp path"),
]

SENSITIVE_TOKEN_PATTERNS = [
    (r"password\s*[:=]", "password-like literal"),
    (r"secret\s*[:=]", "secret-like literal"),
    (r"api[_-]?key\s*[:=]", "API key-like literal"),
]


class SkillQualityController:
    """Audit and queue skills before broader reuse."""

    def __init__(self, skills_dir: str = "./skills", auto_approve_score: int = 80):
        self.base_dir = Path(skills_dir)
        self.pending_dir = self.base_dir / "pending"
        self.approved_dir = self.base_dir / "approved"
        self.rejected_dir = self.base_dir / "rejected"
        for path in (self.pending_dir, self.approved_dir, self.rejected_dir):
            path.mkdir(parents=True, exist_ok=True)
        self.auto_approve_score = int(auto_approve_score)

    def should_generate_skill(self, task_history: list[dict]) -> bool:
        if len(task_history) < 3:
            return False
        successes = [item for item in task_history if item.get("success") is True]
        if len(successes) < 3 or len(successes) != len(task_history):
            return False
        avg_duration = sum(float(item.get("duration_seconds") or 0.0) for item in task_history) / len(task_history)
        if avg_duration <= 5.0:
            return False
        if any(str(item.get("risk_level") or "low").lower() in {"high", "fatal"} for item in task_history):
            return False
        return True

    def auto_audit_skill(self, skill_content: str) -> dict:
        score = 100
        issues: List[Dict[str, Any]] = []
        lines = [line for line in skill_content.splitlines() if line.strip()]
        if len(lines) < 10:
            issues.append({"type": "content", "message": "Skill is too short to be reliable."})
            score -= 20
        if "if " not in skill_content and "||" not in skill_content and "error" not in skill_content.lower():
            issues.append({"type": "robustness", "message": "Skill lacks visible error handling guidance."})
            score -= 20

        for pattern, message in HIGH_RISK_PATTERNS:
            if re.search(pattern, skill_content, re.IGNORECASE):
                issues.append({"type": "security", "message": message})
                score -= 20
        for pattern, message in HARDCODED_PATH_PATTERNS:
            if re.search(pattern, skill_content):
                issues.append({"type": "portability", "message": message})
                score -= 20
        for pattern, message in SENSITIVE_TOKEN_PATTERNS:
            if re.search(pattern, skill_content, re.IGNORECASE):
                issues.append({"type": "secret", "message": message})
                score -= 20

        score = max(0, score)
        return {
            "score": score,
            "issues": issues,
            "approved": score >= self.auto_approve_score,
            "line_count": len(lines),
        }

    def submit_skill_for_approval(self, skill_name: str, skill_content: str, task_history: list[dict]) -> dict:
        skill_id = self._skill_id(skill_name, skill_content)
        audit = self.auto_audit_skill(skill_content)
        auto_generation_ready = self.should_generate_skill(task_history)
        queue = self.approved_dir if audit["approved"] and auto_generation_ready else self.pending_dir
        review_dir = queue / skill_id
        review_dir.mkdir(parents=True, exist_ok=True)
        (review_dir / "SKILL.md").write_text(skill_content, encoding="utf-8")
        metadata = {
            "skill_id": skill_id,
            "skill_name": skill_name,
            "created_at": self._now(),
            "queue": queue.name,
            "audit": audit,
            "task_history": task_history,
            "auto_generation_ready": auto_generation_ready,
        }
        (review_dir / "metadata.json").write_text(
            json.dumps(metadata, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        return metadata

    def approve_skill(self, skill_id: str):
        return self._move_review(skill_id, self.pending_dir, self.approved_dir)

    def reject_skill(self, skill_id: str, reason: str):
        review = self._move_review(skill_id, self.pending_dir, self.rejected_dir)
        metadata_path = self.rejected_dir / skill_id / "metadata.json"
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        metadata["rejection_reason"] = reason
        metadata["rejected_at"] = self._now()
        metadata_path.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
        return metadata

    def list_pending_skills(self) -> list[dict]:
        items = []
        for path in sorted(self.pending_dir.glob("*/metadata.json")):
            try:
                items.append(json.loads(path.read_text(encoding="utf-8")))
            except Exception:
                continue
        return items

    def _move_review(self, skill_id: str, source_dir: Path, target_dir: Path) -> dict:
        source = source_dir / skill_id
        if not source.exists():
            raise FileNotFoundError(f"Skill review '{skill_id}' not found")
        target = target_dir / skill_id
        if target.exists():
            shutil.rmtree(target)
        shutil.move(str(source), str(target))
        metadata_path = target / "metadata.json"
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        metadata["queue"] = target_dir.name
        metadata_path.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
        return metadata

    def _skill_id(self, skill_name: str, skill_content: str) -> str:
        digest = hashlib.sha1(skill_content.encode("utf-8")).hexdigest()[:10]
        safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "-", skill_name).strip("-") or "skill"
        return f"{safe_name}-{digest}"

    def _now(self) -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
