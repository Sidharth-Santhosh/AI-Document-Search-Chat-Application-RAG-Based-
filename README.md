# AI Document Assistant (RAG-Based PDF Search & Chat)

> **Your Documents. Your Knowledge. One AI Assistant.**

A complete, full-stack Retrieval-Augmented Generation (RAG) web application that lets users upload PDF documents, index them semantically using vector embeddings, and chat with an AI assistant that answers strictly from their uploaded documents with verified document and page citations.

---

## Features

- **Firebase Authentication**: Email/password signup, login, logout, password reset, and protected routes.
- **Real PDF Processing (`PyPDF`)**: Validates file type and size (`<= 25 MB`), detects empty/corrupted/encrypted/scanned PDFs, and extracts text page-by-page while preserving document and page metadata.
- **Semantic Vector Search (`Sentence Transformers` + `FAISS`)**: Encodes text chunks using `all-MiniLM-L6-v2` and stores user-isolated FAISS vector indexes on persistent disk.
- **Grounded RAG Chat (`LangChain` + `Groq`)**: Streams answers via Server-Sent Events (SSE) using Groq Llama 3, supports multi-PDF filtering, conversation history, Markdown + syntax-highlighted code blocks, copy/regenerate buttons, and strict fallback when information is not in the uploaded PDFs.
- **Document & Chat Management**: Search/filter PDFs, inspect page & chunk counts, rename/delete chats, and delete documents (which removes the PDF, DB record, and FAISS index).
- **Dark SaaS UI**: Responsive ChatGPT/Perplexity-inspired dark interface built with React, Vite, Tailwind CSS, and Lucide icons.

---

## Architecture

```text
+-------------------------------------------------------------------+
|                 Frontend (React + Vite + Tailwind)                |
|  Landing | Login/Signup | Dashboard | Documents | AI Chat         |
+---------------------------------+---------------------------------+
                                  | HTTPS + Firebase ID Token (Bearer)
                                  v
+-------------------------------------------------------------------+
|                       Backend (FastAPI + Uvicorn)                 |
|  Firebase Token Verification -> Documents API -> Chat API         |
+----------------+----------------------------------+---------------+
                 |                                  |
                 v                                  v
+---------------------------------+  +------------------------------+
|  SQLite Database (app.db)       |  |        RAG Pipeline          |
|  - Users                        |  |  1. PyPDF page extraction    |
|  - Documents & Status           |  |  2. LangChain chunking       |
|  - Chats & Message History      |  |  3. SentenceTransformers     |
+---------------------------------+  |  4. FAISS per-document index |
                                     |  5. Groq LLM (gpt-oss-120b)  |
                                     +------------------------------+
```

---

## RAG Workflow

1. **PDF Upload**: Validated on both frontend and backend (`.pdf`, `<= 25 MB`, SHA-256 duplicate check).
2. **Text Extraction**: `PyPDF` reads each page and attaches `{ document_id, document_name, page, user_id }` metadata. Scanned PDFs with no extractable text return a clear message stating OCR is not currently supported.
3. **Chunking**: `RecursiveCharacterTextSplitter` breaks page text into 1,000-character overlapping chunks (200 overlap).
4. **Embedding & Storage**: `sentence-transformers/all-MiniLM-L6-v2` generates normalized embeddings stored in `STORAGE_DIR/indexes/{user_id}/{document_id}`.
5. **Retrieval & Answer Generation**: User questions are embedded, matched against selected user-owned FAISS indexes, and passed to Groq via LangChain with strict grounding rules. If no relevant context exists, the AI replies: `"I couldn't find sufficient information about this in your uploaded documents."`

---

## Tech Stack

- **Frontend**: React 18, Vite, Tailwind CSS, React Router, Axios, Lucide React, React Markdown, Firebase Web SDK
- **Backend**: Python, FastAPI, Uvicorn, Pydantic Settings, SQLite
- **AI / RAG**: LangChain, `langchain-groq`, `sentence-transformers`, `faiss-cpu`, `pypdf`
- **Authentication**: Firebase Authentication + `firebase-admin` / Google JWT verification
- **Deployment**: Vercel (Frontend), Render with Persistent Disk (Backend)

---

## Project Structure

```text
.
├── frontend/
│   ├── src/
│   │   ├── components/         # BrandLogo, PdfDropzone, MarkdownRenderer, SourceCitations, Modals
│   │   ├── contexts/           # AuthContext, ToastContext
│   │   ├── layouts/            # DashboardLayout (Sidebar + Chat History + Mobile Drawer)
│   │   ├── pages/              # Landing, Login, Signup, Dashboard, Documents, Chat, Settings
│   │   ├── services/           # firebase.js, api.js, authService.js, documentService.js, chatService.js
│   │   ├── utils/              # formatters.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── package.json
│   └── vercel.json
├── backend/
│   ├── app/
│   │   ├── api/                # health.py, auth.py, documents.py, chat.py
│   │   ├── core/               # config.py, database.py, security.py
│   │   ├── rag/                # pdf_processor.py, vector_store.py, rag_chain.py
│   │   ├── schemas/            # Pydantic request/response schemas
│   │   ├── services/           # document_service.py, chat_service.py
│   │   └── main.py
│   ├── tests/                  # Automated pytest suite
│   ├── .env.example
│   ├── requirements.txt
│   └── render.yaml
├── .gitignore
└── README.md
```

---

## Setup & Installation

### 1. Firebase Setup

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Enable **Authentication -> Sign-in method -> Email/Password**.
3. Go to **Project Settings -> General -> Your apps -> Web app** and copy the Firebase config values into `frontend/.env`.
4. For backend token verification, either:
   - Set `FIREBASE_PROJECT_ID` in `backend/.env` (verifies Firebase JWTs via Google's public certificates), **or**
   - Generate a Service Account key (**Project Settings -> Service Accounts -> Generate new private key**), save it as `backend/firebase-service-account.json`, and set `FIREBASE_SERVICE_ACCOUNT_PATH=./firebase-service-account.json`.

### 2. Groq API Setup

1. Create a free account at [console.groq.com](https://console.groq.com/).
2. Generate an API key and set `GROQ_API_KEY` inside `backend/.env`.

### 3. Run the Backend Locally

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
# Windows tip: if PyTorch raises a MAX_PATH error during pip install,
# enable Windows Long Paths or install CPU PyTorch via a short drive alias:
#   subst Z: .
#   Z:\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
#   Z:\.venv\Scripts\python.exe -m pip install -r Z:\requirements.txt
#   subst Z: /D

cp .env.example .env
# Edit backend/.env with your GROQ_API_KEY and FIREBASE_PROJECT_ID

uvicorn app.main:app --reload --port 8000
```

### 4. Run the Frontend Locally

```bash
cd frontend
npm install
cp .env.example .env
# Edit frontend/.env with your VITE_FIREBASE_* keys

npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Running Backend Tests

```bash
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

---

## API Documentation

Interactive Swagger docs are available at `http://localhost:8000/docs` when running the backend locally.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Check server, Groq key, and Firebase config status |
| `POST` | `/api/auth/verify` | Verify Firebase ID token and sync user record |
| `POST` | `/api/documents/upload` | Upload PDF, extract text, and build FAISS index |
| `GET` | `/api/documents` | List current user's uploaded PDFs |
| `GET` | `/api/documents/{document_id}` | Get document metadata and chunk/page counts |
| `DELETE` | `/api/documents/{document_id}` | Delete PDF file, SQLite row, and FAISS index |
| `POST` | `/api/chat` | Query selected PDFs (supports SSE streaming & JSON) |
| `GET` | `/api/chats` | List user's saved conversations |
| `GET` | `/api/chats/{chat_id}` | Fetch conversation messages and source citations |
| `PATCH` | `/api/chats/{chat_id}` | Rename a conversation |
| `DELETE` | `/api/chats/{chat_id}` | Delete a conversation |

---

## Deployment

### Backend on Render (with Persistent Storage)

Render ephemeral disks wipe local files on redeploy. This project includes `backend/render.yaml` configured with a **Render Persistent Disk** mounted at `/var/data`:

1. Push this repository to GitHub.
2. In Render, choose **New -> Blueprint** (or create a Web Service pointing to `backend/`).
3. Attach a Persistent Disk mounted at `/var/data` and set `STORAGE_DIR=/var/data`.
4. Set environment variables in Render Dashboard:
   - `GROQ_API_KEY`
   - `FIREBASE_PROJECT_ID` (and optionally `FIREBASE_SERVICE_ACCOUNT_JSON`)
   - `CORS_ORIGINS=https://your-vercel-domain.vercel.app`
5. Health check path is `/api/health`.

### Frontend on Vercel

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. Build command: `npm run build` | Output directory: `dist`.
3. Add all `VITE_*` environment variables (`VITE_API_BASE_URL` pointing to your Render URL + your `VITE_FIREBASE_*` keys).
4. `frontend/vercel.json` handles SPA client-side routing rewrites automatically.

---

## Screenshots

- *Landing Page* — Hero, RAG workflow, and tech stack overview
- *Dashboard* — Drag-and-drop PDF upload, metrics, and quick prompts
- *Documents Manager* — Search, status filtering, and metadata inspector
- *AI Chat* — Streaming answers with Markdown, code blocks, and page citations
