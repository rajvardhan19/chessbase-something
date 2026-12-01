"""Runtime settings: real environment variables override the repository's gitignored .env."""

from __future__ import annotations

import os
import re
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


def setting(name: str, default: str | None = None) -> str | None:
    if name in os.environ:
        return os.environ[name]
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            match = re.match(r"^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$", line)
            if match and match.group(1) == name:
                return match.group(2)
    return default


def postgres_settings() -> dict:
    return {
        "host": setting("POSTGRES_HOST", "127.0.0.1"), "port": int(setting("POSTGRES_PORT", "5432")),
        "user": setting("POSTGRES_USER", "chess"), "password": setting("POSTGRES_PASSWORD"),
        "database": setting("POSTGRES_DB", "chess_intelligence"),
    }
