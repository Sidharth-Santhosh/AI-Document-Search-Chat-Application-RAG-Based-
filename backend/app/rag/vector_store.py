import shutil
from functools import lru_cache
from pathlib import Path
from typing import List, Tuple

from langchain_community.vectorstores import FAISS
from langchain_core.documents import Document as LCDocument
from langchain_core.embeddings import Embeddings
from sentence_transformers import SentenceTransformer

from app.core.config import get_settings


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


def build_and_save_document_index(chunks: List[LCDocument], index_dir: Path) -> None:
    """Create a FAISS index for a document's chunks and persist it to disk."""
    index_dir.mkdir(parents=True, exist_ok=True)
    embeddings = get_embedding_model()
    vector_store = FAISS.from_documents(chunks, embeddings)
    vector_store.save_local(str(index_dir))


def delete_document_index(index_dir: Path) -> None:
    """Remove a document's persisted FAISS index folder."""
    if index_dir.exists():
        shutil.rmtree(index_dir, ignore_errors=True)


def search_user_documents(
    query: str,
    index_dirs: List[Path],
    *,
    top_k: int = 5,
    max_distance: float = 1.65,
) -> List[Tuple[LCDocument, float]]:
    """
    Search across one or more user-owned FAISS indexes and return the best
    matching (Document, L2_distance) pairs sorted by ascending distance (most similar first).
    """
    if not index_dirs:
        return []

    embeddings = get_embedding_model()
    all_hits: List[Tuple[LCDocument, float]] = []

    for index_dir in index_dirs:
        if not (index_dir / "index.faiss").exists():
            continue
        store = FAISS.load_local(
            str(index_dir),
            embeddings,
            allow_dangerous_deserialization=True,
        )
        hits = store.similarity_search_with_score(query, k=top_k)
        for doc, score in hits:
            if float(score) <= max_distance:
                all_hits.append((doc, float(score)))

    all_hits.sort(key=lambda item: item[1])
    return all_hits[:top_k]
