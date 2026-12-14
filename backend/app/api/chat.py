import json
import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse

from app.core.config import get_settings
from app.core.security import get_current_user
from app.rag.rag_chain import (
    INSUFFICIENT_INFO_RESPONSE,
    RAGConfigError,
    expand_search_queries,
    extract_sources,
    generate_rag_answer,
    stream_rag_answer,
)
from app.rag.vector_store import search_user_documents
from app.schemas.auth import AuthenticatedUser
from app.schemas.chat import (
    ChatAnswerResponse,
    ChatDetailResponse,
    ChatRenameRequest,
    ChatRequest,
    ChatSummaryResponse,
)
from app.schemas.document import DeleteResponse
from app.services.chat_service import (
    append_message,
    delete_user_chat,
    get_chat_history_turns,
    get_or_create_chat,
    get_user_chat,
    list_user_chats,
    rename_user_chat,
)
from app.services.document_service import get_completed_index_paths

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Chat"])


def _sse(payload: dict) -> str:
    return f"data: {json.dumps(payload)}\n\n"


@router.post("/api/chat")
async def chat_with_documents(
    payload: ChatRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    question = payload.message.strip()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a question.",
        )

    index_paths = get_completed_index_paths(
        current_user.uid, payload.document_ids or None
    )
    if not index_paths:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No indexed PDF documents found for your selection. Please upload a PDF first.",
        )

    settings = get_settings()
    chat_meta = get_or_create_chat(
        current_user.uid,
        chat_id=payload.chat_id,
        initial_message=question,
        document_ids=payload.document_ids,
    )
    history = get_chat_history_turns(chat_meta.id)
    append_message(chat_meta.id, role="user", content=question)

    expanded_queries = await expand_search_queries(question, history)
    hits = search_user_documents(
        question,
        index_paths,
        queries=expanded_queries,
        top_k=settings.top_k_results,
    )

    if not payload.stream:
        try:
            answer, sources = await generate_rag_answer(question, hits, history)
        except RAGConfigError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            logger.exception("Groq generation failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to generate an answer from the AI model. Please try again.",
            ) from exc

        append_message(chat_meta.id, role="assistant", content=answer, sources=sources)
        return ChatAnswerResponse(
            chat_id=chat_meta.id,
            title=chat_meta.title,
            answer=answer,
            sources=sources,
        )

    async def event_stream():
        yield _sse({"type": "meta", "chat_id": chat_meta.id, "title": chat_meta.title})
        chunks: List[str] = []

        try:
            async for event_type, text in stream_rag_answer(question, hits, history):
                if event_type == "token":
                    chunks.append(text)
                    yield _sse({"type": "token", "content": text})

            full_answer = "".join(chunks).strip() or INSUFFICIENT_INFO_RESPONSE
            sources = (
                []
                if INSUFFICIENT_INFO_RESPONSE.lower() in full_answer.lower()
                else extract_sources(hits, question=question, answer=full_answer)
            )
            append_message(
                chat_meta.id,
                role="assistant",
                content=full_answer,
                sources=sources,
            )

            serialized_sources = [s.model_dump() for s in sources]
            yield _sse({"type": "sources", "sources": serialized_sources})
            yield _sse(
                {
                    "type": "done",
                    "chat_id": chat_meta.id,
                    "title": chat_meta.title,
                    "answer": full_answer,
                    "sources": serialized_sources,
                }
            )
        except RAGConfigError as exc:
            yield _sse({"type": "error", "message": str(exc)})
        except Exception as exc:
            logger.exception("Streaming generation failed: %s", exc)
            yield _sse(
                {
                    "type": "error",
                    "message": "Failed to generate an answer from the AI model. Please check your Groq API key and try again.",
                }
            )

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/api/chats", response_model=List[ChatSummaryResponse])
async def list_chats(current_user: AuthenticatedUser = Depends(get_current_user)):
    return list_user_chats(current_user.uid)


@router.get("/api/chats/{chat_id}", response_model=ChatDetailResponse)
async def get_chat(
    chat_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return get_user_chat(current_user.uid, chat_id)


@router.patch("/api/chats/{chat_id}", response_model=ChatSummaryResponse)
async def rename_chat(
    chat_id: str,
    payload: ChatRenameRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return rename_user_chat(current_user.uid, chat_id, payload.title)


@router.delete("/api/chats/{chat_id}", response_model=DeleteResponse)
async def delete_chat(
    chat_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    delete_user_chat(current_user.uid, chat_id)
    return DeleteResponse(deleted=True, id=chat_id)
