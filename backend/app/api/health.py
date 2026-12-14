from fastapi import APIRouter
from app.core.config import get_settings
from app.core.security import is_firebase_auth_configured

router = APIRouter(tags=["Health"])


@router.get("/api/health")
async def health_check():
    settings = get_settings()
    groq_ok = bool(settings.groq_api_key.strip() and not settings.groq_api_key.startswith("your_"))
    return {
        "status": "ok",
        "environment": settings.app_env,
        "groq_configured": groq_ok,
        "firebase_configured": is_firebase_auth_configured(),
        "embedding_model": settings.embedding_model,
    }
