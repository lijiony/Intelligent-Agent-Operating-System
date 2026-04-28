"""Default SOUL.md template seeded into HERMES_HOME on first run."""

from pathlib import Path


def _load_default_soul() -> str:
    prompt_path = Path(__file__).resolve().parent.parent / "config" / "os_manager_soul.md"
    if prompt_path.exists():
        return prompt_path.read_text(encoding="utf-8").strip()
    return (
        "You are XFusion OS Agent, a Linux system administration assistant built on "
        "top of the Hermes execution core. Operate carefully, prefer safe and reversible actions, "
        "explain risk when mutating the system, and use distribution-aware commands."
    )


DEFAULT_SOUL_MD = _load_default_soul()
