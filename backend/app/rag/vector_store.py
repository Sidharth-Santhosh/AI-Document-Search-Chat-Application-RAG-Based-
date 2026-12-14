import math
import os
import re
import shutil
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Tuple

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")
os.environ.setdefault("OMP_NUM_THREADS", "1")

import numpy as np
from langchain_community.vectorstores import FAISS
from langchain_core.documents import Document as LCDocument
from langchain_core.embeddings import Embeddings
from sentence_transformers import SentenceTransformer
import faiss  # noqa: F401 - Load after torch/sentence_transformers to avoid Windows DLL init conflict

from app.core.config import get_settings

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "had", "has", "have", "how", "i", "in", "is", "it", "its",
    "me", "my", "of", "on", "or", "our", "tell", "that", "the", "their",
    "them", "there", "these", "they", "this", "to", "us", "was", "we", "were",
    "what", "when", "where", "which", "who", "why", "will", "with", "you", "your",
}


class LocalSentenceTransformerEmbeddings(Embeddings):
    """Lightweight LangChain Embeddings wrapper around SentenceTransformer."""

    def __init__(self, model_name: str):
        try:
            self.model = SentenceTransformer(model_name, local_files_only=True)
        except Exception:
            self.model = SentenceTransformer(model_name)

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        vectors = self.model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
        return vectors.tolist()

    def embed_query(self, text: str) -> List[float]:
        vector = self.model.encode(text, normalize_embeddings=True, show_progress_bar=False)
        return vector.tolist()


@lru_cache(maxsize=1)
def get_embedding_model() -> LocalSentenceTransformerEmbeddings:
    settings = get_settings()
    return LocalSentenceTransformerEmbeddings(settings.embedding_model)


_FAISS_CACHE: Dict[str, Tuple[float, FAISS]] = {}


def _load_cached_faiss(index_dir: Path, embeddings: Embeddings) -> Optional[FAISS]:
    faiss_file = index_dir / "index.faiss"
    if not faiss_file.exists():
        return None
    key = str(index_dir)
    mtime = faiss_file.stat().st_mtime
    cached = _FAISS_CACHE.get(key)
    if cached and cached[0] == mtime:
        return cached[1]
    store = FAISS.load_local(
        key,
        embeddings,
        allow_dangerous_deserialization=True,
    )
    if len(_FAISS_CACHE) > 64:
        _FAISS_CACHE.clear()
    _FAISS_CACHE[key] = (mtime, store)
    return store


def build_and_save_document_index(chunks: List[LCDocument], index_dir: Path) -> None:
    """Create a FAISS index for a document's chunks and persist it to disk."""
    index_dir.mkdir(parents=True, exist_ok=True)
    embeddings = get_embedding_model()
    vector_store = FAISS.from_documents(chunks, embeddings)
    vector_store.save_local(str(index_dir))
    faiss_file = index_dir / "index.faiss"
    if faiss_file.exists():
        _FAISS_CACHE[str(index_dir)] = (faiss_file.stat().st_mtime, vector_store)


def delete_document_index(index_dir: Path) -> None:
    """Remove a document's persisted FAISS index folder and memory cache."""
    _FAISS_CACHE.pop(str(index_dir), None)
    if index_dir.exists():
        shutil.rmtree(index_dir, ignore_errors=True)


def _tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    return [t for t in tokens if len(t) > 1 and t not in STOPWORDS]


def _chunk_key(doc: LCDocument) -> Tuple[str, int, str]:
    return (
        str(doc.metadata.get("document_id", "")),
        int(doc.metadata.get("page", 1)),
        doc.page_content[:160],
    )


def _bm25_scores(
    query_terms: List[str],
    docs: List[LCDocument],
    k1: float = 1.5,
    b: float = 0.75,
) -> Dict[Tuple[str, int, str], Tuple[float, int]]:
    """Compute BM25 lexical relevance scores and matched unique term counts."""
    if not query_terms or not docs:
        return {}

    tokenized_docs = [_tokenize(d.page_content) for d in docs]
    n_docs = len(docs)
    avg_len = sum(len(t) for t in tokenized_docs) / max(n_docs, 1)

    df: Counter = Counter()
    for tokens in tokenized_docs:
        df.update(set(tokens))

    unique_q = list(dict.fromkeys(query_terms))
    scores: Dict[Tuple[str, int, str], Tuple[float, int]] = {}

    for doc, tokens in zip(docs, tokenized_docs):
        if not tokens:
            continue
        tf = Counter(tokens)
        doc_len = len(tokens)
        score = 0.0
        matched_terms = 0
        for term in unique_q:
            freq = tf.get(term, 0)
            if freq == 0:
                continue
            matched_terms += 1
            idf = math.log((n_docs - df[term] + 0.5) / (df[term] + 0.5) + 1.0)
            denom = freq + k1 * (1.0 - b + b * (doc_len / max(avg_len, 1.0)))
            score += idf * ((freq * (k1 + 1.0)) / max(denom, 1e-6))

        if score > 0:
            scores[_chunk_key(doc)] = (score, matched_terms)

    return scores


def search_user_documents(
    query: str,
    index_dirs: List[Path],
    *,
    queries: Optional[List[str]] = None,
    top_k: int = 5,
    max_distance: float = 1.65,
) -> List[Tuple[LCDocument, float]]:
    """
    Hybrid search (Dense FAISS + BM25 keyword scoring + Reciprocal Rank Fusion)
    across one or more user-owned FAISS indexes and query variants.
    Returns (Document, best_L2_distance) pairs sorted by fused relevance.
    """
    if not index_dirs:
        return []

    search_queries = [q.strip() for q in (queries or [query]) if q and q.strip()]
    if not search_queries:
        search_queries = [query.strip()]

    embeddings = get_embedding_model()

    rrf_scores: Dict[Tuple[str, int, str], float] = {}
    best_distance: Dict[Tuple[str, int, str], float] = {}
    doc_map: Dict[Tuple[str, int, str], LCDocument] = {}
    lexical_matches: Dict[Tuple[str, int, str], int] = {}

    all_corpus_docs: List[LCDocument] = []
    candidate_k = max(top_k * 2, 8)

    for index_dir in index_dirs:
        store = _load_cached_faiss(index_dir, embeddings)
        if store is None:
            continue

        # Collect stored chunks for BM25 lexical matching
        if hasattr(store, "docstore") and hasattr(store.docstore, "_dict"):
            all_corpus_docs.extend(store.docstore._dict.values())

        # Dense semantic search for each query variant
        for q_idx, q_text in enumerate(search_queries):
            weight = 1.4 if q_idx == 0 else 1.0
            hits = store.similarity_search_with_score(q_text, k=candidate_k)
            for rank, (doc, dist) in enumerate(hits, start=1):
                d_val = float(dist)
                key = _chunk_key(doc)
                doc_map[key] = doc
                if key not in best_distance or d_val < best_distance[key]:
                    best_distance[key] = d_val
                if d_val <= max_distance:
                    rrf_scores[key] = rrf_scores.get(key, 0.0) + weight * (1.0 / (50 + rank))

    # BM25 lexical search over all retrieved corpus chunks
    combined_q_tokens = []
    for q_text in search_queries:
        combined_q_tokens.extend(_tokenize(q_text))

    bm25_map = _bm25_scores(combined_q_tokens, all_corpus_docs)
    if bm25_map:
        for doc in all_corpus_docs:
            key = _chunk_key(doc)
            if key not in doc_map:
                doc_map[key] = doc

        ranked_bm25 = sorted(bm25_map.items(), key=lambda item: item[1][0], reverse=True)
        for rank, (key, (_bm25_score, matched_count)) in enumerate(ranked_bm25[:candidate_k], start=1):
            lexical_matches[key] = matched_count
            # Only add lexical boost if it's reasonably close semantically or shares multiple terms
            d_val = best_distance.get(key, max_distance)
            if d_val <= max_distance + 0.1 or matched_count >= 2:
                rrf_scores[key] = rrf_scores.get(key, 0.0) + 1.0 / (50 + rank)

    # Filter out chunks that failed both semantic threshold and multi-term lexical match
    valid_keys = [
        key
        for key in rrf_scores
        if best_distance.get(key, 99.0) <= max_distance or lexical_matches.get(key, 0) >= 2
    ]

    valid_keys.sort(
        key=lambda k: (rrf_scores[k], -best_distance.get(k, 99.0)),
        reverse=True,
    )

    return [(doc_map[k], best_distance.get(k, 1.0)) for k in valid_keys[:top_k]]


def rank_hits_for_answer(
    question: str,
    answer: str,
    hits: List[Tuple[LCDocument, float]],
    max_sources: int = 3,
) -> List[Tuple[LCDocument, float]]:
    """
    Re-rank retrieved chunks by how strongly they support the generated answer
    and question, so the #1 source highlighted in the PDF matches the answer.
    """
    if len(hits) <= 1:
        return hits

    try:
        embeddings = get_embedding_model()
        probe_text = f"{question}\n{answer[:600]}"
        probe_vec = np.asarray(embeddings.embed_query(probe_text), dtype=np.float32)
        chunk_vecs = np.asarray(
            embeddings.embed_documents([doc.page_content for doc, _ in hits]),
            dtype=np.float32,
        )
        cos_scores = chunk_vecs @ probe_vec
    except Exception:
        return hits[:max_sources]

    answer_tokens = set(_tokenize(f"{question} {answer}"))
    scored: List[Tuple[float, LCDocument, float]] = []

    for idx, (doc, dist) in enumerate(hits):
        chunk_tokens = set(_tokenize(doc.page_content))
        overlap = len(answer_tokens & chunk_tokens) / max(len(answer_tokens), 1)
        combined_score = float(cos_scores[idx]) + 0.35 * overlap
        scored.append((combined_score, doc, dist))

    scored.sort(key=lambda item: item[0], reverse=True)
    top_score = scored[0][0]

    # Keep top_sources that are genuinely aligned with the answer
    filtered = [
        (doc, dist)
        for score, doc, dist in scored[:max_sources]
        if score >= top_score - 0.18
    ]
    return filtered or [(scored[0][1], scored[0][2])]


def extract_focused_excerpt(chunk_text: str, question: str, answer: str) -> str:
    """
    Pick the best-matching contiguous sentence span inside a chunk so the PDF viewer
    highlights the exact section relevant to the user's question.
    """
    cleaned = " ".join((chunk_text or "").strip().split())
    if len(cleaned) <= 320:
        return cleaned

    sentences = re.split(r"(?<=[.!?])\s+", cleaned)
    if len(sentences) <= 2:
        return cleaned

    probe_tokens = set(_tokenize(f"{question} {answer}"))
    if not probe_tokens:
        return cleaned[:320]

    best_idx = 0
    best_score = -1.0
    for i, sent in enumerate(sentences):
        s_tokens = set(_tokenize(sent))
        if not s_tokens:
            continue
        score = len(probe_tokens & s_tokens) / math.sqrt(len(s_tokens) + 1)
        if score > best_score:
            best_score = score
            best_idx = i

    # Return a 2-sentence window centered on the strongest matching sentence
    start = max(0, best_idx)
    end = min(len(sentences), best_idx + 2)
    focused = " ".join(sentences[start:end]).strip()
    return focused if len(focused) >= 40 else cleaned[:320]
