import os
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient


def build_minimal_pdf(pages_text: list[str]) -> bytes:
    """
    Build a valid multi-page PDF byte payload containing extractable text
    for each page without requiring external PDF generation libraries.
    """
    objects = []
    # 1: Catalog, 2: Pages
    page_ids = []
    content_ids = []
    next_id = 4  # 3 will be Font

    for _ in pages_text:
        page_ids.append(next_id)
        content_ids.append(next_id + 1)
        next_id += 2

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects.append("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(f"2 0 obj\n<< /Type /Pages /Kids [{kids_str}] /Count {len(page_ids)} >>\nendobj\n")
    objects.append(
        "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )

    for idx, text in enumerate(pages_text):
        pid = page_ids[idx]
        cid = content_ids[idx]
        safe_text = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT /F1 12 Tf 72 720 Td ({safe_text}) Tj ET"
        objects.append(
            f"{pid} 0 obj\n"
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {cid} 0 R >>\n"
            f"endobj\n"
        )
        objects.append(
            f"{cid} 0 obj\n<< /Length {len(stream.encode('latin-1'))} >>\n"
            f"stream\n{stream}\nendstream\nendobj\n"
        )

    header = b"%PDF-1.4\n"
    body = b""
    offsets = [0]
    for obj in objects:
        offsets.append(len(header) + len(body))
        body += obj.encode("latin-1")

    xref_start = len(header) + len(body)
    xref = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"]
    for off in offsets[1:]:
        xref.append(f"{off:010d} 00000 n \n")
    trailer = (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_start}\n%%EOF\n"
    )
    return header + body + "".join(xref).encode("latin-1") + trailer.encode("latin-1")


@pytest.fixture()
def client():
    with tempfile.TemporaryDirectory() as tmpdir:
        os.environ["STORAGE_DIR"] = tmpdir
        os.environ["GROQ_API_KEY"] = "test-groq-key"
        os.environ["FIREBASE_PROJECT_ID"] = "test-project"

        from app.core.config import get_settings
        get_settings.cache_clear()

        from app.core.database import init_db
        from app.main import create_app

        init_db()
        app = create_app()
        with TestClient(app) as test_client:
            yield test_client

        get_settings.cache_clear()


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _mock_verify(token: str) -> dict:
    if token == "token-user-a":
        return {"uid": "user-a", "email": "alice@example.com", "name": "Alice"}
    if token == "token-user-b":
        return {"uid": "user-b", "email": "bob@example.com", "name": "Bob"}
    raise ValueError("Invalid token")


def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"


def test_protected_routes_require_auth(client):
    assert client.get("/api/documents").status_code == 401
    assert client.get("/api/chats").status_code == 401
    assert client.post("/api/auth/verify").status_code == 401


def test_pdf_validation_errors(client):
    with patch("app.core.security.verify_firebase_id_token", side_effect=_mock_verify):
        # 1. Wrong file extension
        res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("notes.txt", b"hello world", "text/plain")},
        )
        assert res.status_code == 400

        # 2. Empty PDF
        res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("empty.pdf", b"", "application/pdf")},
        )
        assert res.status_code == 400

        # 3. Corrupted PDF
        res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("broken.pdf", b"%PDF-1.4\ncorrupted-bytes", "application/pdf")},
        )
        assert res.status_code == 400

        # 4. Scanned PDF (valid PDF structure with zero extractable text)
        scanned_pdf = build_minimal_pdf([""])
        res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("scanned.pdf", scanned_pdf, "application/pdf")},
        )
        assert res.status_code == 400
        assert "OCR is not currently supported" in res.json()["detail"]


def test_full_rag_indexing_search_isolation_and_cleanup(client):
    pdf_bytes = build_minimal_pdf(
        [
            "Chapter 1 introduces the OSI model and physical transmission media.",
            "TCP provides reliable data transmission through acknowledgements, retransmission, and error checking.",
        ]
    )

    with patch("app.core.security.verify_firebase_id_token", side_effect=_mock_verify):
        # Upload as User A
        upload_res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("Computer Networks.pdf", pdf_bytes, "application/pdf")},
        )
        assert upload_res.status_code == 201, upload_res.text
        doc = upload_res.json()
        assert doc["filename"] == "Computer Networks.pdf"
        assert doc["page_count"] == 2
        assert doc["chunk_count"] >= 2
        assert doc["status"] == "completed"

        # Duplicate upload rejected with 409
        dup_res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("Computer Networks.pdf", pdf_bytes, "application/pdf")},
        )
        assert dup_res.status_code == 409

        # User B cannot see or delete User A's document
        assert client.get("/api/documents", headers=_auth_header("token-user-b")).json() == []
        assert (
            client.get(
                f"/api/documents/{doc['id']}", headers=_auth_header("token-user-b")
            ).status_code
            == 404
        )
        assert (
            client.delete(
                f"/api/documents/{doc['id']}", headers=_auth_header("token-user-b")
            ).status_code
            == 404
        )

        # Verify FAISS retrieval finds Page 2 for TCP question
        from app.core.config import get_settings
        from app.rag.vector_store import search_user_documents

        index_dir = get_settings().indexes_path / "user-a" / doc["id"]
        hits = search_user_documents("What are the advantages of TCP?", [index_dir], top_k=2)
        assert len(hits) >= 1
        assert hits[0][0].metadata["page"] == 2
        assert hits[0][0].metadata["document_name"] == "Computer Networks.pdf"

        # Test non-streaming chat endpoint with mocked Groq LLM response
        with patch("app.rag.rag_chain._get_groq_llm") as mock_llm_factory:
            class FakeResp:
                content = "TCP provides reliable transmission via acknowledgements and retransmission."

            class FakeLLM:
                async def ainvoke(self, _msgs):
                    return FakeResp()

            mock_llm_factory.return_value = FakeLLM()

            chat_res = client.post(
                "/api/chat",
                headers=_auth_header("token-user-a"),
                json={
                    "message": "What are the advantages of TCP?",
                    "document_ids": [doc["id"]],
                    "stream": False,
                },
            )
            assert chat_res.status_code == 200, chat_res.text
            chat_data = chat_res.json()
            assert "acknowledgements" in chat_data["answer"]
            assert any(s["page"] == 2 for s in chat_data["sources"])
            assert any("TCP" in (s.get("excerpt") or "") for s in chat_data["sources"])
            chat_id = chat_data["chat_id"]

        # Verify PDF file endpoint serves bytes to owner and blocks other users
        file_res = client.get(
            f"/api/documents/{doc['id']}/file",
            headers=_auth_header("token-user-a"),
        )
        assert file_res.status_code == 200
        assert file_res.headers["content-type"].startswith("application/pdf")
        assert file_res.content.startswith(b"%PDF")
        assert (
            client.get(
                f"/api/documents/{doc['id']}/file",
                headers=_auth_header("token-user-b"),
            ).status_code
            == 404
        )

        # Chat history saved & isolated from User B
        assert len(client.get("/api/chats", headers=_auth_header("token-user-a")).json()) == 1
        assert client.get("/api/chats", headers=_auth_header("token-user-b")).json() == []

        # Rename chat
        rename_res = client.patch(
            f"/api/chats/{chat_id}",
            headers=_auth_header("token-user-a"),
            json={"title": "TCP Advantages"},
        )
        assert rename_res.status_code == 200
        assert rename_res.json()["title"] == "TCP Advantages"

        # Delete chat
        assert (
            client.delete(
                f"/api/chats/{chat_id}", headers=_auth_header("token-user-a")
            ).status_code
            == 200
        )

        # Delete document & verify files/index are cleaned up
        del_res = client.delete(
            f"/api/documents/{doc['id']}", headers=_auth_header("token-user-a")
        )
        assert del_res.status_code == 200
        assert not Path(index_dir).exists()


def test_streaming_chat_multidoc_filter_and_insufficient_fallback(client):
    doc1_bytes = build_minimal_pdf(["Python uses indentation to define code blocks."])
    doc2_bytes = build_minimal_pdf(["HTTP is a stateless application-layer protocol."])

    with patch("app.core.security.verify_firebase_id_token", side_effect=_mock_verify):
        d1 = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("Python Guide.pdf", doc1_bytes, "application/pdf")},
        ).json()
        d2 = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("HTTP Spec.pdf", doc2_bytes, "application/pdf")},
        ).json()

        # Streaming chat restricted to doc2 only
        with patch("app.rag.rag_chain._get_groq_llm") as mock_llm_factory:
            class FakeChunk:
                def __init__(self, content: str):
                    self.content = content

            class FakeStreamingLLM:
                async def astream(self, _msgs):
                    yield FakeChunk("HTTP is ")
                    yield FakeChunk("stateless.")

            mock_llm_factory.return_value = FakeStreamingLLM()

            stream_res = client.post(
                "/api/chat",
                headers=_auth_header("token-user-a"),
                json={
                    "message": "What is HTTP?",
                    "document_ids": [d2["id"]],
                    "stream": True,
                },
            )
            assert stream_res.status_code == 200
            body = stream_res.text
            assert '"type": "meta"' in body
            assert '"type": "token"' in body
            assert '"type": "sources"' in body
            assert "HTTP Spec.pdf" in body
            assert "Python Guide.pdf" not in body
            assert '"type": "done"' in body

        # Insufficient info fallback (no relevant chunks -> zero fabricated sources)
        with patch("app.api.chat.search_user_documents", return_value=[]):
            fallback_res = client.post(
                "/api/chat",
                headers=_auth_header("token-user-a"),
                json={
                    "message": "What is the capital of Mars?",
                    "document_ids": [d1["id"], d2["id"]],
                    "stream": False,
                },
            )
            assert fallback_res.status_code == 200
            data = fallback_res.json()
            assert (
                data["answer"]
                == "I couldn't find sufficient information about this in your uploaded documents."
            )
            assert data["sources"] == []


def test_hybrid_rag_handles_paraphrased_queries_and_ranks_best_section(client):
    pdf_bytes = build_minimal_pdf(
        [
            "Introduction to historical automotive design trends and aerodynamics.",
            "Powertrain Architecture: The vehicle uses a twin-turbocharged 3.0-litre flat-six propulsion unit mounted at the rear.",
            "Drawbacks and Limitations: High maintenance costs, limited rear luggage space, and elevated purchase price.",
        ]
    )

    with patch("app.core.security.verify_firebase_id_token", side_effect=_mock_verify):
        upload_res = client.post(
            "/api/documents/upload",
            headers=_auth_header("token-user-a"),
            files={"file": ("Car_Specs.pdf", pdf_bytes, "application/pdf")},
        )
        assert upload_res.status_code == 201
        doc = upload_res.json()

        from app.core.config import get_settings
        from app.rag.rag_chain import extract_sources
        from app.rag.vector_store import search_user_documents

        index_dir = get_settings().indexes_path / "user-a" / doc["id"]
        # Question uses completely different words ("engine", "motor") than Page 2 ("Powertrain", "propulsion unit")
        hits = search_user_documents(
            "What type of motor or engine does this car use?",
            [index_dir],
            queries=[
                "What type of motor or engine does this car use?",
                "car powertrain architecture propulsion unit displacement",
            ],
            top_k=3,
        )
        assert len(hits) >= 1
        sources = extract_sources(
            hits,
            question="What type of motor or engine does this car use?",
            answer="It uses a twin-turbocharged 3.0-litre flat-six propulsion unit mounted at the rear.",
        )
        assert sources[0].page == 2
        assert "flat-six" in (sources[0].excerpt or "")


