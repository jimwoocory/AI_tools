import re
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from .config import MAX_FILE_SIZE, MAX_TEXT
from .db import require, session
from .extract import process
from .models import Document, Run
from .retrieval import retrieve
from .schemas import Draft, RetrievalInput, WordExport
from .word import WordLimit, render

router = APIRouter()
ACCEPTED = {".txt", ".md", ".csv", ".json", ".pdf", ".docx"}


def metadata(item: Document) -> dict:
    return {k: getattr(item, k) for k in ("id", "name", "chars", "size", "created", "source_id")}


def safe_name(name: str):
    name = re.sub(r'[\x00-\x1f\\/:*?"<>|]', "_", name).strip(". ")
    # Keep the type intact when shortening a name. Most filesystems limit one
    # component to 255 bytes even when the visible character count is smaller.
    ext = Path(name).suffix
    if ext.lower() not in ACCEPTED:
        ext = ""
    stem = name.removesuffix(ext)[: 140 - len(ext)]
    stem = stem.encode("utf-8")[: 240 - len(ext)].decode("utf-8", errors="ignore")
    return (stem.strip(". ") or "未命名") + ext


def save_document(db, name, text, data, source_id=None):
    if not text.strip():
        raise HTTPException(422, "未提取到可用文字。扫描件请先做 OCR 识别。")
    if len(text) > MAX_TEXT:
        raise HTTPException(422, "文档正文最多 15 万字符，请拆分后上传。")
    row = Document(
        name=name, text=text, size=len(data), chars=len(text), original=data, source_id=source_id
    )
    db.add(row)
    db.commit()
    return metadata(row)


@router.post("/documents")
def upload(file: UploadFile, db: Session = Depends(session)):
    original = (file.filename or "").strip()
    suffix = Path(original).suffix.lower()
    if suffix not in ACCEPTED:
        raise HTTPException(415, "仅支持 TXT、MD、CSV、JSON、PDF 和 DOCX 文件。")
    name = safe_name(original)
    data = file.file.read(MAX_FILE_SIZE + 1)
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(413, "单个文件不能超过 10 MB。")
    try:
        text = process(suffix, data, MAX_TEXT)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    return save_document(db, name, text, data)


@router.post("/documents/draft")
def save_draft(payload: Draft, db: Session = Depends(session)):
    name = safe_name(payload.name)
    if payload.source_id:
        require(db, Run, payload.source_id)
    if not name.lower().endswith(".md"):
        name += ".md"
    return save_document(db, name, payload.text, payload.text.encode(), payload.source_id)


@router.post("/documents/retrieve")
def search_excerpts(payload: RetrievalInput, db: Session = Depends(session)):
    if len(set(payload.file_ids)) != len(payload.file_ids) or not payload.question.strip():
        raise HTTPException(422, "请选择不同的文档并填写问题。")
    docs = [require(db, Document, fid) for fid in payload.file_ids]
    return {"items": retrieve(docs, payload.question)}


@router.get("/documents/search")
def search(
    q: str = Query(min_length=1, max_length=150),
    scope: Literal["all", "uploaded", "saved"] = "all",
    offset: int = Query(0, ge=0, le=10_000_000),
    limit: int = Query(24, ge=1, le=60),
    db: Session = Depends(session),
):
    """Literal substring search without loading file blobs or complete document bodies."""
    term = q.strip()
    if not term or "\x00" in term:
        raise HTTPException(422, "请输入搜索关键词。")
    pattern = func.lower(term)
    name_hit = func.instr(func.lower(Document.name), pattern)
    body_hit = func.instr(func.lower(Document.text), pattern)
    excerpt = case(
        (body_hit > 0, func.substr(Document.text, func.max(body_hit - 30, 1), len(term) + 80)),
        else_="",
    )
    conditions = [or_(name_hit > 0, body_hit > 0)]
    if scope == "uploaded":
        conditions.append(Document.source_id.is_(None))
    if scope == "saved":
        conditions.append(Document.source_id.is_not(None))
    rows = db.execute(
        select(Document, excerpt)
        .where(*conditions)
        .order_by((name_hit > 0).desc(), Document.created.desc())
        .offset(offset)
        .limit(limit)
    )
    return {
        "items": [{**metadata(doc), "excerpt": snippet} for doc, snippet in rows],
        "total": db.scalar(select(func.count()).select_from(Document).where(*conditions)),
    }


@router.get("/documents/{key}")
def read_document(key: str, db: Session = Depends(session)):
    row = require(db, Document, key)
    source_deleted = bool(row.source_id and not db.scalar(select(Run.id).where(Run.id == row.source_id)))
    return {**metadata(row), "text": row.text, "source_deleted": source_deleted}


def attachment(name, data, mime="application/octet-stream"):
    return Response(
        content=data,
        media_type=mime,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name, safe='')}"},
    )


@router.get("/documents/{key}/download")
def download(key: str, db: Session = Depends(session)):
    row = require(db, Document, key)
    return attachment(row.name, row.original)


@router.delete("/documents/{key}")
def remove(key: str, db: Session = Depends(session)):
    db.delete(require(db, Document, key))
    db.commit()
    return {"ok": True}


@router.post("/export/docx")
def export_word(payload: WordExport):
    try:
        data = render(payload.name, payload.text, payload.plain)
    except WordLimit as exc:
        raise HTTPException(422, str(exc)) from None
    except (ValueError, RecursionError):
        raise HTTPException(422, "无法导出 Word，请检查文字或改用 Markdown。") from None
    return attachment(
        safe_name(payload.name) + ".docx",
        data,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
