# Filemind - Development Guide

Complete reference for running, changing, and building Filemind from source.

---

## How the App Is Structured

Filemind has **three layers** that run independently:

```
┌─────────────────────────────────────────┐
│  Tauri shell  (Rust)                    │  ← wraps the WebView window
│  ┌───────────────────────────────────┐  │
│  │  React + Vite frontend (TS)       │  │  ← the UI you see
│  │  Transformers.js ONNX worker      │  │  ← runs embeddings client-side
│  └───────────────────────────────────┘  │
│                                         │
│  ← talks to →  http://127.0.0.1:8787   │
│                                         │
│  FastAPI backend  (Python)              │  ← parse, index, LLM, search
│    LanceDB  (vector store)              │
└─────────────────────────────────────────┘
```

- **In dev mode** - backend and frontend run as separate processes you manage manually.
- **In production** - Tauri launches the PyInstaller-bundled backend automatically as a child process (sidecar).

---

## Prerequisites

Install these once before anything else:

| Tool | Version | Download |
|------|---------|----------|
| Node.js | 18 or 20 LTS | nodejs.org |
| Rust + Cargo | stable | rustup.rs → `rustup-init.exe` |
| Python | 3.11 | python.org (check "Add to PATH") |
| Visual Studio Build Tools | 2022 | Required by Rust on Windows - install workload **"Desktop development with C++"** |

Verify installs:
```powershell
node --version       # v18.x or v20.x
rustc --version      # rustc 1.7x.x
python --version     # Python 3.11.x
cargo --version      # cargo 1.7x.x
```

---

## First-Time Setup

Run these once after cloning:

```powershell
# 1. Install JS dependencies
cd rag-desktop
npm install

# 2. Create Python virtual environment
cd backend
python -m venv venv
venv\Scripts\pip install -r requirements.txt

# 3. Set your OpenRouter API key
#    Edit backend\config\settings.json:
#    { "openrouter_api_key": "sk-or-v1-..." }
```

---

## Running in Dev Mode

**One command - double-click or run in terminal:**
```
rag-desktop\start-dev.bat
```

This opens two windows:
1. **Backend terminal** - FastAPI + uvicorn on port 8787
2. **Tauri dev window** - the app UI with Vite hot-reload

### What runs where

| Process | Port / Path | Started by |
|---------|------------|-----------|
| FastAPI (Python) | `http://127.0.0.1:8787` | start-dev.bat → start-backend.bat |
| Vite dev server | `http://localhost:1420` | start-dev.bat → `npm run tauri dev` |
| Tauri shell | wraps Vite URL | `npm run tauri dev` |

### Iterating during dev

| What you changed | What to do |
|-----------------|-----------|
| TypeScript / React / CSS | Nothing - Vite HMR reloads instantly |
| Python backend code | Ctrl+C the backend terminal → re-run `start-backend.bat` |
| Rust (`src-tauri/src/`) | Stop tauri dev → re-run `npm run tauri dev` (full Rust recompile, ~30-60s) |
| `tauri.conf.json` | Stop tauri dev → re-run `npm run tauri dev` |

### Running backend alone (for API testing)
```powershell
cd rag-desktop\backend
.\start-backend.bat
# or directly:
venv\Scripts\python.exe app.py
```

---

## Production Build - Step by Step

The production build bundles everything into a Windows installer (`.exe`).

### Step 1 - Build the Python backend sidecar

The Python backend must be compiled into a standalone `.exe` using PyInstaller.
This is the slow step (~3-4 minutes, done once).

```powershell
cd rag-desktop\backend
.\build-backend.ps1
```

What this does internally:
1. Activates the Python venv
2. Runs PyInstaller with `filemind-backend.spec`
3. Produces `dist\filemind-backend.exe`
4. Copies it to `dist\filemind-backend-x86_64-pc-windows-msvc.exe`
   (Tauri requires the target-triple suffix to identify the platform)

> **Why the triple suffix?**
> Tauri supports cross-compilation for multiple platforms. It locates sidecars
> by appending the current platform's "target triple" to the binary name.
> On Windows x64 that triple is `x86_64-pc-windows-msvc`.

You only need to rebuild the backend sidecar when Python code changes.
If you only changed the frontend (TypeScript/React), skip to Step 2.

### Step 2 - Build the Tauri app

```powershell
cd rag-desktop
npm run tauri build
```

This does three things in order:
1. **TypeScript + Vite build** (`tsc && vite build`) - type-checks the entire codebase strictly,
   then compiles React/TypeScript to static files in `dist/` (~8 seconds)
2. **Rust compile** - builds the Tauri shell in release mode
   - First build (cold): **~8 minutes** — Cargo downloads and compiles ~270 crates
   - Incremental rebuild (only Rust changed): **~1-2 minutes**
   - Frontend-only rebuild (no Rust changes): **~10-15 seconds**
3. **Bundle** - downloads WiX and NSIS packaging tools automatically, then produces two installers

> **TypeScript note:** `npm run tauri build` runs `tsc` (strict type checking) before Vite.
> The dev server (`npm run tauri dev`) skips `tsc` and is more lenient.
> If `tauri build` fails with type errors that the dev server didn't catch, fix the types —
> do not use `// @ts-ignore` unless the type definition itself is wrong (e.g. volatile
> third-party `@types` packages like `@huggingface/transformers`).

### Step 3 - Find your installers

Tauri produces **two installer formats** in the same build:

| Format | Path | Size |
|--------|------|------|
| NSIS (recommended) | `src-tauri\target\release\bundle\nsis\Filemind_0.1.0_x64-setup.exe` | ~322 MB |
| MSI | `src-tauri\target\release\bundle\msi\Filemind_0.1.0_x64_en-US.msi` | ~323 MB |

Use the **NSIS `.exe`** for standard installs — it has a friendlier installer UI.
The MSI is for enterprise/GPO deployment.

> **Why ~320 MB?** The installer bundles the full Python runtime (PyInstaller onefile, ~180 MB)
> and the ONNX WebAssembly runtime (`ort-wasm-simd-threaded.wasm`, ~24 MB raw).
> This is expected — there are no external dependencies the user needs to install.

Double-click the setup `.exe` to install. Filemind will appear in your Start menu.

---

## How the Sidecar Works in Production

When a user launches the installed app:

1. Tauri opens the window and loads the bundled frontend
2. Tauri automatically starts `filemind-backend.exe` as a child process
   - The `.exe` is a self-contained Python runtime (~180 MB, PyInstaller onefile)
   - On first launch it extracts to a temp directory (~5-10 seconds)
   - Subsequent launches re-extract each time (this is a known PyInstaller limitation)
3. The frontend's health check detects the backend is up, UI becomes active
4. When the user closes the app, Tauri terminates the backend process

In dev mode the sidecar is **disabled** (`#[cfg(not(debug_assertions))]` in `lib.rs`),
so you manage the backend manually.

---

## Project Structure

```
FILEMIND/
├── CLAUDE.md                       # Claude Code project instructions
└── rag-desktop/
    ├── src/                        # React frontend (TypeScript)
    │   ├── App.tsx                 # Root: tabs, health check, embedder init
    │   ├── App.css                 # Global styles
    │   ├── pages/
    │   │   ├── Import.tsx          # File/folder upload, queue review, indexed file list
    │   │   ├── Ask.tsx             # Question form + multi-turn conversation thread
    │   │   ├── Results.tsx         # Answer display, clickable source excerpts, token usage
    │   │   └── Settings.tsx        # API key + model selector
    │   ├── api/client.ts           # All fetch calls to the backend (single source of truth)
    │   ├── hooks/useEmbedder.ts    # Web Worker wrapper for Transformers.js embeddings
    │   └── workers/embedder.worker.ts  # ONNX worker: all-MiniLM-L6-v2 (384-dim, quantized)
    │
    ├── src-tauri/                  # Rust / Tauri config
    │   ├── src/lib.rs              # Sidecar launch (release only, gated by cfg(not(debug_assertions)))
    │   ├── tauri.conf.json         # App name, window size, CSP, bundle config
    │   ├── capabilities/default.json  # Shell permissions for sidecar
    │   └── Cargo.toml              # Rust dependencies
    │
    ├── backend/                    # Python FastAPI backend
    │   ├── app.py                  # All HTTP endpoints + /ask pipeline (6-stage)
    │   ├── config.py               # Path resolution (dev vs PyInstaller frozen)
    │   ├── config/settings.json    # API key, model, port (dev only)
    │   ├── services/
    │   │   ├── parser.py           # PDF/DOCX/TXT/MD text extraction
    │   │   ├── chunker.py          # tiktoken chunking (800 tokens, 100 overlap)
    │   │   ├── indexer.py          # LanceDB: store, vector search, list, delete, get_all_chunks
    │   │   ├── llm.py              # OpenRouter SSE streaming (build_prompt, ask_llm_stream)
    │   │   └── retriever.py        # Phase 2: BM25, RRF merge, query rewrite, LLM rerank
    │   ├── filemind-backend.spec   # PyInstaller build spec
    │   ├── build-backend.ps1       # Run to rebuild the sidecar .exe
    │   ├── requirements.txt        # Python dependencies (pinned)
    │   └── data/                   # LanceDB vector store (gitignored)
    │
    ├── PHASES.md                   # Product roadmap (Phases 1-4)
    ├── DEVELOPMENT.md              # This file
    ├── start-dev.bat               # Start backend + frontend together (recommended)
    ├── start-tauri-dev.bat         # Frontend only launcher
    ├── package.json                # npm scripts
    └── vite.config.ts              # Vite + Tauri dev server config
```

---

## Config & Data Locations

### Dev mode
| What | Path |
|------|------|
| API key / model | `backend/config/settings.json` |
| Vector database | `backend/data/` |
| Backend logs | `backend/logs/app.log` |

### Installed (production)
| What | Path |
|------|------|
| App files | `C:\Program Files\Filemind\` |
| Vector database | next to the installed `.exe` in `data/` |
| Backend logs | next to the installed `.exe` in `logs/` |

---

## Common Issues

**Warning: bundle identifier ends with `.app`**
`tauri.conf.json` uses identifier `com.filemind.app`. Tauri warns that `.app` conflicts with
the macOS application bundle extension. Safe to ignore on Windows. If you ever ship a macOS
build, change the identifier to `com.filemind.desktop` or similar.

**"Backend offline" on first launch after installing**
The PyInstaller sidecar takes 5-15 seconds to extract on first run. Wait for it - the status dot will turn green.

**Port 8787 already in use**
`app.py` auto-kills the conflicting process. If it still fails, run:
```powershell
netstat -ano | findstr :8787
taskkill /F /PID <pid>
```

**`npm run tauri build` fails with Rust errors**
Usually a missing Visual Studio Build Tools component. Open Visual Studio Installer → Modify → ensure "Desktop development with C++" is installed.

**PyInstaller build fails**
Run with verbose output to see the exact error:
```powershell
cd backend
venv\Scripts\python.exe -m PyInstaller filemind-backend.spec --noconfirm --log-level DEBUG
```

**Embedder shows "Loading..." forever**
The ONNX model is downloaded on first run from HuggingFace. Requires internet on first launch. Check the browser console in Tauri dev tools (right-click → Inspect) for errors.

---

## Rebuilding After Changes

| Changed | Command |
|---------|---------|
| Python only | `cd backend && .\build-backend.ps1` then `npm run tauri build` |
| Frontend only | `npm run tauri build` (skip build-backend) |
| Both | `cd backend && .\build-backend.ps1 && cd .. && npm run tauri build` |
| Dev only (no build) | Restart `start-backend.bat` (Python) or let Vite HMR handle it (frontend) |
