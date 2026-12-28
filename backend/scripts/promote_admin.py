"""Safely promote an existing registered user to admin via local CLI.

Usage (from `backend/`):
    python scripts/promote_admin.py you@example.com
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.user import User


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python scripts/promote_admin.py <email>")
        return 1

    email = sys.argv[1].strip().lower()
    with SessionLocal() as db:
        user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if user is None:
            print(f"No user found with email: {email}")
            return 1
        user.role = "admin"
        db.commit()
        print(f"Promoted {user.email} ({user.display_name}) to role='admin'.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
