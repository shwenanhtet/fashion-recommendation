import os
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.dependencies.auth import ACCESS_TOKEN_COOKIE, get_current_admin, get_optional_admin
from app.models.auth_models import AdminUser, AuthResponse, LoginRequest
from app.services.auth_service import authenticate_admin, create_access_token

router = APIRouter(prefix="/api/auth", tags=["Auth"])


def _cookie_secure() -> bool:
    return os.getenv("COOKIE_SECURE", "false").lower() in ("true", "1", "yes")


def _cookie_max_age() -> int:
    return int(os.getenv("JWT_EXPIRE_HOURS", "24")) * 3600


def _cookie_samesite() -> Literal["lax", "strict", "none"]:
    value = os.getenv("COOKIE_SAMESITE", "lax").strip().lower()
    if value in ("lax", "strict", "none"):
        return value  # type: ignore[return-value]
    return "lax"


def _set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE,
        value=token,
        httponly=True,
        samesite=_cookie_samesite(),
        secure=_cookie_secure(),
        max_age=_cookie_max_age(),
        path="/",
    )


def _clear_auth_cookie(response: Response) -> None:
    response.delete_cookie(
        key=ACCESS_TOKEN_COOKIE,
        path="/",
        samesite=_cookie_samesite(),
        secure=_cookie_secure(),
    )


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, response: Response):
    user = authenticate_admin(payload.username, payload.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    token = create_access_token(user)
    _set_auth_cookie(response, token)

    return AuthResponse(
        message="Login successful",
        user=user,
        access_token=token,
        token_type="bearer",
    )


@router.post("/logout")
async def logout(response: Response):
    _clear_auth_cookie(response)
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=AdminUser)
async def get_me(current_admin: AdminUser = Depends(get_current_admin)):
    return current_admin


@router.get("/session")
async def check_session(user: AdminUser | None = Depends(get_optional_admin)):
    if not user:
        return {"authenticated": False}
    return {"authenticated": True, "user": user}
