from typing import Optional

from fastapi import Cookie, Depends, HTTPException, status

from app.models.auth_models import AdminUser
from app.services.auth_service import decode_access_token

ACCESS_TOKEN_COOKIE = "access_token"


def get_token_from_cookie(access_token: Optional[str] = Cookie(None, alias=ACCESS_TOKEN_COOKIE)) -> Optional[str]:
    return access_token


async def get_current_admin(token: Optional[str] = Depends(get_token_from_cookie)) -> AdminUser:
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    user = decode_access_token(token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )

    return user


async def get_optional_admin(token: Optional[str] = Depends(get_token_from_cookie)) -> Optional[AdminUser]:
    if not token:
        return None
    return decode_access_token(token)
