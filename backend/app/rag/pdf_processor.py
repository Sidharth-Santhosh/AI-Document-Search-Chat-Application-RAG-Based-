import io
from dataclasses import dataclass
from typing import List

from langchain_core.documents import Document as LCDocument
from langchain_text_splitters import RecursiveCharacterTextSplitter
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import get_settings


class PDFProcessingError(Exception):
    """Domain error with a clear user-facing explanation."""


@dataclass
class ExtractedPDFResult:
    page_count: int
    chunks: List[LCDocument]


def extract_and_chunk_pdf(
    pdf_bytes: bytes,
    *,
    document_id: str,
    document_name: str,
    user_id: str,
) -> ExtractedPDFResult:
    """
    Extract text page-by-page from a PDF and split into LangChain chunks
    preserving document_id, document_name, page (1-indexed), and user_id metadata.
    """
    if not pdf_bytes:
        raise PDFProcessingError("The uploaded PDF file is empty.")

    if not pdf_bytes.lstrip().startswith(b"%PDF"):
        raise PDFProcessingError("Invalid file content. Please upload a valid PDF document.")

    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
    except PdfReadError as exc:
        raise PDFProcessingError(
            "The PDF file appears to be corrupted or unreadable."
        ) from exc
    except Exception as exc:
        raise PDFProcessingError(
            "Unable to open this PDF file. Please verify it is not damaged."
        ) from exc

    if reader.is_encrypted:
        try:
            decrypt_status = reader.decrypt("")
            if not decrypt_status:
                raise PDFProcessingError(
                    "This PDF is password-protected. Please upload an unlocked PDF."
                )
        except PDFProcessingError:
            raise
        except Exception as exc:
            raise PDFProcessingError(
                "This PDF is encrypted and cannot be processed."
            ) from exc

    total_pages = len(reader.pages)
    if total_pages == 0:
        raise PDFProcessingError("This PDF contains zero pages.")

    page_documents: List[LCDocument] = []
    for page_idx, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
        except Exception:
            text = ""

        cleaned = text.strip()
        if cleaned:
            page_documents.append(
                LCDocument(
                    page_content=cleaned,
                    metadata={
                        "document_id": document_id,
                        "document_name": document_name,
                        "page": page_idx,
                        "user_id": user_id,
                    },
                )
            )

    if not page_documents:
        raise PDFProcessingError(
            "No extractable text was found in this PDF. It appears to be a scanned or image-only PDF, and OCR is not currently supported."
        )

    settings = get_settings()
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks = splitter.split_documents(page_documents)

    if not chunks:
        raise PDFProcessingError(
            "Unable to extract readable text chunks from this PDF."
        )

    return ExtractedPDFResult(page_count=total_pages, chunks=chunks)
