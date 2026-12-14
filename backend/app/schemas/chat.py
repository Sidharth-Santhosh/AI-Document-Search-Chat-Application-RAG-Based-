from typing import List, Optional
from pydantic import BaseModel, Field


class SourceReference(BaseModel):
    document_id: str
    document_name: str
    page: int
    excerpt: Optional[str] = None


class ChatRequest(BaseModel):
    chat_id: Optional[str] = None
    message: str = Field(..., min_length=1, max_length=4000)
    document_ids: List[str] = Field(default_factory=list)
    stream: bool = True


class ChatMessageSchema(BaseModel):
    id: str
    role: str
    content: str
    sources: List[SourceReference] = Field(default_factory=list)
    created_at: str


class ChatSummaryResponse(BaseModel):
    id: str
    title: str
    document_ids: List[str] = Field(default_factory=list)
    created_at: str
    updated_at: str


class ChatDetailResponse(ChatSummaryResponse):
    messages: List[ChatMessageSchema] = Field(default_factory=list)


class ChatRenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class ChatAnswerResponse(BaseModel):
    chat_id: str
    title: str
    answer: str
    sources: List[SourceReference] = Field(default_factory=list)
