import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional, Tuple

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
_google_request_adapter = google_requests.Request()
_token_cache: Dict[str, Tuple[dict, float]] = {}
_seen_uids: set = set()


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
    Caches verified tokens briefly (<= 5 min, bounded by JWT exp) and reuses
    the HTTP adapter so Google public keys stay cached across requests.
    """
    now = time.time()
    cached = _token_cache.get(token)
    if cached and cached[1] > now:
        return cached[0]

    settings = get_settings()

    if _ensure_firebase_admin():
        decoded = firebase_auth.verify_id_token(token)
    else:
        project_id = settings.firebase_project_id.strip()
        if not project_id or project_id.startswith("your_"):
            raise RuntimeError(
                "Firebase authentication is not configured on the backend. "
                "Set FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_PROJECT_ID."
            )
        decoded = google_id_token.verify_firebase_token(
            token, _google_request_adapter, audience=project_id
        )

    exp = float(decoded.get("exp", now + 300))
    ttl_until = min(exp - 10, now + 300)
    if ttl_until > now:
        if len(_token_cache) > 512:
            _token_cache.clear()
        _token_cache[token] = (decoded, ttl_until)

    return decoded


def _upsert_user(user: AuthenticatedUser) -> None:
    db_key = (str(get_settings().db_path), user.uid)
    if db_key in _seen_uids:
        return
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
    if len(_seen_uids) > 2048:
        _seen_uids.clear()
    _seen_uids.add(db_key)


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
