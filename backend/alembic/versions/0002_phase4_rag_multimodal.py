"""Phase 4 RAG metadata, persisted message citations, and staged attachments.

Revision ID: 0002_phase4_rag
Revises: 0001_phase3_auth
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_phase4_rag"
down_revision: str | None = "0001_phase3_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "documents" in tables:
        doc_cols = {c["name"] for c in inspector.get_columns("documents")}
        with op.batch_alter_table("documents") as batch_op:
            if "chunk_count" not in doc_cols:
                batch_op.add_column(
                    sa.Column("chunk_count", sa.Integer(), nullable=False, server_default="0")
                )
            if "error_message" not in doc_cols:
                batch_op.add_column(
                    sa.Column("error_message", sa.String(length=500), nullable=True)
                )

    if "messages" in tables:
        msg_cols = {c["name"] for c in inspector.get_columns("messages")}
        with op.batch_alter_table("messages") as batch_op:
            if "sources_json" not in msg_cols:
                batch_op.add_column(sa.Column("sources_json", sa.Text(), nullable=True))

    if "message_attachments" in tables:
        with op.batch_alter_table("message_attachments") as batch_op:
            batch_op.alter_column(
                "message_id",
                existing_type=sa.String(length=36),
                nullable=True,
            )


def downgrade() -> None:
    with op.batch_alter_table("message_attachments") as batch_op:
        batch_op.alter_column(
            "message_id",
            existing_type=sa.String(length=36),
            nullable=False,
        )
    with op.batch_alter_table("messages") as batch_op:
        batch_op.drop_column("sources_json")
    with op.batch_alter_table("documents") as batch_op:
        batch_op.drop_column("error_message")
        batch_op.drop_column("chunk_count")
