# FILEMIND Implementation Plan

## Context
Building a RAG desktop app (Filemind) from a blank repo. The PRD at `FILEMIND-PRD.md` specifies the full stack, exact version pins, and 9 phases. Zero application code exists — only the PRD, README, LICENSE, and `.gitattributes` are committed. All code will live under `rag-desktop/` in the repo root.

---

## Phase Order (strict dependencies — do not skip ahead)

```
Phase 0 → Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6 → Phase 7 → Phase 8 → Phase 9
```

Phases 3 and 4 (chunker, embedder) can be built in parallel once Phase 2 is done.

---

## Phase 0A — Install System Prerequisites (User does manually — nothing can be automated here)

Install in this order. Each one must succeed before the next.

1. **Rust** — https://rustup.rs/ → download and run `rustup-init.exe`
   ```bash
   rustup default stable
   rustup update
   rustc --version   # must show 1.77+
   ```

2. **Node 20 LTS** — https://nodejs.org/ → download the LTS installer
   ```bash
   node --version    # must show 20.x
   ```

3. **Python 3.11.x** — https://python.org → pick 3.11.x specifically (NOT 3.12 — breaks torch/transformers silently)
   ```bash
   py -3.11 --version   # must show 3.11.x
   ```

4. **Tauri CLI**
   ```bash
   npm install -g @tauri-apps/cli
   ```

> First `npx tauri dev` compile takes 5–10 minutes on Windows — Rust is building all Tauri deps from source.

---

## Phase 0B — Project Scaffold

**Files to create:**

1. `.gitignore` at repo root:
```
rag-desktop/backend/venv/
rag-desktop/backend/data/
rag-desktop/backend/models/
rag-desktop/backend/logs/
rag-desktop/config/settings.json
rag-desktop/node_modules/
rag-desktop/dist/
rag-desktop/src-tauri/target/
__pycache__/
*.py[cod]
```

2. `rag-desktop/backend/requirements.txt` (exact pins from PRD):
```
fastapi==0.115.6
uvicorn==0.32.1
lancedb==0.13.0
sentence-transformers==3.3.1
PyMuPDF==1.24.14
python-docx==1.1.2
tiktoken==0.7.0
requests==2.32.3
python-multipart==0.0.12
pyinstaller==6.11.0
pyarrow
```
Note: `pyarrow` has no version pin — LanceDB 0.13.0 pulls a compatible version; pinning causes conflicts.

3. `rag-desktop/backend/config.py` — the `sys.frozen` path fix is critical for packaging:
```python
import json, sys, os
from pathlib import Path

def get_base_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(__file__)

BASE_DIR = Path(get_base_dir())
CONFIG_PATH = BASE_DIR.parent / "config" / "settings.json"

with open(CONFIG_PATH) as f:
    _cfg = json.load(f)

OPENROUTER_API_KEY = _cfg["openrouter_api_key"]
BACKEND_PORT       = _cfg.get("backend_port", 8787)
MODEL_PATH         = str(BASE_DIR / _cfg.get("model_path", "./models"))
DB_PATH            = str(BASE_DIR / _cfg.get("db_path", "./data"))
```

4. `rag-desktop/config/settings.json` (gitignored template):
```json
{
  "openrouter_api_key": "sk-or-YOUR-KEY-HERE",
  "backend_port": 8787,
  "model_path": "./models",
  "db_path": "./data"
}
```

5. Directories to create: `rag-desktop/backend/services/`, `rag-desktop/backend/data/`, `rag-desktop/backend/models/`, `rag-desktop/backend/logs/`, `rag-desktop/config/`, `rag-desktop/docs_test/`, `rag-desktop/builds/`

**User does manually:**
- `py -3.11 -m venv venv` + `pip install -r requirements.txt` in `backend/`
- Download model: `python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2', cache_folder='./models')"`
- `npm create tauri-app@latest .` in `rag-desktop/` (interactive — choose React, TypeScript, Vite)
- Put real OpenRouter API key in `settings.json`

**Verify:** `python -c "import fitz; import lancedb; from sentence_transformers import SentenceTransformer; print('OK')"` → no errors

---

## Phase 1 — FastAPI Skeleton

**File:** `rag-desktop/backend/app.py`  
**File:** `rag-desktop/backend/services/__init__.py` (empty, makes it a package)

Key points:
- CORS middleware with `allow_origins=["*"]` — required, Tauri runs on a different origin
- Global exception handler returns JSON, never bare 500
- 4 routes: `GET /health`, `POST /index`, `POST /search`, `POST /ask` (stubs initially)
- Logging to both `logs/app.log` and stdout from startup

**Verify:** All 4 routes return 200; `logs/app.log` created

---

## Phase 2 — File Parser

**File:** `rag-desktop/backend/services/parser.py`

- Supports: `.txt`, `.pdf`, `.docx`, `.md`
- PDF: `import fitz` (never `import pymupdf`)
- Returns: `{"file_name", "extension", "chars", "text"}`
- Wire into `/index`: validate type (400 on unsupported), validate size (413 over 50MB), write to tempfile, call `parse_file()`, cleanup tempfile in `finally`

**Verify:** Each file type returns non-zero char count; `.png` upload → 400

---

## Phase 3 — Chunker

**File:** `rag-desktop/backend/services/chunker.py`

- `tiktoken.get_encoding("cl100k_base")`
- `CHUNK_SIZE = 500`, `OVERLAP = 75`
- Returns list of `{"chunk_id", "file_name", "text", "token_count"}`

**Verify:** Overlap check — last ~75 tokens of chunk N appear in chunk N+1; no empty chunks

---

## Phase 4 — Embedder

**File:** `rag-desktop/backend/services/embedder.py`

- Model loaded once at module import time (not per-request)
- `embed_text(str) → list` for query-time
- `embed_batch(list) → list` for bulk indexing (always use for indexing, never loop `embed_text`)
- `normalize_embeddings=True`, `batch_size=32`

**Verify:** 384-dim output; batch of 20 < 5 seconds; model loads from local `models/` (no network)

---

## Phase 5 — LanceDB Indexer

**File:** `rag-desktop/backend/services/indexer.py`

- PyArrow schema must exactly match LanceDB 0.13.0 API:
  ```python
  pa.field("vector", pa.list_(pa.float32(), 384))
  ```
- `_table()` creates table if not exists — no manual migration needed
- `index_document(file_path)` chains parser → chunker → embed_batch → table.add()
- `search_chunks(query, top_k=8)` embeds query then calls `table.search().limit().to_list()`
- Wire into `/index` and `/search` routes

**Verify:** `data/` folder created; search returns relevant chunk; restart Python → data still there

---

## Phase 6 — LLM / RAG Pipeline

**File:** `rag-desktop/backend/services/llm.py`

- OpenRouter endpoint: `https://openrouter.ai/api/v1/chat/completions`
- Model: `mistralai/mistral-7b-instruct`
- Prompt: context-only, cites sources, "I don't know" if not in docs
- Error handling: 401 → `ValueError("OpenRouter API key invalid")`, `Timeout` → caught at route level → 504
- Wire `/ask` route: search_chunks → build_prompt → ask_llm → return answer + sources list

**Verify:** Full flow works; out-of-scope question returns "I don't know"; bad key → readable 401; timeout → 504

---

## Phase 7 — Tauri UI

**Files to create:**
- `rag-desktop/src/api/client.ts` — `checkHealth()`, `indexFile()`, `askQuestion()`, `BASE = "http://127.0.0.1:8787"`
- `rag-desktop/src/pages/Import.tsx` — file input, polls health on mount, shows chunk count or error
- `rag-desktop/src/pages/Ask.tsx` — textarea + button, shows answer + sources list
- `rag-desktop/src/pages/Results.tsx` — reusable answer+sources display component
- `rag-desktop/src/App.tsx` — simple tab nav between Import and Ask

**Critical tauri.conf.json changes:**
```json
"security": {
  "csp": "default-src 'self'; connect-src http://127.0.0.1:8787 'self'; style-src 'self' 'unsafe-inline'"
},
"bundle": {
  "externalBin": ["../backend/dist/filemind-backend"]
}
```
Missing `connect-src http://127.0.0.1:8787` → all fetch() calls silently fail.

**Verify:** Upload works from UI; answer shows in UI; "Backend offline" shown when FastAPI stopped; F12 → no console errors

---

## Phase 8 — Error Hardening

- Log every index/ask/error to `logs/app.log`
- UI: spinner + disabled button during requests; green success, red error, never blank screen
- Backend: verify all 7 error cases: unsupported type (400), oversized file (413), empty question (400), bad API key (401), LLM timeout (504), no results (200 with message), schema mismatch (delete `data/` and re-index)

---

## Phase 9 — Packaging

**PyInstaller command (Git Bash):**
```bash
pyinstaller app.py \
  --name filemind-backend --onefile \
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
`tiktoken_ext.openai_public` hidden import is mandatory — packaged build crashes without it.

**main.rs sidecar auto-start:**
```rust
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            app.shell().sidecar("filemind-backend")
                .expect("sidecar not found")
                .spawn().expect("Failed to start backend");
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

**Final test:** Install on machine without Python. Index a PDF. Ask a question. Close and reopen — data persists.

---

## Critical Gotchas (silent failures if missed)

| # | Gotcha | Consequence |
|---|--------|-------------|
| 1 | `python-multipart` not installed | File uploads silently return 422 |
| 2 | CORS middleware missing in app.py | All UI fetch() fail with no visible error |
| 3 | `connect-src 8787` missing in CSP | Same as #2, different root cause |
| 4 | `sys.frozen` missing in config.py | Packaged build loses all data on restart |
| 5 | `tiktoken_ext.openai_public` not in hidden-import | Packaged build crashes on first chunk |
| 6 | `--collect-all sentence_transformers` missing | Model load fails in packaged build |
| 7 | Python 3.12 instead of 3.11 | `torch`/`transformers` silent failures |
| 8 | LanceDB != 0.13.0 | Completely different API, fails immediately |
| 9 | `import pymupdf` instead of `import fitz` | ImportError |
| 10 | `services/__init__.py` missing | All `from services.X import ...` fail |

---

## Files Modified Per Phase

| Phase | Files Created/Modified |
|-------|----------------------|
| 0 | `.gitignore`, `backend/requirements.txt`, `backend/config.py`, `config/settings.json` |
| 1 | `backend/app.py`, `backend/services/__init__.py` |
| 2 | `backend/services/parser.py`, `backend/app.py` (update /index) |
| 3 | `backend/services/chunker.py` |
| 4 | `backend/services/embedder.py` |
| 5 | `backend/services/indexer.py`, `backend/app.py` (update /index, /search) |
| 6 | `backend/services/llm.py`, `backend/app.py` (update /ask) |
| 7 | `src/api/client.ts`, `src/pages/Import.tsx`, `src/pages/Ask.tsx`, `src/pages/Results.tsx`, `src/App.tsx`, `src-tauri/tauri.conf.json` |
| 8 | `backend/app.py` (logging), UI components (error states) |
| 9 | `backend/services/` (PyInstaller), `src-tauri/src/main.rs`, `src-tauri/Cargo.toml` |