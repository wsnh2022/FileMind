# Filemind Assistant - Development Plan
> Stack locked. Versions pinned. Build vertically: one working flow first, then layers.

---
## LOCKED STACK

| Layer | Tool | Version | Notes |
|---|---|---|---|
| Desktop Shell | Tauri | **2.1+** | v2 only - v1 APIs are incompatible |
| UI Framework | React | **18.3.x** | Vite scaffold, not CRA |
| UI Language | TypeScript | **5.x** | Bundled with Tauri scaffold |
| Backend | Python | **3.11.x** | Not 3.12 - breaks torch + transformers silently |
| API Server | FastAPI | **0.115.6** | |
| ASGI Server | Uvicorn | **0.32.1** | |
| Vector DB | LanceDB | **0.13.0** | Hard pin - API changed in every minor version |
| Embedding Lib | sentence-transformers | **3.3.1** | |
| Embedding Model | all-MiniLM-L6-v2 | local only | 384 dims, ~90MB, downloaded once in Phase 0 |
| PDF Parser | PyMuPDF | **1.24.14** | Import as `import fitz` |
| DOCX Parser | python-docx | **1.1.2** | |
| LLM Gateway | OpenRouter | REST API | No SDK needed |
| Tokenizer | tiktoken | **0.7.0** | Real token counts for chunking |
| Packager | PyInstaller | **6.11.0** | Bundles Python backend as exe |
| Node | Node.js | **20 LTS** | Required by Tauri 2 |
| Rust | stable **1.77+** | via rustup | Required by Tauri 2 |

---
## PROJECT STRUCTURE

```
rag-desktop/
├── src-tauri/
│   ├── tauri.conf.json       ← CSP + sidecar config goes here
│   ├── Cargo.toml
│   └── src/
│       └── main.rs           ← Sidecar auto-start goes here
├── src/                      ← React + Vite frontend
│   ├── App.tsx
│   ├── pages/
│   │   ├── Import.tsx
│   │   ├── Ask.tsx
│   │   └── Results.tsx
│   └── api/
│       └── client.ts         ← All fetch() calls centralised here
├── backend/
│   ├── app.py
│   ├── config.py
│   ├── services/
│   │   ├── parser.py
│   │   ├── chunker.py
│   │   ├── embedder.py
│   │   ├── indexer.py
│   │   └── llm.py
│   ├── data/                 ← LanceDB files (gitignored)
│   ├── models/               ← Pre-downloaded embedding model (gitignored)
│   ├── logs/
│   └── requirements.txt
├── config/
│   └── settings.json         ← API key + paths (gitignored, never committed)
├── docs_test/
├── builds/
└── .gitignore
```

`.gitignore` must contain:
```
config/settings.json
backend/data/
backend/models/
backend/logs/
venv/
dist/
```

---
## PHASE 0 - Environment Setup ✅ COMPLETED

> **Windows note:** Use PowerShell for all commands. Rust install + first Tauri compile alone takes 1–2 hours on Windows.

### 0A - System Prerequisites ✅

> **Installation scope — what goes where:**
>
> | Tool | Where it lives | Why |
> |---|---|---|
> | Rust (`rustc`, `cargo`) | System (rustup) | Compiles Tauri's Rust code |
> | Node 20 + npm | System | Runs Vite dev server + Tauri CLI |
> | Tauri CLI (`@tauri-apps/cli`) | Global npm (`npm install -g`) | `npx tauri dev/build` commands |
> | Python 3.11 | System | Base interpreter |
> | `fastapi`, `uvicorn`, `lancedb`, `sentence-transformers`, etc. | **Python venv only** | Backend packages — isolated from system Python |
>
> Never run `npm install` inside the venv. Never `pip install` Tauri. They don't know about each other until runtime when Tauri spawns the Python backend as a sidecar process.

Install in this order:

**Rust** - https://rustup.rs/ (Windows: run `rustup-init.exe`)
```powershell
rustup default stable
rustup update
```

**Node 20 LTS** - https://nodejs.org/

**Python 3.11** - https://python.org (pick 3.11.x specifically — NOT 3.12, breaks torch/transformers silently)

**Tauri CLI** — installed globally via npm, NOT inside the Python venv
```powershell
# First check if already installed:
npm list -g @tauri-apps/cli
# If output is (empty), install it:
npm install -g @tauri-apps/cli
```

Verify everything:
```powershell
rustc --version      # must show 1.77+
cargo --version
node --version       # must show 20.x
py -3.11 --version   # must show 3.11.x
npx tauri --version  # must show 2.x.x
```

### 0B - Python Environment ✅

```powershell
cd rag-desktop\backend

# Windows — use py launcher to pin 3.11 exactly:
py -3.11 -m venv venv

# Activate:
venv\Scripts\activate
# Prompt changes to (venv) — confirm before running pip

pip install -r requirements.txt
```

> `python-multipart` is required for FastAPI file uploads — omitting it causes silent 422 errors on every upload.

Verify imports (run inside activated venv):
```powershell
python -c "import fitz; import lancedb; from sentence_transformers import SentenceTransformer; import tiktoken; print('all OK')"
# Expected: all OK
```

### 0C - Pre-download Embedding Model ✅

Run once while internet is available, from `rag-desktop\backend\` with venv active. Model (~90MB) saved to `backend\models\` and never re-downloaded.

```powershell
# Must be run from rag-desktop\backend\ with venv active
# ./models resolves to backend\models\ — wrong directory = model saved in wrong place
python -c "from sentence_transformers import SentenceTransformer; model = SentenceTransformer('all-MiniLM-L6-v2', cache_folder='./models'); print('Model ready:', model.get_sentence_embedding_dimension(), 'dims')"
# Expected: Model ready: 384 dims
```

After download, `backend\models\` contains a `models--sentence-transformers--all-MiniLM-L6-v2` folder. That is correct — it is the HuggingFace cache structure.

### 0D - Tauri Scaffold ✅

Run from `rag-desktop\` root with venv deactivated (`deactivate` first):

```powershell
# Use . to scaffold into current folder, not a nested subfolder
npm create tauri-app@latest .
```

Answer the prompts exactly as follows:

| Prompt | Answer |
|---|---|
| Package name | `tauri-app` (default, press Enter) |
| Identifier | `com.filemind.app` |
| Overwrite current directory? | `y` — safe, scaffold only creates its own files and won't touch `backend/`, `config/`, `docs_test/` |
| Language | `TypeScript / JavaScript - (pnpm, yarn, npm, deno, bun)` |
| Package manager | `npm` |
| UI template | `React` |
| UI flavor | `TypeScript` |

Then install Node dependencies and do the first compile:

```powershell
npm install

npx tauri dev
# First compile: 5–10 min (Rust builds 391 crates from scratch — this is normal).
# "Welcome to Tauri + React" window opening = success.
# Close the window and Ctrl+C to stop.
```

### 0E - Config Files ✅

Both files already created:

- `rag-desktop\config\settings.json` — **replace the placeholder API key with your real OpenRouter key before running Phase 6**
- `rag-desktop\backend\config.py` — uses `sys.frozen` path resolution so data/model paths work in both dev and packaged builds

### 0F - Git Baseline

```powershell
git add .
git commit -m "phase0: environment frozen, model downloaded, config ready"
```

**Phase 0 Done When:**
- [x] `rustc --version` shows 1.77+
- [x] `npx tauri --version` shows 2.x.x
- [x] `npx tauri dev` opens "Welcome to Tauri + React" window
- [x] All Python imports pass (`all OK`)
- [x] `backend\models\` folder exists with model files (384 dims confirmed)
- [ ] Real OpenRouter API key added to `config\settings.json` (needed for Phase 6)

---

## PHASE 1 - Backend Skeleton (Day 1 Morning)

```python
# backend/app.py
import logging, tempfile, shutil
from pathlib import Path
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn
from config import BACKEND_PORT

Path("logs").mkdir(exist_ok=True)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[
        logging.FileHandler("logs/app.log"),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger("filemind")

app = FastAPI(title="Filemind Backend")

# Required: Tauri UI runs on a different origin - without this every request fails silently
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(Exception)
async def global_error_handler(request, exc):
    logger.error(f"Unhandled error: {exc}", exc_info=True)
    return JSONResponse(status_code=500, content={"error": str(exc), "type": type(exc).__name__})

@app.get("/health")
def health():
    return {"status": "ok", "version": "0.1.0"}

@app.post("/index")
async def index_file(file: UploadFile = File(...)):
    return {"status": "stub", "file": file.filename}

@app.post("/search")
async def search(body: dict):
    return {"status": "stub"}

@app.post("/ask")
async def ask(body: dict):
    return {"status": "stub"}

if __name__ == "__main__":
    uvicorn.run("app:app", host="127.0.0.1", port=BACKEND_PORT, reload=True)
```

Start and verify:
```bash
python app.py
# Test: http://127.0.0.1:8787/health → {"status":"ok","version":"0.1.0"}
```

Test all 4 routes in Postman before proceeding.

**Phase 1 Done When:**
- [ ] All 4 routes return 200
- [ ] `logs/app.log` is being written

---

## PHASE 2 - File Parsing (Day 1 Afternoon)

```python
# backend/services/parser.py
import fitz                        # PyMuPDF - always import as fitz
from docx import Document
from pathlib import Path

SUPPORTED = {".txt", ".pdf", ".docx", ".md"}

def parse_file(file_path: str) -> dict:
    path = Path(file_path)
    ext = path.suffix.lower()

    if ext not in SUPPORTED:
        raise ValueError(f"Unsupported file type: {ext}")

    if ext in (".txt", ".md"):
        text = path.read_text(encoding="utf-8", errors="ignore")

    elif ext == ".pdf":
        doc = fitz.open(file_path)
        text = "".join(page.get_text() for page in doc)
        doc.close()

    elif ext == ".docx":
        doc = Document(file_path)
        text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())

    return {"file_name": path.name, "extension": ext, "chars": len(text), "text": text}
```

Update `/index` route in `app.py`:
```python
from services.parser import parse_file

@app.post("/index")
async def index_file(file: UploadFile = File(...)):
    ext = Path(file.filename).suffix.lower()
    if ext not in {".txt", ".pdf", ".docx", ".md"}:
        return JSONResponse(status_code=400, content={"error": f"Unsupported type: {ext}"})
    content = await file.read()
    if len(content) > 50 * 1024 * 1024:
        return JSONResponse(status_code=413, content={"error": "File exceeds 50MB limit"})
    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    result = parse_file(tmp_path)
    return {"file": result["file_name"], "chars": result["chars"]}
```

Test with 3 files of each type:
```bash
curl -X POST http://127.0.0.1:8787/index -F "file=@docs_test/sample.pdf"
# Expected: {"file":"sample.pdf","chars":18233}
```

**Phase 2 Done When:**
- [ ] TXT, PDF, DOCX, MD all return correct char counts
- [ ] Unsupported type returns 400 with message
- [ ] Files over 50MB rejected with 413

---

## PHASE 3 - Chunking (Day 2)

```python
# backend/services/chunker.py
import tiktoken
from typing import List

_ENC = tiktoken.get_encoding("cl100k_base")
CHUNK_SIZE = 500    # tokens
OVERLAP    = 75     # tokens (~15%)

def chunk_text(text: str, file_name: str) -> List[dict]:
    tokens = _ENC.encode(text)
    chunks = []
    start, chunk_id = 0, 0

    while start < len(tokens):
        end = min(start + CHUNK_SIZE, len(tokens))
        chunk_tokens = tokens[start:end]
        chunks.append({
            "chunk_id":    chunk_id,
            "file_name":   file_name,
            "text":        _ENC.decode(chunk_tokens),
            "token_count": len(chunk_tokens),
        })
        chunk_id += 1
        start += CHUNK_SIZE - OVERLAP

    return chunks
```

Validate manually:
```python
from services.chunker import chunk_text
chunks = chunk_text(open("docs_test/sample.txt").read(), "sample.txt")
print(f"chunks: {len(chunks)}, avg_tokens: {sum(c['token_count'] for c in chunks)/len(chunks):.0f}")
# Read 3 random chunks and confirm they make linguistic sense
```

**Phase 3 Done When:**
- [ ] Chunk count and avg token size look correct
- [ ] Overlap verified: end of chunk N appears in start of chunk N+1
- [ ] No empty chunks produced

---

## PHASE 4 - Embedding (Day 3 Morning)

```python
# backend/services/embedder.py
from sentence_transformers import SentenceTransformer
from config import MODEL_PATH

_MODEL = SentenceTransformer("all-MiniLM-L6-v2", cache_folder=MODEL_PATH)
EMBEDDING_DIM = 384

def embed_text(text: str) -> list:
    return _MODEL.encode(text, normalize_embeddings=True).tolist()

def embed_batch(texts: list) -> list:
    return [v.tolist() for v in _MODEL.encode(texts, normalize_embeddings=True, batch_size=32)]
```

Standalone test before connecting to anything else:
```python
from services.embedder import embed_text, EMBEDDING_DIM
vec = embed_text("hello world")
assert len(vec) == EMBEDDING_DIM
print(f"OK - {EMBEDDING_DIM} dims")
```

**Phase 4 Done When:**
- [ ] Returns 384-dim vector
- [ ] Loads from local `models/` folder - no internet request made
- [ ] Batch of 20 chunks completes under 5 seconds

---

## PHASE 5 - LanceDB Indexing (Day 3 Afternoon)

```python
# backend/services/indexer.py
import lancedb
import pyarrow as pa
import datetime
from config import DB_PATH
from services.embedder import embed_text, embed_batch, EMBEDDING_DIM
from services.chunker import chunk_text
from services.parser import parse_file

_DB = lancedb.connect(DB_PATH)

SCHEMA = pa.schema([
    pa.field("id",         pa.string()),
    pa.field("file_name",  pa.string()),
    pa.field("chunk_id",   pa.int32()),
    pa.field("text",       pa.string()),
    pa.field("vector",     pa.list_(pa.float32(), EMBEDDING_DIM)),
    pa.field("created_at", pa.string()),
])

def _table():
    if "documents" in _DB.table_names():
        return _DB.open_table("documents")
    return _DB.create_table("documents", schema=SCHEMA)

def index_document(file_path: str) -> dict:
    table   = _table()
    parsed  = parse_file(file_path)
    chunks  = chunk_text(parsed["text"], parsed["file_name"])
    if not chunks:
        return {"indexed": 0}

    vectors = embed_batch([c["text"] for c in chunks])
    now     = datetime.datetime.utcnow().isoformat()

    records = [{
        "id":         f"{parsed['file_name']}_{c['chunk_id']}",
        "file_name":  parsed["file_name"],
        "chunk_id":   c["chunk_id"],
        "text":       c["text"],
        "vector":     v,
        "created_at": now,
    } for c, v in zip(chunks, vectors)]

    table.add(records)
    return {"indexed": len(records), "file": parsed["file_name"]}

def search_chunks(query: str, top_k: int = 8) -> list:
    return _table().search(embed_text(query)).limit(top_k).to_list()
```

Wire into app.py and test with a small batch:
```python
from services.indexer import index_document, search_chunks

# Update /index route
@app.post("/index")
async def index_file(file: UploadFile = File(...)):
    ext = Path(file.filename).suffix.lower()
    if ext not in {".txt", ".pdf", ".docx", ".md"}:
        return JSONResponse(status_code=400, content={"error": f"Unsupported type: {ext}"})
    content = await file.read()
    if len(content) > 50 * 1024 * 1024:
        return JSONResponse(status_code=413, content={"error": "File exceeds 50MB limit"})
    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
        tmp.write(content)
    return index_document(tmp.name)
```

Test:
```bash
curl -X POST http://127.0.0.1:8787/index -F "file=@docs_test/sample.txt"
# Expected: {"indexed": 12, "file": "sample.txt"}
```

Then verify search returns relevant chunk for a query you know is in the document.

**Phase 5 Done When:**
- [ ] `data/` folder created and populated
- [ ] Search returns relevant chunk for a known query
- [ ] Restart Python - data still there

---

## PHASE 6 - Full RAG Pipeline (Day 4)

```python
# backend/services/llm.py
import requests
from config import OPENROUTER_API_KEY

_URL   = "https://openrouter.ai/api/v1/chat/completions"
_MODEL = "mistralai/mistral-7b-instruct"

def build_prompt(query: str, chunks: list) -> str:
    context = "\n\n".join(
        f"[Source {i+1}: {c['file_name']}]\n{c['text']}"
        for i, c in enumerate(chunks)
    )
    return (
        "Answer using ONLY the context below.\n"
        "If the answer is not present, say: 'I don't know based on the provided documents.'\n"
        "Always cite the source filename.\n\n"
        f"Context:\n{context}\n\n"
        f"Question: {query}\n\nAnswer:"
    )

def ask_llm(prompt: str) -> str:
    resp = requests.post(
        _URL,
        headers={"Authorization": f"Bearer {OPENROUTER_API_KEY}", "Content-Type": "application/json"},
        json={"model": _MODEL, "messages": [{"role": "user", "content": prompt}],
              "max_tokens": 1024, "temperature": 0.2},
        timeout=30
    )
    if resp.status_code == 401:
        raise ValueError("OpenRouter API key invalid or expired")
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]
```

Wire `/ask` route:
```python
from services.indexer import search_chunks
from services.llm import build_prompt, ask_llm

@app.post("/ask")
async def ask(body: dict):
    query = body.get("question", "").strip()
    if not query:
        return {"error": "Question is empty"}
    chunks = search_chunks(query, top_k=8)
    if not chunks:
        return {"answer": "No relevant documents found.", "sources": []}
    try:
        answer = ask_llm(build_prompt(query, chunks))
    except requests.Timeout:
        return JSONResponse(status_code=504, content={"error": "LLM request timed out"})
    sources = list(set(c["file_name"] for c in chunks))
    return {"answer": answer, "sources": sources}
```

**Phase 6 Done When:**
- [ ] Full flow: question → chunks → LLM → answer with sources
- [ ] "I don't know" returned for out-of-scope question
- [ ] Timeout and bad-key errors return readable messages

---

## PHASE 7 - Tauri UI (Day 5)

### tauri.conf.json - Two Required Entries

```json
{
  "app": {
    "security": {
      "csp": "default-src 'self'; connect-src http://127.0.0.1:8787 'self'"
    }
  },
  "bundle": {
    "externalBin": ["../backend/dist/filemind-backend"],
    "windows": {
      "webviewInstallMode": { "type": "downloadBootstrapper" }
    }
  }
}
```

> `connect-src http://127.0.0.1:8787` is mandatory. Without it, all `fetch()` calls fail with no visible error.

### API Client

```typescript
// src/api/client.ts
const BASE = "http://127.0.0.1:8787";

export async function checkHealth(): Promise<boolean> {
  try { return (await fetch(`${BASE}/health`)).ok; }
  catch { return false; }
}

export async function indexFile(file: File) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/index`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Index failed: ${res.statusText}`);
  return res.json() as Promise<{ indexed: number; file: string }>;
}

export async function askQuestion(question: string) {
  const res = await fetch(`${BASE}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) throw new Error(`Ask failed: ${res.statusText}`);
  return res.json() as Promise<{ answer: string; sources: string[] }>;
}
```

### 3 Screens - Logic Only, No Styling

**Import:** File input → `indexFile()` → show "Indexed N chunks from filename"

**Ask:** Text input + button → `askQuestion()` → loading state → show answer

**Results:** Answer text + sources list (filenames only)

Every screen polls `/health` on mount and shows "Backend offline" if it fails.

**Phase 7 Done When:**
- [ ] File upload works from UI (not just Postman)
- [ ] Answer appears in UI from a typed question
- [ ] "Backend offline" state shows when FastAPI is not running
- [ ] No console errors in Tauri DevTools

---

## PHASE 8 - Error Handling (Day 6)

### Backend Error Cases

| Scenario | Handling |
|---|---|
| Unsupported file type | 400 with message (already in /index) |
| File over 50MB | 413 with message (already in /index) |
| OpenRouter timeout | `requests.Timeout` → 504 |
| OpenRouter bad key | `resp.status_code == 401` → `ValueError` |
| No search results | Return helpful message, not empty list |
| LanceDB table missing | `_table()` creates it automatically |

### Logging - add to all service calls

```python
logger.info(f"Indexing: {file.filename}")
logger.info(f"Indexed {result['indexed']} chunks from {result['file']}")
logger.info(f"Query: {query}")
logger.info(f"Returned {len(chunks)} chunks, sources: {sources}")
logger.error(f"Parse failed for {file.filename}: {e}")
```

### UI Error States (required on every screen)

- Backend offline → "Backend is not running. Please restart the app."
- Index failed → show backend's `error` field
- Ask failed → show backend's `error` field
- Empty results → "No relevant content found for this question."
- All API calls → show spinner, disable button during request

**Phase 8 Done When:**
- [x] Upload unsupported file → friendly error, no crash
- [x] Bad OpenRouter key → readable error shown in UI
- [x] All errors appear in `logs/app.log`
- [x] UI shows error states - no blank screens

---

## PHASE 9 - Packaging (Day 7)

### Step 1 - Build Python Executable

```bash
pip install pyinstaller==6.11.0

cd backend/

pyinstaller app.py \
  --name filemind-backend \
  --onefile \
  --add-data "models:models" \
  --add-data "../config/settings.json:config" \
  --hidden-import "lancedb" \
  --hidden-import "sentence_transformers" \
  --hidden-import "tiktoken_ext.openai_public" \
  --hidden-import "tiktoken_ext" \
  --hidden-import "fitz" \
  --collect-all "sentence_transformers" \
  --collect-all "lancedb"
```

> `--hidden-import "tiktoken_ext.openai_public"` - always required, always crashes without it in packaged builds.
> `--collect-all "sentence_transformers"` - always required, contains lazy-loaded modules PyInstaller misses.

Test the executable directly before touching Tauri:
```bash
./dist/filemind-backend
# Hit http://127.0.0.1:8787/health - must return {"status":"ok"}
```

### Step 2 - Tauri Sidecar Auto-Start

`src-tauri/src/main.rs`:
```rust
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let sidecar = app.shell().sidecar("filemind-backend")
                .expect("sidecar binary not found");
            sidecar.spawn().expect("Failed to start backend");
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

`Cargo.toml`:
```toml
[dependencies]
tauri = { version = "2", features = ["shell-open"] }
```

### Step 3 - Build

```bash
npx tauri build
# Output: src-tauri/target/release/bundle/
```

### Step 4 - Test on Machine Without Python

- [ ] No Python installed
- [ ] Run installer
- [ ] App opens within 5 seconds
- [ ] `filemind-backend.exe` visible in Task Manager
- [ ] Import a PDF → indexed successfully
- [ ] Ask a question → cited answer returned
- [ ] Close and reopen → data still there
- [ ] `logs/app.log` exists and has entries

---

## TIMELINE

| Day | Phase | Key Output |
|---|---|---|
| Day 0 | Environment | Rust + Node + Python + Tauri window + model downloaded |
| Day 1 AM | Phase 1 | FastAPI running, all 4 routes respond |
| Day 1 PM | Phase 2 | TXT/PDF/DOCX/MD parsed and returning char counts |
| Day 2 | Phase 3 | Chunker with real token counts and overlap |
| Day 3 AM | Phase 4 | Embedder returning 384-dim vectors from local model |
| Day 3 PM | Phase 5 | LanceDB inserting and searching chunks |
| Day 4 | Phase 6 | Full RAG: question → answer with sources |
| Day 5 | Phase 7 | Tauri UI: 3 working screens connected to backend |
| Day 6 | Phase 8 | All error cases handled, logging active |
| Day 7 | Phase 9 | Packaged exe tested on fresh machine |

---

## DEBUGGING MATRIX

| Symptom | Check First | Check Second |
|---|---|---|
| UI fetch fails silently | `connect-src` missing in tauri.conf.json CSP | CORS middleware missing in FastAPI |
| Backend doesn't auto-start | Sidecar not wired in `main.rs` | PyInstaller output path wrong in `externalBin` |
| "Module not found" in packaged build | Missing `--hidden-import` flag | Add `--collect-all` for that package |
| App hangs on first launch | Model not bundled - downloading at runtime | `--add-data "models:models"` missing from PyInstaller |
| Data lost on app restart | Relative `./data` breaks in frozen mode | `sys.frozen` path fix missing in `config.py` |
| 422 on file upload | `python-multipart` not installed | Route signature mismatch |
| LanceDB schema error | Wrong version - must be exactly 0.13.0 | Table exists with old schema - delete `data/` and reindex |
| tiktoken crash in packaged build | `tiktoken_ext.openai_public` hidden import missing | Always required - no exceptions |
| No LLM answer | OpenRouter key expired or wrong | Request timeout under 30s |
| Hallucinated answer | `top_k` too low - increase to 10 | Chunk size too large - try 350 tokens |
| Slow indexing | Using `embed_text()` in a loop | Switch to `embed_batch()` for all bulk operations |

---

## MVP LOCK - Do Not Add in Week 1

- Login / auth
- Cloud sync
- OCR (adds 200MB+ to bundle)
- Multi-user
- Conversation memory
- Streaming responses
- Voice mode
- UI animations

---

## FINAL CHECKLIST

- [ ] All pip packages pinned with exact versions in `requirements.txt`
- [ ] Embedding model pre-downloaded into `backend/models/`
- [ ] CORS middleware present in `app.py`
- [ ] `connect-src http://127.0.0.1:8787` in tauri.conf.json CSP
- [ ] `config.py` uses `sys.frozen` path resolution
- [ ] PyInstaller command includes all `--hidden-import` and `--collect-all` flags
- [ ] Tauri sidecar configured in `main.rs`
- [ ] Error handling on every route
- [ ] File logging active from app start
- [ ] `settings.json`, `data/`, `models/` all in `.gitignore`
- [ ] Tested on machine without Python installed
