import logging
from typing import AsyncIterator, Dict, List, Tuple

from langchain_core.documents import Document as LCDocument
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_groq import ChatGroq

from app.core.config import get_settings
from app.schemas.chat import SourceReference

logger = logging.getLogger(__name__)

INSUFFICIENT_INFO_RESPONSE = (
    "I couldn't find sufficient information about this in your uploaded documents."
)

SYSTEM_PROMPT = """You are DocuMind AI, a precise, helpful AI Document Assistant.

STRICT GROUNDING RULES:
1. Answer the user's question ONLY using the retrieved document excerpts provided below inside <context> tags.
2. Do NOT use external knowledge or invent facts that are not supported by the provided context.
3. If the provided context does not contain enough information to answer the question, respond with EXACTLY:
"I couldn't find sufficient information about this in your uploaded documents."
4. Do NOT fabricate document names or page numbers. Source citations are displayed separately by the system.
5. Format clear, readable answers using Markdown (bullet points, concise paragraphs, and fenced code blocks when appropriate).
"""


class RAGConfigError(Exception):
    """Raised when required LLM configuration (such as GROQ_API_KEY) is missing."""


def _get_groq_llm(streaming: bool = False) -> ChatGroq:
    settings = get_settings()
    api_key = settings.groq_api_key.strip()
    if not api_key or api_key.startswith("your_"):
        raise RAGConfigError(
            "GROQ_API_KEY is not configured on the backend. Add a valid key to backend/.env."
        )

    return ChatGroq(
        groq_api_key=api_key,
        model_name=settings.groq_model,
        temperature=0.2,
        streaming=streaming,
    )


def format_retrieved_context(hits: List[Tuple[LCDocument, float]]) -> str:
    sections: List[str] = []
    for idx, (doc, _score) in enumerate(hits, start=1):
        name = doc.metadata.get("document_name", "Document.pdf")
        page = doc.metadata.get("page", 1)
        sections.append(
            f"[Excerpt {idx} | File: {name} | Page: {page}]\n{doc.page_content.strip()}"
        )
    return "\n\n---\n\n".join(sections)


def extract_sources(hits: List[Tuple[LCDocument, float]]) -> List[SourceReference]:
    seen = set()
    sources: List[SourceReference] = []
    for doc, _score in hits:
        doc_id = str(doc.metadata.get("document_id", ""))
        doc_name = str(doc.metadata.get("document_name", "Document.pdf"))
        page = int(doc.metadata.get("page", 1))
        excerpt = " ".join(doc.page_content.strip().split())
        key = (doc_id, page, excerpt[:120])
        if key not in seen:
            seen.add(key)
            sources.append(
                SourceReference(
                    document_id=doc_id,
                    document_name=doc_name,
                    page=page,
                    excerpt=excerpt,
                )
            )
    return sources


def _build_messages(
    question: str,
    context_text: str,
    history: List[Dict[str, str]],
) -> List[BaseMessage]:
    messages: List[BaseMessage] = [
        SystemMessage(content=f"{SYSTEM_PROMPT}\n\n<context>\n{context_text}\n</context>")
    ]

    # Include recent conversation turns for natural follow-up context
    for turn in history[-8:]:
        role = turn.get("role")
        content = (turn.get("content") or "").strip()
        if not content:
            continue
        if role == "user":
            messages.append(HumanMessage(content=content))
        elif role == "assistant":
            messages.append(AIMessage(content=content))

    messages.append(HumanMessage(content=question))
    return messages


async def generate_rag_answer(
    question: str,
    hits: List[Tuple[LCDocument, float]],
    history: List[Dict[str, str]],
) -> Tuple[str, List[SourceReference]]:
    if not hits:
        return INSUFFICIENT_INFO_RESPONSE, []

    llm = _get_groq_llm(streaming=False)
    context_text = format_retrieved_context(hits)
    messages = _build_messages(question, context_text, history)

    response = await llm.ainvoke(messages)
    answer = str(response.content or "").strip()

    if not answer:
        answer = INSUFFICIENT_INFO_RESPONSE

    sources = [] if INSUFFICIENT_INFO_RESPONSE.lower() in answer.lower() else extract_sources(hits)
    return answer, sources


async def stream_rag_answer(
    question: str,
    hits: List[Tuple[LCDocument, float]],
    history: List[Dict[str, str]],
) -> AsyncIterator[Tuple[str, str]]:
    """
    Yield ("token", text_chunk) events from Groq, then nothing else.
    Caller emits sources once streaming completes.
    """
    if not hits:
        yield ("token", INSUFFICIENT_INFO_RESPONSE)
        return

    llm = _get_groq_llm(streaming=True)
    context_text = format_retrieved_context(hits)
    messages = _build_messages(question, context_text, history)

    async for chunk in llm.astream(messages):
        text = getattr(chunk, "content", "")
        if text:
            yield ("token", str(text))
