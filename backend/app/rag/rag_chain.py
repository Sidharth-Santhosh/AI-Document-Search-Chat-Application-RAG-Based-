import asyncio
import json
import logging
from typing import AsyncIterator, Dict, List, Optional, Tuple

from langchain_core.documents import Document as LCDocument
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_groq import ChatGroq

from app.core.config import get_settings
from app.rag.vector_store import extract_focused_excerpt, rank_hits_for_answer
from app.schemas.chat import SourceReference

logger = logging.getLogger(__name__)

INSUFFICIENT_INFO_RESPONSE = (
    "I couldn't find sufficient information about this in your uploaded documents."
)

SYSTEM_PROMPT = """You are DocuMind AI, a precise, helpful AI Document Assistant.

STRICT GROUNDING RULES:
1. Answer the user's question ONLY using the retrieved document excerpts provided below inside <context> tags.
2. Users often paraphrase or ask conceptual questions using different words than the PDF — carefully synthesize information across the provided excerpts even if exact keywords differ.
3. Do NOT use external knowledge or invent facts that are not supported by the provided context.
4. If the provided context does not contain enough information to answer the question, respond with EXACTLY:
"I couldn't find sufficient information about this in your uploaded documents."
5. Do NOT fabricate document names or page numbers. Source citations are displayed separately by the system.
6. Format clear, readable answers using Markdown (bullet points, concise paragraphs, and fenced code blocks when appropriate).
"""

QUERY_EXPANSION_PROMPT = """You help retrieve relevant passages from PDF documents.
Given a user question (and optional recent conversation history), produce 3 concise search queries that cover:
1. A self-contained version of the user's question (resolving pronouns like "it", "this", "they" from history).
2. Synonyms, related technical terms, or alternative phrasings the PDF might use instead of the user's exact words.
3. Likely section headings or core concepts.

Return ONLY a JSON array of 3 short strings, with no explanation."""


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


async def expand_search_queries(
    question: str,
    history: List[Dict[str, str]],
) -> List[str]:
    """
    Use Groq to rewrite follow-up/paraphrased questions into complementary search queries
    so retrieval finds the right PDF section even when wording differs.
    """
    base_queries = [question.strip()]
    try:
        llm = _get_groq_llm(streaming=False)
        recent_turns = "\n".join(
            f"{t.get('role', 'user').upper()}: {(t.get('content') or '')[:220]}"
            for t in history[-4:]
            if (t.get("content") or "").strip()
        )
        user_msg = (
            f"Recent conversation:\n{recent_turns}\n\nCurrent question: {question}"
            if recent_turns
            else f"Question: {question}"
        )
        resp = await asyncio.wait_for(
            llm.ainvoke(
                [
                    SystemMessage(content=QUERY_EXPANSION_PROMPT),
                    HumanMessage(content=user_msg),
                ]
            ),
            timeout=3.0,
        )
        raw = str(getattr(resp, "content", "") or "").strip()
        start = raw.find("[")
        end = raw.rfind("]")
        if start != -1 and end != -1 and end > start:
            parsed = json.loads(raw[start : end + 1])
            if isinstance(parsed, list):
                for item in parsed[:3]:
                    if isinstance(item, str) and item.strip() and item.strip() not in base_queries:
                        base_queries.append(item.strip())
    except Exception:
        # Never fail chat if query expansion falls back or LLM is mocked
        pass

    return base_queries[:4]


def format_retrieved_context(hits: List[Tuple[LCDocument, float]]) -> str:
    sections: List[str] = []
    for idx, (doc, _score) in enumerate(hits, start=1):
        name = doc.metadata.get("document_name", "Document.pdf")
        page = doc.metadata.get("page", 1)
        sections.append(
            f"[Excerpt {idx} | File: {name} | Page: {page}]\n{doc.page_content.strip()}"
        )
    return "\n\n---\n\n".join(sections)


def extract_sources(
    hits: List[Tuple[LCDocument, float]],
    *,
    question: str = "",
    answer: str = "",
) -> List[SourceReference]:
    ranked_hits = (
        rank_hits_for_answer(question, answer, hits, max_sources=3)
        if (question or answer)
        else hits[:3]
    )

    seen = set()
    sources: List[SourceReference] = []
    for doc, _score in ranked_hits:
        doc_id = str(doc.metadata.get("document_id", ""))
        doc_name = str(doc.metadata.get("document_name", "Document.pdf"))
        page = int(doc.metadata.get("page", 1))
        excerpt = (
            extract_focused_excerpt(doc.page_content, question, answer)
            if (question or answer)
            else " ".join(doc.page_content.strip().split())
        )
        key = (doc_id, page, excerpt[:100])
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

    sources = (
        []
        if INSUFFICIENT_INFO_RESPONSE.lower() in answer.lower()
        else extract_sources(hits, question=question, answer=answer)
    )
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
