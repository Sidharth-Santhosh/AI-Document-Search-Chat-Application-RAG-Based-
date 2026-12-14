import json
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import HTTPException, status

from app.core.database import get_db
from app.schemas.chat import (
    ChatDetailResponse,
    ChatMessageSchema,
    ChatSummaryResponse,
    SourceReference,
)


def _derive_title(first_message: str) -> str:
    cleaned = " ".join(first_message.strip().split())
    if len(cleaned) <= 48:
        return cleaned or "New Conversation"
    return f"{cleaned[:45].rstrip()}..."


def list_user_chats(user_id: str) -> List[ChatSummaryResponse]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, title, document_ids, created_at, updated_at
            FROM chats
            WHERE user_id = ?
            ORDER BY updated_at DESC
            """,
            (user_id,),
        ).fetchall()

    return [
        ChatSummaryResponse(
            id=r["id"],
            title=r["title"],
            document_ids=json.loads(r["document_ids"] or "[]"),
            created_at=r["created_at"],
            updated_at=r["updated_at"],
        )
        for r in rows
    ]


def get_user_chat(user_id: str, chat_id: str) -> ChatDetailResponse:
    with get_db() as conn:
        chat_row = conn.execute(
            """
            SELECT id, title, document_ids, created_at, updated_at
            FROM chats
            WHERE id = ? AND user_id = ?
            """,
            (chat_id, user_id),
        ).fetchone()

        if not chat_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )

        msg_rows = conn.execute(
            """
            SELECT id, role, content, sources, created_at
            FROM messages
            WHERE chat_id = ?
            ORDER BY created_at ASC
            """,
            (chat_id,),
        ).fetchall()

    messages = [
        ChatMessageSchema(
            id=m["id"],
            role=m["role"],
            content=m["content"],
            sources=[SourceReference(**s) for s in json.loads(m["sources"] or "[]")],
            created_at=m["created_at"],
        )
        for m in msg_rows
    ]

    return ChatDetailResponse(
        id=chat_row["id"],
        title=chat_row["title"],
        document_ids=json.loads(chat_row["document_ids"] or "[]"),
        created_at=chat_row["created_at"],
        updated_at=chat_row["updated_at"],
        messages=messages,
    )


def get_or_create_chat(
    user_id: str,
    *,
    chat_id: Optional[str],
    initial_message: str,
    document_ids: List[str],
) -> ChatSummaryResponse:
    now = datetime.now(timezone.utc).isoformat()

    if chat_id:
        with get_db() as conn:
            row = conn.execute(
                """
                SELECT id, title, document_ids, created_at, updated_at
                FROM chats
                WHERE id = ? AND user_id = ?
                """,
                (chat_id, user_id),
            ).fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Conversation not found.",
                )
            conn.execute(
                """
                UPDATE chats
                SET document_ids = ?, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                (json.dumps(document_ids), now, chat_id, user_id),
            )
            return ChatSummaryResponse(
                id=row["id"],
                title=row["title"],
                document_ids=document_ids,
                created_at=row["created_at"],
                updated_at=now,
            )

    new_id = str(uuid.uuid4())
    title = _derive_title(initial_message)
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO chats (id, user_id, title, document_ids, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (new_id, user_id, title, json.dumps(document_ids), now, now),
        )

    return ChatSummaryResponse(
        id=new_id,
        title=title,
        document_ids=document_ids,
        created_at=now,
        updated_at=now,
    )


def get_chat_history_turns(chat_id: str) -> List[Dict[str, str]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT role, content
            FROM messages
            WHERE chat_id = ?
            ORDER BY created_at ASC
            """,
            (chat_id,),
        ).fetchall()
    return [{"role": r["role"], "content": r["content"]} for r in rows]


def append_message(
    chat_id: str,
    *,
    role: str,
    content: str,
    sources: Optional[List[SourceReference]] = None,
) -> str:
    msg_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    serialized_sources = json.dumps([s.model_dump() for s in (sources or [])])

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO messages (id, chat_id, role, content, sources, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (msg_id, chat_id, role, content, serialized_sources, now),
        )
        conn.execute(
            "UPDATE chats SET updated_at = ? WHERE id = ?",
            (now, chat_id),
        )
    return msg_id


def rename_user_chat(user_id: str, chat_id: str, title: str) -> ChatSummaryResponse:
    cleaned = title.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Conversation title cannot be empty.",
        )

    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cur = conn.execute(
            """
            UPDATE chats
            SET title = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (cleaned, now, chat_id, user_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
        row = conn.execute(
            "SELECT id, title, document_ids, created_at, updated_at FROM chats WHERE id = ?",
            (chat_id,),
        ).fetchone()

    return ChatSummaryResponse(
        id=row["id"],
        title=row["title"],
        document_ids=json.loads(row["document_ids"] or "[]"),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def delete_user_chat(user_id: str, chat_id: str) -> None:
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM chats WHERE id = ? AND user_id = ?",
            (chat_id, user_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
