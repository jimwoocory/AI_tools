"""Single-tenant storage. The database, uploads and credentials belong to one workspace."""

import secrets
from datetime import UTC, datetime

from sqlalchemy import JSON, ForeignKey, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .config import DEMO


def uid() -> str:
    return secrets.token_hex(12)


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="microseconds")


class Base(DeclarativeBase):
    pass


class Profile(Base):
    __tablename__ = "profile"
    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    name: Mapped[str] = mapped_column(default="个人空间")
    default_model: Mapped[str] = mapped_column(default=DEMO)
    temperature: Mapped[float] = mapped_column(default=0.7)
    max_tokens: Mapped[int] = mapped_column(default=2048)
    system_prompt: Mapped[str] = mapped_column(default="")
    daily_limit: Mapped[int] = mapped_column(default=0)
    favorite_tools: Mapped[list[str]] = mapped_column(JSON, default=list)


class Model(Base):
    __tablename__ = "models"
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    name: Mapped[str]
    api_base: Mapped[str]
    protocol: Mapped[str] = mapped_column(default="openai", server_default="openai")
    model: Mapped[str]
    key_ciphertext: Mapped[bytes | None]
    price_input: Mapped[float | None]
    price_output: Mapped[float | None]
    send_usage: Mapped[bool] = mapped_column(default=True)
    created: Mapped[str] = mapped_column(default=now)


class Tool(Base):
    __tablename__ = "tools"
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    name: Mapped[str]
    description: Mapped[str]
    template: Mapped[str] = mapped_column(Text)
    fields: Mapped[list[dict]] = mapped_column(JSON, default=list)
    version: Mapped[int] = mapped_column(default=1)
    created: Mapped[str] = mapped_column(default=now)


class Prompt(Base):
    __tablename__ = "prompts"
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    title: Mapped[str]
    category: Mapped[str]
    body: Mapped[str] = mapped_column(Text)
    favorite: Mapped[bool] = mapped_column(default=False)
    updated: Mapped[str] = mapped_column(default=now)


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    name: Mapped[str]
    size: Mapped[int]
    chars: Mapped[int]
    text: Mapped[str] = mapped_column(Text, deferred=True)
    original: Mapped[bytes] = mapped_column(deferred=True)
    source_id: Mapped[str | None]
    created: Mapped[str] = mapped_column(default=now, index=True)


class Conversation(Base):
    __tablename__ = "conversations"
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    title: Mapped[str]
    pinned: Mapped[bool] = mapped_column(default=False)
    updated: Mapped[str] = mapped_column(default=now, index=True)


class Run(Base):
    """One immutable input/output pair. Regenerating appends a new run, preserving provenance."""

    __tablename__ = "runs"
    id: Mapped[str] = mapped_column(primary_key=True)
    conversation_id: Mapped[str | None] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    tool_id: Mapped[str | None] = mapped_column(index=True)
    tool_name: Mapped[str]
    tool_version: Mapped[int | None]
    title: Mapped[str]
    text: Mapped[str] = mapped_column(Text)
    params: Mapped[dict] = mapped_column(JSON)
    attachments: Mapped[list[dict]] = mapped_column(JSON)
    source_id: Mapped[str | None]
    replaces_id: Mapped[str | None]
    peer_id: Mapped[str | None]
    model_id: Mapped[str]
    model_name: Mapped[str]
    status: Mapped[str] = mapped_column(default="running")
    output: Mapped[str] = mapped_column(Text, default="")
    error: Mapped[str] = mapped_column(default="")
    favorite: Mapped[bool] = mapped_column(default=False)
    created: Mapped[str] = mapped_column(default=now, index=True)


class Usage(Base):
    """Content-free accounting. Deleting conversations must not reset the daily limit."""

    __tablename__ = "usage"
    id: Mapped[str] = mapped_column(primary_key=True)
    model_id: Mapped[str] = mapped_column(index=True)
    model_name: Mapped[str]
    tool_name: Mapped[str]
    created: Mapped[str] = mapped_column(index=True)
    status: Mapped[str] = mapped_column(default="running")
    latency_ms: Mapped[int | None]
    input_tokens: Mapped[int | None]
    output_tokens: Mapped[int | None]
    cost: Mapped[float | None]
