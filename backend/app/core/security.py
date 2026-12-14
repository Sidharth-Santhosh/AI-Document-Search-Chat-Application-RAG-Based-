import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import firebase_admin
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.auth import AuthenticatedUser

logger = logging.getLogger(__name__)
bearer_scheme = HTTPBearer(auto_error=False)

_firebase_initialized = False


def _ensure_firebase_admin() -> bool:
    """Initialize Firebase Admin SDK if service account credentials are provided."""
    global _firebase_initialized
    if _firebase_initialized or firebase_admin._apps:
        _firebase_initialized = True
        return True

    settings = get_settings()

    if settings.firebase_service_account_json.strip():
        try:
            service_info = json.loads(settings.firebase_service_account_json)
            cred = credentials.Certificate(service_info)
            firebase_admin.initialize_app(cred)
            _firebase_initialized = True
            return True
        except Exception as exc:
            logger.error("Failed to initialize Firebase Admin from JSON string: %s", exc)
            return False

    if settings.firebase_service_account_path.strip():
        sa_path = Path(settings.firebase_service_account_path)
        if sa_path.exists():
            try:
                cred = credentials.Certificate(str(sa_path))
                firebase_admin.initialize_app(cred)
                _firebase_initialized = True
                return True
            except Exception as exc:
                logger.error("Failed to initialize Firebase Admin from file: %s", exc)
                return False

    return False


def is_firebase_auth_configured() -> bool:
    settings = get_settings()
    return bool(
        _ensure_firebase_admin()
        or (
            settings.firebase_project_id.strip()
            and not settings.firebase_project_id.startswith("your_")
        )
    )


def verify_firebase_id_token(token: str) -> dict:
    """
    Cryptographically verify a Firebase ID token.
    Uses Firebase Admin SDK when service account credentials exist, or verifies
    against Google's public certificates when FIREBASE_PROJECT_ID is configured.
    """
    settings = get_settings()

    if _ensure_firebase_admin():
        return firebase_auth.verify_id_token(token)

    project_id = settings.firebase_project_id.strip()
    if project_id and not project_id.startswith("your_"):
        request_adapter = google_requests.Request()
        return google_id_token.verify_firebase_token(
            token, request_adapter, audience=project_id
        )

    raise RuntimeError(
        "Firebase authentication is not configured on the backend. "
        "Set FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_PROJECT_ID."
    )


def _upsert_user(user: AuthenticatedUser) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO users (id, email, name, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                email = COALESCE(excluded.email, users.email),
                name = COALESCE(excluded.name, users.name)
            """,
            (user.uid, user.email, user.name, now),
        )


async def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> AuthenticatedUser:
    """FastAPI dependency enforcing valid Firebase Bearer token authentication."""
    if creds is None or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )

    try:
        decoded = verify_firebase_id_token(creds.credentials)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token. Please sign in again.",
        )

    uid = decoded.get("uid") or decoded.get("user_id") or decoded.get("sub")
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing user identity.",
        )

    user = AuthenticatedUser(
        uid=uid,
        email=decoded.get("email"),
        name=decoded.get("name"),
    )
    _upsert_user(user)
    return user
