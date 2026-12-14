import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt

from app.models.auth_models import AdminUser


def _get_jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET", "dam-capstone-dev-secret-change-in-production")
    return secret


def _get_token_expire_hours() -> int:
    return int(os.getenv("JWT_EXPIRE_HOURS", "24"))


def get_admin_username() -> str:
    return os.getenv("ADMIN_USERNAME", "fashion")


def get_admin_password() -> str:
    return os.getenv("ADMIN_PASSWORD", "fashion123")


def authenticate_admin(username: str, password: str) -> Optional[AdminUser]:
    expected_username = get_admin_username()
    expected_password = get_admin_password()

    username_valid = secrets.compare_digest(username.strip(), expected_username)
    password_valid = secrets.compare_digest(password, expected_password)

    if username_valid and password_valid:
        return AdminUser(username=expected_username, role="admin")
    return None


def create_access_token(user: AdminUser) -> str:
    expire = datetime.now(timezone.utc) + timedelta(hours=_get_token_expire_hours())
    payload: dict[str, Any] = {
        "sub": user.username,
        "role": user.role,
        "exp": expire,
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm="HS256")


def decode_access_token(token: str) -> Optional[AdminUser]:
    try:
        payload = jwt.decode(token, _get_jwt_secret(), algorithms=["HS256"])
        username = payload.get("sub")
        role = payload.get("role", "admin")
        if not username:
            return None
        return AdminUser(username=str(username), role=str(role))
    except jwt.PyJWTError:
        return None
