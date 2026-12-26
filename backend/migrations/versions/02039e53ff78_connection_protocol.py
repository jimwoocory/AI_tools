"""Preserve existing Chat Completions connections when introducing native protocols."""

import sqlalchemy as sa
from alembic import op

revision = "02039e53ff78"
down_revision = "cda15dacc182"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("models", sa.Column("protocol", sa.String(), nullable=False, server_default="openai"))


def downgrade():
    with op.batch_alter_table("models") as table:
        table.drop_column("protocol")
