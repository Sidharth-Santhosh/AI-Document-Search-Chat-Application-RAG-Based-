from typing import List
from fastapi import APIRouter, Depends, File, UploadFile, status
from fastapi.responses import FileResponse

from app.core.security import get_current_user
from app.schemas.auth import AuthenticatedUser
from app.schemas.document import DeleteResponse, DocumentResponse
from app.services.document_service import (
    delete_user_document,
    get_user_document,
    get_user_document_file,
    list_user_documents,
    process_uploaded_pdf,
)

router = APIRouter(prefix="/api/documents", tags=["Documents"])


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return await process_uploaded_pdf(current_user.uid, file)


@router.get("", response_model=List[DocumentResponse])
async def list_documents(current_user: AuthenticatedUser = Depends(get_current_user)):
    return list_user_documents(current_user.uid)


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return get_user_document(current_user.uid, document_id)


@router.get("/{document_id}/file")
async def get_document_file(
    document_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    pdf_path, filename = get_user_document_file(current_user.uid, document_id)
    return FileResponse(
        path=pdf_path,
        media_type="application/pdf",
        filename=filename,
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )


@router.delete("/{document_id}", response_model=DeleteResponse)
async def delete_document(
    document_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    delete_user_document(current_user.uid, document_id)
    return DeleteResponse(deleted=True, id=document_id)
