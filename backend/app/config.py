"""Configuration for a single personal workspace. Never expose secrets in API responses."""

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_TEXT = 150_000
MAX_CONTEXT = 90_000
DEMO = "demo"
LOCAL = "local"

# Hosts outside this list require an explicit, operator-controlled allowlist entry.
DEFAULT_PROVIDERS = (
    "https://api.openai.com/v1",
    "https://api.anthropic.com/v1",
    "https://api.deepseek.com",
    "https://api.deepseek.com/v1",
    "https://openrouter.ai/api/v1",
    "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "https://ark.cn-beijing.volces.com/api/v3",
    "https://generativelanguage.googleapis.com/v1beta/openai",
    "http://127.0.0.1:11434/v1",
    "http://localhost:11434/v1",
)


def items(name: str) -> tuple[str, ...]:
    return tuple(x.strip().rstrip("/") for x in os.getenv(name, "").split(",") if x.strip())


def valid_provider(base: str) -> bool:
    """Only publish configured origins which are safe to show in the browser."""
    try:
        parsed = urlsplit(base)
        if not parsed.hostname or parsed.port == 0 or len(base) > 500:
            return False
        if any(c in base for c in ("\\", "?", "#", "@")) or any(
            c.isspace() or ord(c) < 32 or ord(c) == 127 for c in base
        ):
            return False
        local = parsed.hostname in ("localhost", "127.0.0.1", "::1")
        return parsed.scheme == "https" or (local and parsed.scheme == "http")
    except ValueError:
        return False


def data_dir() -> Path:
    folder = Path(os.getenv("YUNYU_DATA_DIR") or "data").expanduser()
    return (ROOT / folder).resolve()


@dataclass(frozen=True)
class Config:
    data: Path = field(default_factory=data_dir)
    web: Path = ROOT / "frontend" / "dist"
    password: str = field(default_factory=lambda: os.getenv("YUNYU_PASSWORD", ""), repr=False)
    secret: str = field(default_factory=lambda: os.getenv("YUNYU_SECRET", ""), repr=False)
    allowed_hosts: tuple[str, ...] = field(
        default_factory=lambda: ("localhost", "127.0.0.1", *items("YUNYU_HOSTS"))
    )
    providers: tuple[str, ...] = field(
        default_factory=lambda: tuple(dict.fromkeys((*DEFAULT_PROVIDERS, *items("YUNYU_PROVIDERS"))))
    )

    @property
    def db_file(self):
        return self.data / "workspace.db"

    def cipher(self) -> Fernet:
        if self.secret:
            return Fernet(self.secret)
        path = self.data / "workspace.key"
        if not path.exists():
            with path.open("xb") as f:
                path.chmod(0o600)
                f.write(Fernet.generate_key())
        return Fernet(path.read_bytes())
