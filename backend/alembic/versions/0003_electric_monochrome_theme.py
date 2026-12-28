"""Update user_settings.theme default to electric/monochrome themes.

Revision ID: 0003_themes
Revises: 0002_phase4_rag
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_themes"
down_revision: str | None = "0002_phase4_rag"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "user_settings" in inspector.get_table_names():
        op.execute(
            sa.text(
                "UPDATE user_settings SET theme = 'electric' "
                "WHERE theme NOT IN ('electric', 'monochrome')"
            )
        )
        with op.batch_alter_table("user_settings") as batch_op:
            batch_op.alter_column(
                "theme",
                existing_type=sa.String(length=16),
                nullable=False,
                server_default="electric",
            )


def downgrade() -> None:
    with op.batch_alter_table("user_settings") as batch_op:
        batch_op.alter_column(
            "theme",
            existing_type=sa.String(length=16),
            nullable=False,
            server_default="dark",
        )
