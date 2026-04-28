# XFusion OS Agent

`XFusion OS Agent` is a direct customization of the open-source `hermes-agent` project for Linux operating-system administration.

This repository keeps the underlying `hermes-agent` execution core, tool system, memory model, gateway, and API compatibility, then layers in OS-specific behavior:

- context-aware command risk assessment
- structured JSON audit logging
- distro-aware package and service handling
- resumable multi-step operations
- generated-skill quality review
- OS-management prompt and skills pack

## What changed

The main customization lives in [plugins/os_manager](plugins/os_manager):

- `risk_engine.py`
- `task_manager.py`
- `skill_quality.py`
- `explainability.py`
- `distro_adapter.py`
- `audit_logger.py`

Supporting assets:

- OS prompt: [config/os_manager_soul.md](config/os_manager_soul.md)
- OS skills: [skills/os_management](skills/os_management)
- project change summary: [docs/os_manager_design.md](docs/os_manager_design.md)
- conda environment and run guide: [docs/xfusion_environment_run_guide.md](docs/xfusion_environment_run_guide.md)

## v2 additions

The current `v2` delivery adds a dashboard-oriented operating console on top of the
`v1` OS-management backend:

- realtime system dashboard
- task operations page
- security rules and decision page
- audit search and export page
- skill review workflow in the web UI
- proxied streaming chat page
- Chinese/English i18n

## Runtime behavior

When the bundled `os_manager` plugin is enabled, the agent will:

- assess terminal command risk before execution
- block direct writes to protected system paths
- inject OS-management context into the prompt
- attach risk metadata to terminal results
- write structured audit events
- manage resumable system tasks
- queue agent-generated OS skills for review

## Commands

Canonical commands:

```bash
xfusion
xfusion chat
xfusion gateway run
```

Additional aliases exposed in packaging metadata:

```bash
xagent
xagent chat
xagent dashboard
xagent status
xfusion-agent
xfusion-acp
```

After adding a new CLI alias in `pyproject.toml`, reinstall the editable package so
the current Conda or venv environment actually gets the new binary:

```bash
python -m pip install -e ".[all]"
```

## Local validation

The current customization was validated with:

```bash
python -m pytest -q -o addopts='' tests/os_manager tests/plugins/test_os_manager_plugin.py tests/xfusion_cli/test_web_server.py
cd web && npm run lint && npm run build
```

## Notes

- Runtime-facing package names, launcher scripts, and core module filenames now use `xfusion`.
- Legacy environment variables and home directories remain readable for compatibility during migration.
- Upstream attribution remains in the license and project history for compliance.
