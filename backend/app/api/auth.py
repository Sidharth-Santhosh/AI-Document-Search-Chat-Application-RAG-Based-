from fastapi import APIRouter, Depends
from app.core.security import get_current_user
from app.schemas.auth import AuthenticatedUser, AuthVerifyResponse

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/verify", response_model=AuthVerifyResponse)
async def verify_auth(current_user: AuthenticatedUser = Depends(get_current_user)):
    return AuthVerifyResponse(authenticated=True, user=current_user)
