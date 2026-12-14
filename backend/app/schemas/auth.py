from typing import Optional
from pydantic import BaseModel


class AuthenticatedUser(BaseModel):
    uid: str
    email: Optional[str] = None
    name: Optional[str] = None


class AuthVerifyResponse(BaseModel):
    authenticated: bool
    user: AuthenticatedUser
