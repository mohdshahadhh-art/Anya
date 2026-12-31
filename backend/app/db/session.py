"""SQLAlchemy engine, SQLite pragmas, session factory, and DB helpers."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.db.base import Base

settings = get_settings()


def _ensure_sqlite_dir(database_url: str) -> None:
    prefix = "sqlite:///"
    if database_url.startswith(prefix) and database_url != "sqlite:///:memory:":
        db_path = Path(database_url[len(prefix) :])
        db_path.parent.mkdir(parents=True, exist_ok=True)


def _create_engine(database_url: str) -> Engine:
    _ensure_sqlite_dir(database_url)
    connect_args: dict[str, Any] = {}
    engine_kwargs: dict[str, Any] = {
        "pool_pre_ping": True,
        "future": True,
    }
    if database_url.startswith("sqlite:"):
        connect_args["check_same_thread"] = False
    elif settings.is_vercel:
        # Serverless functions should not hold persistent pooled connections open
        engine_kwargs["poolclass"] = NullPool

    db_engine = create_engine(
        database_url,
        connect_args=connect_args,
        **engine_kwargs,
    )

    if database_url.startswith("sqlite:"):
        @event.listens_for(db_engine, "connect")
        def _configure_sqlite(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            # Enforce FK constraints so cascading deletes & isolation hold in SQLite
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.close()

    return db_engine


engine: Engine = _create_engine(settings.resolved_database_url)

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=Session,
)


def init_db() -> None:
    """Ensure ORM metadata tables exist (schema upgrades run via Alembic)."""
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)


def check_db_connection() -> bool:
    """Run a lightweight connectivity check against the database."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return True


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
