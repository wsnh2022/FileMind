import logging
import tempfile
import os
import sys
from pathlib import Path
from contextlib import asynccontextmanager


def _mark(step: str) -> None:
    _dir = Path(os.path.dirname(sys.executable if getattr(sys, "frozen", False) else __file__))
    try:
        with open(_dir / "startup.log", "a") as _f:
            _f.write(step + "\n")
    except Exception:
        pass


_mark("python_started")

from config import BACKEND_PORT, LOG_DIR as _LOG_DIR
_mark("config_ok")

LOG_DIR = Path(_LOG_DIR)
LOG_DIR.mkdir(exist_ok=True)
_mark("log_dir_created")

class _NoHealthFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return "GET /health" not in record.getMessage()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_DIR / "app.log"),
        logging.StreamHandler(),
    ],
)
logging.getLogger("uvicorn.access").addFilter(_NoHealthFilter())
logger = logging.getLogger(__name__)
_mark("logging_ok")

import json as _json

from fastapi import FastAPI, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
_mark("fastapi_ok")

from services.parser import SUPPORTED_EXTENSIONS, MAX_FILE_SIZE
_mark("parser_ok")

from config import CONFIG_PATH
from services.indexer import parse_document, store_chunks, vector_search, get_all_chunks, list_files, list_files_with_counts, delete_file
_mark("indexer_ok")

from services.llm import build_prompt, ask_llm_stream
from services.retriever import bm25_search, rrf_merge, rewrite_query, llm_rerank
_mark("all_imports_ok")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Filemind backend starting on port %s", BACKEND_PORT)
    yield
    logger.info("Filemind backend shutting down")


app = FastAPI(title="Filemind Backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled error on %s: %s", request.url.path, exc, exc_info=True)
    return JSONResponse(status_code=500, content={"error": str(exc)})


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/files")
async def files():
    return {"files": list_files_with_counts()}


@app.get("/settings")
async def get_settings():
    with open(CONFIG_PATH) as f:
        cfg = _json.load(f)
    key = cfg.get("openrouter_api_key", "")
    masked = ("•" * max(0, len(key) - 4)) + key[-4:] if len(key) > 4 else key
    return {"api_key": masked, "model": cfg.get("model", "meta-llama/llama-3.3-70b-instruct")}


@app.post("/settings")
async def save_settings(body: dict):
    import services.llm as _llm
    with open(CONFIG_PATH) as f:
        cfg = _json.load(f)
    if "api_key" in body and body["api_key"] and not body["api_key"].startswith("•"):
        cfg["openrouter_api_key"] = body["api_key"]
        _llm.OPENROUTER_API_KEY = body["api_key"]
    if "model" in body and body["model"]:
        cfg["model"] = body["model"]
        _llm._MODEL = body["model"]
    with open(CONFIG_PATH, "w") as f:
        _json.dump(cfg, f, indent=2)
    logger.info("Settings updated")
    return {"ok": True}


@app.delete("/files/{file_name:path}")
async def delete_file_endpoint(file_name: str):
    from urllib.parse import unquote
    name = unquote(file_name)
    if not delete_file(name):
        return JSONResponse(status_code=404, content={"error": f"File not found in index: {name}"})
    return {"deleted": name}


@app.post("/parse")
async def parse(file: UploadFile = File(...)):
    """Parse file into chunks. Frontend embeds them with Transformers.js."""
    ext = Path(file.filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return JSONResponse(
            status_code=400,
            content={"error": f"Unsupported file type: '{ext}'. Allowed: {sorted(SUPPORTED_EXTENSIONS)}"},
        )

    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        return JSONResponse(status_code=413, content={"error": "File exceeds 50 MB limit"})

    logger.info("Parsing: %s", file.filename)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(contents)
            tmp_path = tmp.name
        result = parse_document(tmp_path, original_name=file.filename)
        logger.info("Parsed %d chunks from %s", len(result["chunks"]), result["file_name"])
        return result
    except Exception as e:
        logger.error("Parse failed for %s: %s", file.filename, e, exc_info=True)
        return JSONResponse(status_code=500, content={"error": f"Failed to parse '{file.filename}': {e}"})
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.unlink(tmp_path)


@app.post("/store")
async def store(body: dict):
    """Store pre-embedded chunks. Vectors come from Transformers.js on the frontend."""
    file_name = body.get("file_name", "").strip()
    chunks = body.get("chunks", [])
    if not file_name:
        return JSONResponse(status_code=400, content={"error": "file_name is required"})
    if not chunks:
        return JSONResponse(status_code=400, content={"error": "chunks must be non-empty"})
    try:
        result = store_chunks(file_name, chunks)
        return {"status": "ok", "indexed": result["indexed"], "file": result["file"]}
    except Exception as e:
        logger.error("Store failed for %s: %s", file_name, e, exc_info=True)
        return JSONResponse(status_code=500, content={"error": str(e)})


def _deduplicate(chunks: list) -> list:
    """Drop adjacent chunks (same file, consecutive chunk_id) - keep the closer one."""
    seen: dict[tuple, dict] = {}
    for c in chunks:  # already sorted by distance (closest first)
        key = (c["file_name"], c["chunk_id"])
        if key not in seen:
            seen[key] = c
    result: list[dict] = []
    for c in seen.values():
        file, cid = c["file_name"], c["chunk_id"]
        included_keys = {(r["file_name"], r["chunk_id"]) for r in result}
        if (file, cid - 1) in included_keys or (file, cid + 1) in included_keys:
            continue  # adjacent chunk already included; skip to avoid duplicated overlap text
        result.append(c)
    return result


@app.post("/ask")
async def ask(body: dict):
    question = body.get("question", "").strip()
    vector = body.get("vector")
    history = body.get("history") or []
    if not question:
        return JSONResponse(status_code=400, content={"error": "Question is empty"})
    if not vector or not isinstance(vector, list):
        return JSONResponse(status_code=400, content={"error": "vector is required (embed client-side)"})

    logger.info("Query: %s", question[:80])

    # Stage 1: rewrite query for better BM25 keyword coverage (fallback: original)
    rewritten = rewrite_query(question)

    # Stage 2: vector search with widened top_k for RRF pool
    vec_results = vector_search(vector, top_k=20)

    # Stage 3: BM25 search over all stored chunks using rewritten query
    bm25_results = bm25_search(rewritten, get_all_chunks(), top_k=20)

    # Stage 4: RRF merge → top 8, then deduplicate adjacent chunks
    merged = _deduplicate(rrf_merge(vec_results, bm25_results, k=60, top_n=8))

    # Stage 5: LLM rerank → top 4 for the final context window
    final_chunks = llm_rerank(question, merged, top_n=4)

    source_chunks = [{"file_name": c["file_name"], "text": c["text"]} for c in final_chunks]
    prompt = build_prompt(question, final_chunks) if final_chunks else None

    def _stream():
        yield f"data: {_json.dumps({'type': 'sources', 'sources': source_chunks})}\n\n"
        if not final_chunks:
            yield f"data: {_json.dumps({'type': 'token', 'content': 'No relevant content found for this question.'})}\n\n"
        else:
            usage: dict = {}
            try:
                for token in ask_llm_stream(prompt, history, usage_out=usage):
                    yield f"data: {_json.dumps({'type': 'token', 'content': token})}\n\n"
            except ValueError as e:
                yield f"data: {_json.dumps({'type': 'error', 'message': str(e)})}\n\n"
            except Exception as e:
                logger.error("Stream error: %s", e, exc_info=True)
                yield f"data: {_json.dumps({'type': 'error', 'message': 'LLM request failed'})}\n\n"
            if usage:
                yield f"data: {_json.dumps({'type': 'usage', **usage})}\n\n"
        yield f"data: {_json.dumps({'type': 'done'})}\n\n"

    file_names = sorted(set(c["file_name"] for c in final_chunks))
    logger.info("Streaming /ask - rewritten=%r, %d final chunks, sources=%s",
                rewritten[:60], len(final_chunks), file_names)
    return StreamingResponse(_stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def _free_port(port: int) -> None:
    import socket, subprocess
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex(("127.0.0.1", port)) != 0:
            return
    try:
        out = subprocess.check_output(["netstat", "-ano"], text=True, stderr=subprocess.DEVNULL)
        for line in out.splitlines():
            if f":{port} " in line and "LISTENING" in line:
                pid = int(line.strip().split()[-1])
                if pid != os.getpid():
                    subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True)
                    logger.info("Freed port %d (killed PID %d)", port, pid)
                    break
    except Exception as e:
        logger.warning("Could not free port %d: %s", port, e)


if __name__ == "__main__":
    import multiprocessing
    multiprocessing.freeze_support()
    import uvicorn
    _free_port(BACKEND_PORT)
    uvicorn.run(app, host="127.0.0.1", port=BACKEND_PORT, reload=False)
