# Filemind — Claude Code Reference

Local RAG desktop app: Tauri 2 shell + React/TypeScript frontend + FastAPI Python backend.
Users import documents, ask questions, and get grounded answers with streaming token output.

---

## Architecture

```
┌──────────────────────────────────────────┐
│  Tauri shell  (Rust)                     │  wraps a WebView2 window
│  ┌────────────────────────────────────┐  │
│  │  React + Vite frontend (TypeScript)│  │  the UI
│  │  Transformers.js ONNX Web Worker   │  │  client-side embeddings
│  └────────────────────────────────────┘  │
│                                          │
│       ←→  http://127.0.0.1:8787         │
│                                          │
│  FastAPI backend  (Python 3.11)          │  parse / index / search / LLM
│    LanceDB  (vector store, local files)  │
└──────────────────────────────────────────┘
```

**Dev mode:** backend and Tauri run as separate processes you start manually.
**Production:** Tauri auto-spawns the PyInstaller-bundled backend as a child process (sidecar).
The sidecar launch is gated by `#[cfg(not(debug_assertions))]` in `src-tauri/src/lib.rs`
so it is completely skipped during `npm run tauri dev`.

---

## Running in Dev Mode

```
rag-desktop\start-dev.bat
```

Opens two terminal windows:
1. **Backend** — FastAPI + uvicorn on `http://127.0.0.1:8787`
2. **Tauri dev** — Vite HMR + Tauri shell with live reload

### Iteration rules

| What changed | Action |
|---|---|
| TypeScript / React / CSS | Nothing — Vite HMR handles it automatically |
| Python backend (`app.py`, `services/`) | Ctrl+C backend window → re-run `start-backend.bat` |
| Rust (`src-tauri/src/lib.rs`) | Stop Tauri dev → `npm run tauri dev` (Rust recompile ~30-60s) |
| `tauri.conf.json` or `Cargo.toml` | Stop Tauri dev → `npm run tauri dev` |

Backend only:
```powershell
cd rag-desktop\backend
.\start-backend.bat
# or directly:
venv\Scripts\python.exe app.py
```

---

## Production Build

### Step 1 — PyInstaller sidecar (Python → .exe)
Only needed when Python code changes.
```powershell
cd rag-desktop\backend
.\build-backend.ps1
```
Produces: `backend/dist/filemind-backend-x86_64-pc-windows-msvc.exe`

### Step 2 — Tauri build (everything → installer)
```powershell
cd rag-desktop
npm run tauri build
```
Observed timings (first build):
- Vite + TypeScript: ~8 seconds
- Rust compile (cold): ~8 minutes (~270 crates)
- Rust compile (incremental): ~1-2 minutes
- Frontend-only (no Rust changes): ~15 seconds

Outputs (both produced in one run):
```
src-tauri/target/release/bundle/nsis/Filemind_0.1.0_x64-setup.exe   (~322 MB)
src-tauri/target/release/bundle/msi/Filemind_0.1.0_x64_en-US.msi    (~323 MB)
```
Use the NSIS `.exe` for standard installs.
Size is large because it bundles the full Python runtime (~180 MB) + ONNX WASM (~24 MB).

### TypeScript in build vs dev
`npm run tauri build` runs `tsc && vite build` — strict TypeScript checking.
`npm run tauri dev` skips `tsc` — is lenient about types.
**If `tauri build` fails with type errors the dev server didn't catch, fix the types.**
Exception: `@huggingface/transformers` has volatile union types; use `as any` only for those.

---

## Stack (locked — do not change without reason)

| Layer | Tech |
|---|---|
| Desktop shell | Tauri 2 (Rust) |
| Frontend | React 18 + TypeScript + Vite |
| Embeddings | Transformers.js ONNX worker (`all-MiniLM-L6-v2`, 384-dim, quantized) |
| Vector store | LanceDB (local, file-based) |
| Backend | FastAPI + uvicorn (Python 3.11) |
| Text parsing | PyMuPDF (PDF), python-docx (DOCX), plain read (TXT/MD) |
| Chunking | tiktoken `cl100k_base`, 800 tokens, 100 overlap |
| LLM | OpenRouter API — default `meta-llama/llama-3.3-70b-instruct`, configurable |
| Sidecar bundling | PyInstaller onefile |

**Why Transformers.js and not sentence-transformers (Python)?**
PyTorch adds ~200 MB to the sidecar and requires a HuggingFace network call at startup
that silently crashes behind some firewalls. Transformers.js runs the same ONNX model
entirely in the WebView2 process — no network required after first model download.

---

## LanceDB Schema

Table name: `documents`

| Field | Type | Notes |
|---|---|---|
| `id` | string | `"{file_name}_{chunk_id}"` |
| `file_name` | string | original filename with extension |
| `chunk_id` | int32 | zero-based index within the file |
| `text` | string | raw chunk text |
| `vector` | list\<float32\>[384] | embedding from Transformers.js |
| `created_at` | string | UTC ISO timestamp |

Re-importing a file runs `table.delete(f"file_name = '{name}'")`  before `table.add()`.
This means re-import is a clean overwrite — no duplicate chunks.

Search: `top_k=8`, `score_threshold=0.7` (L2 distance).
Fallback: if all 8 results are filtered out, returns top 3 regardless of score.
Adjacent chunk deduplication in `_deduplicate()` in `app.py` before sending to LLM.

---

## Backend API Endpoints

All on `http://127.0.0.1:8787`. Port defined in `backend/config/settings.json`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Returns `{"status":"ok"}` — used by frontend health check |
| GET | `/files` | Returns `{"files": [{name, chunks}]}` — indexed files with chunk counts |
| DELETE | `/files/{file_name:path}` | Remove all chunks for a file; 404 if not found |
| POST | `/parse` | Multipart upload → `{file_name, chunks: [{chunk_id, text}]}` |
| POST | `/store` | `{file_name, chunks: [{chunk_id, text, vector}]}` → `{status, indexed, file}` |
| POST | `/ask` | `{question, vector, history}` → SSE stream |
| GET | `/settings` | Returns `{api_key: masked, model}` |
| POST | `/settings` | `{api_key?, model?}` — updates config file + in-memory vars |

### SSE Event Protocol (`/ask`)

Each line: `data: <JSON>\n\n`

| `type` | Payload fields | Meaning |
|---|---|---|
| `sources` | `sources: string[]` | file names used as context |
| `token` | `content: string` | one streamed token |
| `usage` | `prompt_tokens, completion_tokens, total_tokens` | from OpenRouter, sent after stream ends |
| `error` | `message: string` | LLM or backend error |
| `done` | — | stream complete |

---

## Frontend File Map

```
rag-desktop/src/
├── App.tsx                     # Root: tabs (import/ask/settings), health check, embedder init
├── App.css                     # Global styles + .cursor-blink keyframe
├── api/client.ts               # All fetch calls to backend (single source of truth)
├── hooks/useEmbedder.ts        # Web Worker wrapper — call embed(texts[]) → number[][]
├── workers/embedder.worker.ts  # Transformers.js pipeline, batch size 8
└── pages/
    ├── Import.tsx              # Drag/drop upload, progress, indexed file list with delete
    ├── Ask.tsx                 # Question form, multi-turn conversation, history management
    ├── Results.tsx             # Answer display, sources row, copy button, token usage
    └── Settings.tsx            # API key + model form, datalist with 12 OpenRouter presets
```

**Embedding flow:**
1. `App.tsx` → `useEmbedder` → spawns `embedder.worker.ts` via Web Worker
2. Worker loads `all-MiniLM-L6-v2` ONNX model from HuggingFace (cached after first download)
3. `embed(texts)` → worker → returns `number[][]` (one 384-dim vector per text)
4. Frontend embeds both the uploaded chunks (in `Import.tsx`) and the query (in `Ask.tsx`)
5. Backend never runs embeddings — it only stores and searches pre-computed vectors

---

## Backend File Map

```
rag-desktop/backend/
├── app.py                      # All FastAPI routes + _deduplicate() + _stream() + _free_port()
├── config.py                   # Path resolution (dev vs PyInstaller frozen), reads settings.json
├── config/settings.json        # API key, model, port, path overrides (NOT committed with real key)
├── requirements.txt            # Python dependencies
├── filemind-backend.spec       # PyInstaller spec — controls what gets bundled
├── build-backend.ps1           # Run to rebuild the sidecar .exe
└── services/
    ├── parser.py               # PDF/DOCX/TXT/MD → raw text
    ├── chunker.py              # tiktoken-based splitting → [{chunk_id, text}]
    ├── indexer.py              # LanceDB: store_chunks, vector_search, list_files, delete_file
    └── llm.py                  # OpenRouter SSE streaming: ask_llm_stream(prompt, history, usage_out)
```

**Config path resolution (`config.py`):**
- Dev (`frozen=False`): paths relative to `backend/`
- Production (`sys.frozen=True`): read-only bundle at `sys._MEIPASS`, writable data next to the `.exe`

---

## Key Conventions

**Do not mock the database in tests.** LanceDB is file-based and fast; use a temp path.

**All fetch calls live in `src/api/client.ts` only.** Pages import from there — never call `fetch` directly in a component.

**Backend port is always 8787.** Defined in `config/settings.json`. `app.py` auto-kills any conflicting process on startup.

**Embedding batch size is 8.** The ONNX worker processes texts in batches of 8.
Do not increase this — it causes `std::bad_alloc` inside the WASM runtime on large files.

**Re-import is a clean overwrite.** `store_chunks` deletes the file's existing rows before inserting.
This is intentional — do not add a "skip if exists" check.

**`@huggingface/transformers` types are volatile.** The pipeline return type is a union of all task types.
Use `let extractor: any = null` and `as any` for option objects in `embedder.worker.ts` — do not fight the types here.

**Sidecar is skipped in dev.** `lib.rs` uses `#[cfg(not(debug_assertions))]`.
Never remove this guard — it would break `npm run tauri dev` by double-starting the backend.

---

## Common Pitfalls

**Settings 404 after editing `app.py`:** The backend must be restarted to pick up new endpoints.
Stop the backend window and re-run `start-backend.bat`.

**`npm run tauri build` type errors the dev server didn't show:** Fix the types. Do not use `--skipLibCheck` or skip `tsc`.

**PyInstaller sidecar not found:** Ensure `build-backend.ps1` was run and produced
`backend/dist/filemind-backend-x86_64-pc-windows-msvc.exe` before running `npm run tauri build`.

**"Backend offline" on installed app first launch:** PyInstaller onefile extracts to a temp dir
on every launch (~5-15 seconds). The frontend health check polls every 30 seconds — wait for the green dot.

**Bundle identifier warning (`com.filemind.app`):** Tauri warns that `.app` conflicts with macOS bundle
extension. Safe to ignore on Windows. Fix before shipping a macOS build.

---

## Config & Data Locations

### Dev
| What | Path |
|---|---|
| API key / model | `rag-desktop/backend/config/settings.json` |
| Vector DB | `rag-desktop/backend/data/` |
| Logs | `rag-desktop/backend/logs/app.log` |

### Installed (production)
| What | Path |
|---|---|
| App binary | `C:\Program Files\Filemind\` |
| Vector DB | next to installed `.exe` in `data/` |
| Logs | next to installed `.exe` in `logs/` |
