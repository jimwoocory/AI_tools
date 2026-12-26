from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, defer

from . import catalog
from .config import DEMO, LOCAL
from .db import require, session
from .documents import metadata
from .gateway import DEMO_MODEL, public_model
from .models import Conversation, Document, Model, Profile, Prompt, Run, Tool, Usage, now
from .runs import detail, summarize
from .schemas import EditConversation, Favorite, PromptInput, Settings, ToolInput

router = APIRouter()


@router.get("/workspace")
def workspace(request: Request, db: Session = Depends(session)):
    profile = require(db, Profile, 1)
    tools = db.scalars(select(Tool).order_by(Tool.created.desc()))
    recent = db.scalars(
        select(Run).options(defer(Run.output), defer(Run.text)).order_by(Run.created.desc()).limit(6)
    )
    return {
        "profile": profile,
        "models": [
            DEMO_MODEL,
            *[public_model(m) for m in db.scalars(select(Model).order_by(Model.created))],
        ],
        "providers": request.app.state.config.providers,
        "tools": [*catalog.TOOLS, *[catalog.custom(row) for row in tools]],
        "prompts": list(
            db.scalars(select(Prompt).order_by(Prompt.favorite.desc(), Prompt.updated.desc()))
        ),
        "documents": [
            metadata(row) for row in db.scalars(select(Document).order_by(Document.created.desc()))
        ],
        "conversations": list(
            db.scalars(
                select(Conversation).order_by(Conversation.pinned.desc(), Conversation.updated.desc())
            )
        ),
        "recent": [summarize(row) for row in recent],
        "secured": bool(request.app.state.config.password),
    }


@router.patch("/settings")
def change_settings(payload: Settings, db: Session = Depends(session)):
    profile = require(db, Profile, 1)
    if payload.default_model and payload.default_model != DEMO:
        require(db, Model, payload.default_model)
    if payload.favorite_tools:
        for key in payload.favorite_tools:
            if key not in catalog.BUILTINS:
                require(db, Tool, key)
        payload.favorite_tools = list(dict.fromkeys(payload.favorite_tools))
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(profile, k, v)
    db.commit()
    return profile


def save_tool(payload, db, record=None):
    names = catalog.variables(payload.template)
    if "内容" not in names:
        raise HTTPException(422, "请在模板中保留 {{内容}}，用于接收输入或文档。")
    if record:
        record.version += 1
    else:
        record = Tool()
    for k, v in payload.model_dump().items():
        setattr(record, k, v)
    record.fields = [{"name": name, "options": []} for name in names if name != "内容"]
    db.add(record)
    db.commit()
    return catalog.custom(record)


@router.post("/tools")
def add_tool(payload: ToolInput, db: Session = Depends(session)):
    return save_tool(payload, db)


@router.put("/tools/{key}")
def update_tool(key: str, payload: ToolInput, db: Session = Depends(session)):
    return save_tool(payload, db, require(db, Tool, key))


@router.delete("/tools/{key}")
def remove_tool(key: str, db: Session = Depends(session)):
    db.delete(require(db, Tool, key))
    profile = require(db, Profile, 1)
    profile.favorite_tools = [x for x in profile.favorite_tools if x != key]
    db.commit()
    return {"ok": True}


@router.post("/prompts")
def add_prompt(payload: PromptInput, db: Session = Depends(session)):
    if not payload.body.strip():
        raise HTTPException(422, "请输入提示词。")
    record = Prompt(**payload.model_dump())
    db.add(record)
    db.commit()
    return record


@router.put("/prompts/{key}")
def update_prompt(key: str, payload: PromptInput, db: Session = Depends(session)):
    if not payload.body.strip():
        raise HTTPException(422, "请输入提示词。")
    row = require(db, Prompt, key)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    row.updated = now()
    db.commit()
    return row


@router.delete("/prompts/{key}")
def delete_prompt(key: str, db: Session = Depends(session)):
    db.delete(require(db, Prompt, key))
    db.commit()
    return {"ok": True}


@router.get("/conversations/{key}")
def read_conversation(key: str, db: Session = Depends(session)):
    conversation = require(db, Conversation, key)
    rows = db.scalars(select(Run).where(Run.conversation_id == key).order_by(Run.created))
    return {"conversation": conversation, "runs": [detail(row) for row in rows]}


@router.patch("/conversations/{key}")
def update_conversation(key: str, payload: EditConversation, db: Session = Depends(session)):
    row = require(db, Conversation, key)
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(row, k, v)
    db.commit()
    return row


@router.delete("/conversations/{key}")
def delete_conversation(key: str, db: Session = Depends(session)):
    if db.scalar(select(Run.id).where(Run.conversation_id == key, Run.status == "running")):
        raise HTTPException(409, "请先停止生成。")
    # A comparison consists of independent conversations. Keep the surviving answer.
    db.execute(
        update(Run)
        .where(Run.peer_id.in_(select(Run.id).where(Run.conversation_id == key)))
        .values(peer_id=None)
    )
    db.delete(require(db, Conversation, key))
    db.commit()
    return {"ok": True}


@router.get("/runs")
def history(
    q: str = Query("", max_length=150),
    scope: Literal["all", "chat", "tool", "favorite"] = "all",
    offset: int = Query(0, ge=0),
    limit: int = Query(24, ge=1, le=60),
    db: Session = Depends(session),
):
    conditions = []
    if scope == "tool":
        conditions.append(Run.tool_id.is_not(None))
    if scope == "chat":
        conditions.append(Run.conversation_id.is_not(None))
    if scope == "favorite":
        conditions.append(Run.favorite.is_(True))
    if q.strip():
        term = q.strip()
        conditions.append(
            or_(
                *(
                    col.contains(term, autoescape=True)
                    for col in (Run.text, Run.title, Run.tool_name, Run.output, Run.model_name)
                ),
                Run.conversation_id.in_(
                    select(Conversation.id).where(Conversation.title.contains(term, autoescape=True))
                ),
            )
        )
    query = (
        select(Run)
        .options(defer(Run.text), defer(Run.output))
        .where(*conditions)
        .order_by(Run.created.desc())
        .offset(offset)
        .limit(limit)
    )
    return {
        "items": [summarize(row) for row in db.scalars(query)],
        "total": db.scalar(select(func.count()).select_from(Run).where(*conditions)),
    }


@router.get("/runs/{key}")
def read_run(key: str, db: Session = Depends(session)):
    row = require(db, Run, key)
    source_deleted = bool(row.source_id and not db.scalar(select(Run.id).where(Run.id == row.source_id)))
    return {**detail(row), "usage": db.get(Usage, row.id), "source_deleted": source_deleted}


@router.patch("/runs/{key}")
def mark_run(key: str, payload: Favorite, db: Session = Depends(session)):
    row = require(db, Run, key)
    row.favorite = payload.favorite
    db.commit()
    return summarize(row)


@router.delete("/runs/{key}")
def delete_run(key: str, db: Session = Depends(session)):
    row = require(db, Run, key)
    if row.status == "running":
        raise HTTPException(409, "请先停止生成。")
    if row.conversation_id:
        raise HTTPException(409, "请从对话页面删除整段对话。")
    db.delete(row)
    db.commit()
    return {"ok": True}


def aggregate(rows):
    external = [u for u in rows if u.model_id not in (DEMO, LOCAL)]
    timings = [u.latency_ms for u in rows if u.latency_ms is not None]
    return {
        "count": len(rows),
        "external": len(external),
        "success": sum(u.status == "success" for u in rows),
        "input": sum(u.input_tokens or 0 for u in external),
        "output": sum(u.output_tokens or 0 for u in external),
        "cost": sum(u.cost or 0 for u in external),
        "unpriced": sum(u.cost is None for u in external),
        "unmetered": sum(u.input_tokens is None or u.output_tokens is None for u in external),
        "avg_ms": round(sum(timings) / len(timings)) if timings else 0,
    }


@router.get("/usage")
def usage(days: int = Query(7, ge=1, le=90), db: Session = Depends(session)):
    today = datetime.now(UTC).date()
    dates = [(today - timedelta(days=i)).isoformat() for i in reversed(range(days))]
    rows = list(
        db.scalars(select(Usage).where(Usage.created >= dates[0]).order_by(Usage.created.desc()))
    )
    daily = {day: [] for day in dates}
    models, tools = {}, {}
    for row in rows:
        daily.setdefault(row.created[:10], []).append(row)
        models.setdefault(row.model_name, []).append(row)
        tools.setdefault(row.tool_name, []).append(row)
    return {
        "total": aggregate(rows),
        "daily": [{"name": day, **aggregate(group)} for day, group in daily.items()],
        "models": [{"name": name, **aggregate(group)} for name, group in models.items()],
        "tools": [{"name": name, **aggregate(group)} for name, group in tools.items()],
    }
