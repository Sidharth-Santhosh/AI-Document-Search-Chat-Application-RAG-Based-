import hashlib
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings
from app.core.database import get_db
from app.rag.pdf_processor import PDFProcessingError, extract_and_chunk_pdf
from app.rag.vector_store import build_and_save_document_index, delete_document_index
from app.schemas.document import DocumentResponse


def _row_to_document(row) -> DocumentResponse:
    return DocumentResponse(
        id=row["id"],
        filename=row["filename"],
        file_size=row["file_size"],
        page_count=row["page_count"],
        chunk_count=row["chunk_count"],
        status=row["status"],
        error_message=row["error_message"],
        created_at=row["created_at"],
    )


def list_user_documents(user_id: str) -> List[DocumentResponse]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, filename, file_size, page_count, chunk_count, status, error_message, created_at
            FROM documents
            WHERE user_id = ?
            ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()
    return [_row_to_document(r) for r in rows]


def get_user_document(user_id: str, document_id: str) -> DocumentResponse:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, filename, file_size, page_count, chunk_count, status, error_message, created_at
            FROM documents
            WHERE id = ? AND user_id = ?
            """,
            (document_id, user_id),
        ).fetchone()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return _row_to_document(row)


def get_user_document_file(user_id: str, document_id: str) -> tuple[Path, str]:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT filename, file_path
            FROM documents
            WHERE id = ? AND user_id = ?
            """,
            (document_id, user_id),
        ).fetchone()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    pdf_path = Path(row["file_path"])
    if not pdf_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PDF file is no longer available on disk.",
        )
    return pdf_path, row["filename"]


def get_completed_index_paths(
    user_id: str, document_ids: Optional[List[str]] = None
) -> List[Path]:
    with get_db() as conn:
        if document_ids:
            placeholders = ",".join("?" for _ in document_ids)
            rows = conn.execute(
                f"""
                SELECT index_path
                FROM documents
                WHERE user_id = ? AND status = 'completed' AND id IN ({placeholders})
                """,
                (user_id, *document_ids),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT index_path
                FROM documents
                WHERE user_id = ? AND status = 'completed'
                """,
                (user_id,),
            ).fetchall()

    return [Path(row["index_path"]) for row in rows]


async def process_uploaded_pdf(user_id: str, upload: UploadFile) -> DocumentResponse:
    settings = get_settings()

    filename = Path(upload.filename or "document.pdf").name
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file type. Only PDF (.pdf) documents are supported.",
        )

    if upload.content_type and upload.content_type not in (
        "application/pdf",
        "application/octet-stream",
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid MIME type. Please upload a valid PDF file.",
        )

    file_bytes = await upload.read()
    file_size = len(file_bytes)

    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded PDF file is empty.",
        )

    if file_size > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the maximum upload limit of {settings.max_upload_size_mb} MB.",
        )

    file_hash = hashlib.sha256(file_bytes).hexdigest()

    with get_db() as conn:
        existing = conn.execute(
            """
            SELECT id, filename, status
            FROM documents
            WHERE user_id = ? AND file_hash = ? AND status = 'completed'
            """,
            (user_id, file_hash),
        ).fetchone()

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f'This PDF has already been uploaded as "{existing["filename"]}".',
        )

    doc_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()

    user_upload_dir = settings.uploads_path / user_id
    user_upload_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = user_upload_dir / f"{doc_id}.pdf"
    index_dir = settings.indexes_path / user_id / doc_id

    pdf_path.write_bytes(file_bytes)

    # Record document as 'processing' in database
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO documents (
                id, user_id, filename, file_size, file_hash,
                file_path, index_path, page_count, chunk_count, status, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 'processing', ?)
            """,
            (
                doc_id,
                user_id,
                filename,
                file_size,
                file_hash,
                str(pdf_path),
                str(index_dir),
                now,
            ),
        )

    try:
        extracted = extract_and_chunk_pdf(
            file_bytes,
            document_id=doc_id,
            document_name=filename,
            user_id=user_id,
        )
        build_and_save_document_index(extracted.chunks, index_dir)

        with get_db() as conn:
            conn.execute(
                """
                UPDATE documents
                SET page_count = ?, chunk_count = ?, status = 'completed', error_message = NULL
                WHERE id = ? AND user_id = ?
                """,
                (extracted.page_count, len(extracted.chunks), doc_id, user_id),
            )
    except PDFProcessingError as exc:
        if pdf_path.exists():
            pdf_path.unlink(missing_ok=True)
        delete_document_index(index_dir)

        with get_db() as conn:
            conn.execute(
                "DELETE FROM documents WHERE id = ? AND user_id = ?",
                (doc_id, user_id),
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        if pdf_path.exists():
            pdf_path.unlink(missing_ok=True)
        delete_document_index(index_dir)

        with get_db() as conn:
            conn.execute(
                """
                UPDATE documents
                SET status = 'failed', error_message = ?
                WHERE id = ? AND user_id = ?
                """,
                ("Failed to index document embeddings. Please try again.", doc_id, user_id),
            )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to process and index the PDF document. Please try again.",
        ) from exc

    return get_user_document(user_id, doc_id)


def delete_user_document(user_id: str, document_id: str) -> None:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, file_path, index_path
            FROM documents
            WHERE id = ? AND user_id = ?
            """,
            (document_id, user_id),
        ).fetchone()

        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )

        conn.execute(
            "DELETE FROM documents WHERE id = ? AND user_id = ?",
            (document_id, user_id),
        )

    pdf_path = Path(row["file_path"])
    if pdf_path.exists():
        pdf_path.unlink(missing_ok=True)

    index_dir = Path(row["index_path"])
    if index_dir.exists():
        shutil.rmtree(index_dir, ignore_errors=True)
