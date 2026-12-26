"""Human-readable data portability. Secrets and encryption keys are excluded by design."""

import json
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import session
from .documents import metadata, safe_name
from .gateway import public_model
from .models import Conversation, Document, Model, Profile, Prompt, Run, Tool, Usage, now

router = APIRouter()


def archive_bytes(factory):
    # Spool large archives to a private temporary file instead of growing the server heap.
    with tempfile.SpooledTemporaryFile(max_size=4 * 1024**2) as buffer:
        with factory() as db, ZipFile(buffer, "w", compression=ZIP_DEFLATED) as archive:
            db.connection().exec_driver_sql("BEGIN")
            archive.writestr("manifest.json", json.dumps({"version": 1, "exported_at": now()}))
            for table in (Profile, Prompt, Model, Conversation, Tool, Run, Usage, Document):
                with archive.open(table.__tablename__ + ".jsonl", "w") as output:
                    for row in db.scalars(select(table).execution_options(yield_per=25)):
                        if table is Model:
                            item = public_model(row)
                        elif table is Document:
                            item = metadata(row)
                        else:
                            item = jsonable_encoder(row)
                        output.write((json.dumps(item, ensure_ascii=False) + "\n").encode())
            for doc in db.scalars(select(Document).execution_options(yield_per=1)):
                archive.writestr(f"files/{doc.id}/{safe_name(doc.name)}", doc.original)
        buffer.seek(0)
        while block := buffer.read(64 * 1024):
            yield block


@router.get("/export")
def export_data(db: Session = Depends(session)):
    engine = db.get_bind()
    return StreamingResponse(
        archive_bytes(lambda: Session(engine)),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="yunyu-{now()[:10]}.zip"'},
    )
