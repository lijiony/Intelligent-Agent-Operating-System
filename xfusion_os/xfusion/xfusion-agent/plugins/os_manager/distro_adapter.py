"""Cross-distribution helpers for package and service management."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List

try:
    import distro as _distro  # type: ignore
except Exception:  # pragma: no cover
    _distro = None


PACKAGE_MANAGERS = {
    "ubuntu": "apt",
    "debian": "apt",
    "centos": "yum",
    "rhel": "yum",
    "fedora": "dnf",
    "opensuse": "zypper",
    "openeuler": "dnf",
}

SERVICE_MANAGERS = {
    "ubuntu": "systemctl",
    "debian": "systemctl",
    "centos": "systemctl",
    "rhel": "systemctl",
    "fedora": "systemctl",
    "opensuse": "systemctl",
    "openeuler": "systemctl",
}

CONFIG_PATHS = {
    "nginx": ["/etc/nginx/nginx.conf", "/etc/nginx/conf.d", "/etc/nginx/sites-enabled"],
    "apache": [
        "/etc/httpd/conf/httpd.conf",
        "/etc/apache2/apache2.conf",
        "/etc/apache2/sites-enabled",
    ],
}


class DistroAdapter:
    """Translate common administration actions across Linux distributions."""

    def __init__(self, config: dict | None = None):
        self.config = config or {}

    def detect_distribution(self) -> dict:
        distro_id = ""
        name = ""
        version = ""
        if _distro is not None:
            distro_id = (_distro.id() or "").lower()
            name = _distro.name() or ""
            version = _distro.version() or ""
        if not distro_id:
            os_release = self._read_os_release()
            distro_id = os_release.get("ID", "").lower()
            name = os_release.get("NAME", "")
            version = os_release.get("VERSION_ID", "")
        normalized = self.normalize_distribution_id(distro_id)
        return {
            "id": normalized,
            "name": name or normalized,
            "version": version,
            "package_manager": self.get_package_manager(normalized),
            "service_manager": self.get_service_manager(normalized),
        }

    def normalize_distribution_id(self, distro_id: str) -> str:
        distro_id = (distro_id or "").strip().lower()
        aliases = {
            "rocky": "rhel",
            "almalinux": "rhel",
            "ol": "rhel",
            "opensuse-leap": "opensuse",
            "opensuse-tumbleweed": "opensuse",
        }
        return aliases.get(distro_id, distro_id or "unknown")

    def get_package_manager(self, distro_id: str | None = None) -> str:
        distro_id = self.normalize_distribution_id(distro_id or self.detect_distribution()["id"])
        return PACKAGE_MANAGERS.get(distro_id, "unknown")

    def get_service_manager(self, distro_id: str | None = None) -> str:
        distro_id = self.normalize_distribution_id(distro_id or self.detect_distribution()["id"])
        return SERVICE_MANAGERS.get(distro_id, "systemctl")

    def get_install_command(self, package_name: str, distro_id: str | None = None) -> str:
        manager = self.get_package_manager(distro_id)
        if manager == "apt":
            return f"sudo apt-get update && sudo apt-get install -y {package_name}"
        if manager == "dnf":
            return f"sudo dnf install -y {package_name}"
        if manager == "yum":
            return f"sudo yum install -y {package_name}"
        if manager == "zypper":
            return f"sudo zypper --non-interactive install {package_name}"
        return f"# package manager for {distro_id or 'unknown'} is not mapped"

    def get_service_command(self, action: str, service_name: str, distro_id: str | None = None) -> str:
        manager = self.get_service_manager(distro_id)
        if manager == "systemctl":
            return f"sudo systemctl {action} {service_name}"
        return f"sudo service {service_name} {action}"

    def get_config_paths(self, service_name: str) -> List[str]:
        return list(CONFIG_PATHS.get(service_name, []))

    def _read_os_release(self) -> Dict[str, Any]:
        path = Path("/etc/os-release")
        if not path.exists():
            return {}
        parsed: Dict[str, Any] = {}
        for line in path.read_text(encoding="utf-8").splitlines():
            if "=" not in line or line.startswith("#"):
                continue
            key, value = line.split("=", 1)
            parsed[key] = value.strip().strip('"')
        return parsed
