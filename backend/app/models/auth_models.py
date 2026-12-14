from typing import Optional

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1)


class AdminUser(BaseModel):
    username: str
    role: str = "admin"


class AuthResponse(BaseModel):
    message: str
    user: AdminUser
    access_token: Optional[str] = None
    token_type: str = "bearer"
