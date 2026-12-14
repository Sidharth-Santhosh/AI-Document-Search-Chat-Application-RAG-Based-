import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import auth, chat, documents, health
from app.core.config import get_settings
from app.core.database import init_db
from app.rag.vector_store import get_embedding_model

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.storage_path.mkdir(parents=True, exist_ok=True)
    init_db()
    # Pre-warm SentenceTransformer embeddings in the background so first upload/chat is instant
    warmup_task = asyncio.create_task(asyncio.to_thread(get_embedding_model))
    logger.info("AI Document Assistant backend initialized (storage=%s)", settings.storage_path)
    yield
    if not warmup_task.done():
        warmup_task.cancel()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="AI Document Assistant API",
        description="RAG-based PDF Search and Chat backend powered by FastAPI, LangChain, FAISS, and Groq.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected server error occurred. Please try again later."},
        )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(documents.router)
    app.include_router(chat.router)

    return app


app = create_app()
