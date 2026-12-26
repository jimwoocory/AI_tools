"""Local-only SQLite backups. Never include the login password or the external Fernet key."""

import argparse
import hashlib
import json
import shutil
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from .config import Config
from .models import now

DATABASE = "workspace.db"
KEY = "workspace.key"
MANIFEST = "backup.json"


def digest(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


@contextmanager
def private_destination(path: Path):
    if path.exists() or path.is_symlink():
        raise ValueError("目标已存在。请选择一个新目录，防止覆盖已有数据。")
    path.mkdir(mode=0o700, parents=True)
    try:
        yield
    except BaseException:
        shutil.rmtree(path)
        raise


def check_data(conn: sqlite3.Connection, cipher: Fernet):
    if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("数据库完整性检查失败。")
    if conn.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("数据库关联检查失败。")
    if not conn.execute("SELECT id FROM profile WHERE id=1").fetchone():
        raise ValueError("未找到可用的个人工作区。")
    for (key,) in conn.execute("SELECT key_ciphertext FROM models WHERE key_ciphertext IS NOT NULL"):
        try:
            cipher.decrypt(key)
        except InvalidToken:
            raise ValueError("密钥不匹配。请检查原始 workspace.key 或 YUNYU_SECRET。") from None


def backup(config: Config, target: Path):
    if not config.db_file.is_file():
        raise ValueError("未找到工作区数据库，请确认数据目录或先启动一次工作台。")
    with private_destination(target):
        db = target / DATABASE
        if config.secret:
            cipher = Fernet(config.secret)
        else:
            key = (config.data / KEY).read_bytes()
            cipher = Fernet(key)
            (target / KEY).write_bytes(key)
            (target / KEY).chmod(0o600)
        with (
            closing(sqlite3.connect(config.db_file.as_uri() + "?mode=ro", uri=True)) as source,
            closing(sqlite3.connect(db)) as copy,
        ):
            source.backup(copy, pages=256)
            # Keep the snapshot self-contained, including when the original is in WAL mode.
            copy.execute("PRAGMA journal_mode=DELETE")
            check_data(copy, cipher)
        db.chmod(0o600)
        manifest = {
            "format": 1,
            "created": now(),
            "database": digest(db),
            "key": None if config.secret else digest(target / KEY),
        }
        (target / MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def restore(config: Config, source: Path, target: Path):
    manifest = json.loads((source / MANIFEST).read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or manifest.get("format") != 1 or "key" not in manifest:
        raise ValueError("不支持的备份格式。请使用命令行创建的备份目录。")
    with private_destination(target):
        data = target / DATABASE
        shutil.copyfile(source / DATABASE, data)
        data.chmod(0o600)
        if digest(data) != manifest.get("database"):
            raise ValueError("数据库校验不符，备份可能不完整。")
        if manifest["key"] is not None:
            key = target / KEY
            shutil.copyfile(source / KEY, key)
            key.chmod(0o600)
            if digest(key) != manifest["key"]:
                raise ValueError("密钥文件校验不符。")
            if config.secret:
                raise ValueError("这个备份使用本地密钥，请移除 YUNYU_SECRET 后再恢复。")
            cipher = Fernet(key.read_bytes())
        else:
            if not config.secret:
                raise ValueError("这个备份需要原工作区的 YUNYU_SECRET。")
            cipher = Fernet(config.secret)
        with closing(sqlite3.connect(data.as_uri() + "?mode=ro", uri=True)) as copy:
            check_data(copy, cipher)


def main():
    parser = argparse.ArgumentParser(description="备份或恢复个人工作区")
    parser.add_argument("target", type=Path)
    parser.add_argument("--restore-from", type=Path)
    args = parser.parse_args()
    config = Config()
    target = args.target.resolve()
    try:
        if args.restore_from:
            restore(config, args.restore_from.resolve(), target)
            print("已恢复到新目录。设置 YUNYU_DATA_DIR 后重新启动即可切换到")
        else:
            backup(config, target)
            print("备份已校验，请妥善保管。使用外部密钥时请另行保存 YUNYU_SECRET。")
        print(target)
    except (sqlite3.Error, ValueError, OSError) as exc:
        raise SystemExit(f"操作未完成：{exc}") from None


if __name__ == "__main__":
    main()
