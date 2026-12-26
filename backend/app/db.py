import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path
from typing import TypeVar

from alembic import command
from alembic.config import Config as AlembicConfig
from fastapi import HTTPException, Request
from sqlalchemy import URL, create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker

from .config import Config
from .models import Profile, Run, Usage

T = TypeVar("T")


@contextmanager
def exclusive_workspace(config: Config):
    """Lock a separate file for the process lifetime without blocking online backup."""
    config.data.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(config.data / "workspace.lock", timeout=0)) as lock:
        try:
            lock.execute("BEGIN EXCLUSIVE")
        except sqlite3.OperationalError as exc:
            raise RuntimeError("工作区已被占用。请关闭其他实例或改用新的 YUNYU_DATA_DIR。") from exc
        yield


def database(config: Config):
    config.data.mkdir(mode=0o700, parents=True, exist_ok=True)
    url = URL.create("sqlite", database=str(config.db_file))
    engine = create_engine(
        url, hide_parameters=True, connect_args={"check_same_thread": False, "timeout": 10}
    )

    @event.listens_for(engine, "connect")
    def on_connect(conn, _):
        with closing(conn.cursor()) as cur:
            cur.execute("PRAGMA foreign_keys=ON")
            cur.execute("PRAGMA busy_timeout=10000")
            cur.execute("PRAGMA secure_delete=ON")

    with engine.begin() as connection:
        connection.exec_driver_sql("PRAGMA journal_mode=WAL")
        migration = AlembicConfig()
        migration.set_main_option(
            "script_location", str(Path(__file__).resolve().parents[1] / "migrations")
        )
        migration.attributes["connection"] = connection
        command.upgrade(migration, "head")
    config.db_file.chmod(0o600)
    factory = sessionmaker(engine, expire_on_commit=False)
    with factory.begin() as db:
        if db.get(Profile, 1) is None:
            db.add(Profile())
        # A restart can interrupt streams. This service intentionally runs a single worker.
        for row in db.scalars(select(Run).where(Run.status == "running")):
            row.status = "error"
            row.error = "服务曾中断，请检查内容后重试。"
        for record in db.scalars(select(Usage).where(Usage.status == "running")):
            record.status = "error"
    return engine, factory


def session(request: Request):
    with request.app.state.factory() as db:
        yield db


def require(db: Session, table: type[T], key: str | int) -> T:
    obj = db.get(table, key)
    if obj is None:
        raise HTTPException(404, "这条内容不存在或已被删除。")
    return obj
