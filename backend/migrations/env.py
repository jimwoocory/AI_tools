from alembic import context
from sqlalchemy import URL, create_engine

from app.config import Config
from app.models import Base


def run(connection):
    context.configure(connection=connection, target_metadata=Base.metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


provided = context.config.attributes.get("connection")
if provided is not None:
    run(provided)
else:
    config = Config()
    config.data.mkdir(mode=0o700, exist_ok=True, parents=True)
    with create_engine(URL.create("sqlite", database=str(config.db_file))).begin() as conn:
        run(conn)
