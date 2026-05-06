# FILEMIND - Product Roadmap

## Current State (Done - MVP complete as of 2026-04-30)
- Bulk file upload (PDF, DOCX, TXT, MD) with per-file chunk count display
- Token-based chunking (800 tokens, 100 overlap)
- Client-side embeddings (all-MiniLM-L6-v2 via Transformers.js)
- LanceDB vector store with similarity threshold + deduplication
- LLM answer generation (Llama 3.3 70B via OpenRouter)
- Clean grounded prompt with inline filename citations
- Re-import overwrites cleanly (no duplicates)
- Dev launcher scripts (start-dev.bat)

---

## Phase 1 - MVP Polish ✅ COMPLETE

- [x] **Delete file from index** - × button per file, DELETE /files/{name} endpoint
- [x] **Streaming LLM response** - tokens stream word by word with blinking cursor
- [x] **Settings UI** - change API key + model (dropdown + free text) without editing JSON
- [x] **Copy answer button** - copies answer text with "Copied!" feedback
- [x] **Conversation history** - multi-turn context with Clear button
- [x] **Token usage display** - prompt / completion / total tokens shown per answer
- [x] **Chunk count per file** - shown as pill badge in the indexed files list

---

## Phase 2 - Answer Quality ✅ COMPLETE
> Making answers noticeably better and more trustworthy.

- [x] **Source excerpt highlighting** - show the exact chunk text that was cited alongside the answer
- [x] **Hybrid search (BM25 + vector)** - keyword search catches exact terms vector misses (names, codes, acronyms)
- [x] **Query rewriting** - rephrase vague queries before retrieval for better chunk matching
- [x] **Cross-encoder reranking** - re-score top-K results with a smarter model before sending to LLM

---

## Phase 3 - Power Features
> Expanding what the app can ingest and how it's used.

- [ ] **URL ingestion** - paste a link, scrape and index the page
- [ ] **YouTube transcript** - paste a YouTube URL, index the transcript
- [ ] **Folder watch** - drop files into a watched folder and auto-index
- [ ] **Multiple workspaces** - separate knowledge bases (work vs personal vs research)
- [ ] **Local LLM via Ollama** - fully offline mode, no API key needed

---

## Phase 4 - Distribution
> Shipping to others beyond personal use.

- [ ] **Onboarding flow** - first-run setup wizard (enter API key, download model)
- [ ] **Auto-updater** - push new versions via Tauri updater
- [ ] **Export / import index** - backup and restore the full knowledge base

---

## Priority Order (Recommended)
1. Delete file
2. Streaming responses
3. Conversation history
4. Source excerpts
