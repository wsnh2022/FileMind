# FILEMIND - Desktop RAG App

A local RAG (Retrieval-Augmented Generation) desktop app built with Tauri + React + TypeScript (frontend) and FastAPI + LanceDB (backend).

Import documents → ask questions → get grounded, streaming answers with source citations.

---

## Features

- **Folder & file import** — drag files or folders (including nested subfolders) onto the drop zone, or use Add Files / Add Folder buttons; review a queue before processing
- **Client-side embeddings** — `all-MiniLM-L6-v2` via Transformers.js (no Python ML dependencies)
- **Hybrid search** — BM25 + vector search merged via Reciprocal Rank Fusion
- **Query rewriting** — vague questions are rephrased into keyword-rich queries before retrieval
- **LLM reranking** — top results re-scored for relevance before being sent to the LLM
- **Source excerpt highlighting** — click any source chip to see the exact chunk used in the answer
- **Streaming responses** — tokens stream word by word with a blinking cursor
- **Conversation history** — multi-turn context with a Clear button
- **Settings UI** — change API key and model without editing JSON
- **Delete from index** — remove any indexed file with one click

---

## Dev Quick Start

### Start both at once
```
rag-desktop\start-dev.bat
```
Opens two terminal windows — backend (FastAPI on port 8787) and Tauri frontend (Vite HMR). This is the normal way to develop.

### Or start them separately

**Backend only:**
```
rag-desktop\backend\start-backend.bat
```

**Frontend only (backend already running):**
```
rag-desktop\start-tauri-dev.bat
```

### When to restart what

| What changed | Action |
|---|---|
| TypeScript / React / CSS | Nothing — Vite HMR handles it automatically |
| Python backend (`app.py`, `services/`) | Ctrl+C backend window → re-run `start-backend.bat` |
| Rust (`src-tauri/src/lib.rs`) | Stop Tauri dev → `npm run tauri dev` (~30–60s recompile) |

---

## Project Structure

```
rag-desktop/
├── backend/                  # Python FastAPI backend
│   ├── app.py                # All routes + /ask pipeline
│   ├── config.py             # Reads config/settings.json
│   ├── config/
│   │   └── settings.json     # API key, port, paths
│   ├── services/
│   │   ├── chunker.py        # Token-based chunking (800 tokens, 100 overlap)
│   │   ├── indexer.py        # LanceDB: store, search, list, delete
│   │   ├── llm.py            # OpenRouter streaming (Llama 3.3 70B default)
│   │   ├── parser.py         # PDF / DOCX / TXT / MD parsing
│   │   └── retriever.py      # BM25, RRF merge, query rewrite, LLM rerank
│   ├── data/                 # LanceDB database (auto-created)
│   ├── build-backend.ps1     # PyInstaller sidecar build script
│   └── start-backend.bat     # Dev launcher
├── src/                      # React + TypeScript frontend
│   ├── api/client.ts         # All fetch calls (single source of truth)
│   ├── hooks/useEmbedder.ts  # Web Worker wrapper for embeddings
│   ├── workers/              # Transformers.js ONNX worker
│   └── pages/
│       ├── Import.tsx        # File/folder upload, queue review, indexed file list
│       ├── Ask.tsx           # Question form + conversation thread
│       ├── Results.tsx       # Answer display + source excerpts
│       └── Settings.tsx      # API key + model selector
├── src-tauri/                # Tauri shell (Rust)
├── start-dev.bat             # Combined launcher (recommended)
└── start-tauri-dev.bat       # Frontend-only launcher
```

---

## Configuration

Edit `backend/config/settings.json` or use the Settings tab in the app:

| Key | Description |
|---|---|
| `openrouter_api_key` | Your OpenRouter API key |
| `model` | LLM model ID (default: `meta-llama/llama-3.3-70b-instruct`) |
| `backend_port` | FastAPI port (default: `8787`) |
| `db_path` | LanceDB database path (default: `./data`) |

---

## Production Build

```powershell
# Step 1 — build the Python sidecar (only needed when Python code changes)
cd rag-desktop\backend
.\build-backend.ps1

# Step 2 — build the full Tauri installer
cd rag-desktop
npm run tauri build
```

Outputs: `src-tauri/target/release/bundle/nsis/Filemind_*_x64-setup.exe` (~322 MB, includes Python runtime + ONNX model).

---

## Notes

- **Re-importing a file** overwrites its existing chunks cleanly — no duplicates.
- **Embeddings run client-side** in a Web Worker — no Python ML packages, no network call after first model download.
- **Each `/ask` runs 3 LLM calls**: query rewrite → rerank → answer stream. Expect ~2–5s before the first token.
- **No API key?** Get one free at [openrouter.ai](https://openrouter.ai) and enter it in the Settings tab.
