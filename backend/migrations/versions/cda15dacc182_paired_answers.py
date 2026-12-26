"""Link the two independent chat answers in a comparison."""

import sqlalchemy as sa
from alembic import op

revision = "cda15dacc182"
down_revision = "50c6620cecd0"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("runs", sa.Column("peer_id", sa.String(), nullable=True))


def downgrade():
    with op.batch_alter_table("runs") as table:
        table.drop_column("peer_id")
