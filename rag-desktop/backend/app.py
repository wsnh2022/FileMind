import logging
import tempfile
import os
from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from config import BACKEND_PORT
from services.parser import parse_file, SUPPORTED_EXTENSIONS, MAX_FILE_SIZE
from services.indexer import index_document, search_chunks, list_files
from services.llm import build_prompt, ask_llm
import requests as _requests

# Logging — file + stdout
LOG_DIR = Path(__file__).parent / "logs"
LOG_DIR.mkdir(exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_DIR / "app.log"),
        logging.StreamHandler(),
    ],
)
logger = logging.getLogger(__name__)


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
    return {"files": list_files()}


@app.post("/index")
async def index(file: UploadFile = File(...)):
    # Validate extension
    ext = Path(file.filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return JSONResponse(status_code=400, content={"error": f"Unsupported file type: '{ext}'. Allowed: {sorted(SUPPORTED_EXTENSIONS)}"})

    # Validate size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        return JSONResponse(status_code=413, content={"error": "File exceeds 50 MB limit"})

    logger.info("Indexing: %s", file.filename)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(contents)
            tmp_path = tmp.name

        result = index_document(tmp_path, original_name=file.filename)
        logger.info("Indexed %d chunks from %s", result["indexed"], result["file"])
        return {"status": "ok", "indexed": result["indexed"], "file": result["file"]}
    except Exception as e:
        logger.error("Parse failed for %s: %s", file.filename, e, exc_info=True)
        return JSONResponse(status_code=500, content={"error": f"Failed to process '{file.filename}': {e}"})
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.unlink(tmp_path)


@app.post("/search")
async def search(body: dict):
    query = body.get("query", "").strip()
    if not query:
        return JSONResponse(status_code=400, content={"error": "query field is required"})
    results = search_chunks(query)
    return {"results": [{"file_name": r["file_name"], "text": r["text"], "chunk_id": r["chunk_id"]} for r in results]}


@app.post("/ask")
async def ask(body: dict):
    query = body.get("question", "").strip()
    if not query:
        return JSONResponse(status_code=400, content={"error": "Question is empty"})

    logger.info("Query: %s", query[:80])
    chunks = search_chunks(query, top_k=8)
    if not chunks:
        return {"answer": "No relevant content found for this question.", "sources": []}

    try:
        answer = ask_llm(build_prompt(query, chunks))
    except ValueError as e:
        # Bad API key
        return JSONResponse(status_code=401, content={"error": str(e)})
    except _requests.Timeout:
        return JSONResponse(status_code=504, content={"error": "LLM request timed out"})

    sources = sorted(set(c["file_name"] for c in chunks))
    logger.info("Returned %d chunks, sources: %s", len(chunks), sources)
    return {"answer": answer, "sources": sources}


def _free_port(port: int) -> None:
    """Kill any process already listening on this port before we bind."""
    import socket, subprocess, os
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex(("127.0.0.1", port)) != 0:
            return  # port is already free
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
    import uvicorn
    _free_port(BACKEND_PORT)
    uvicorn.run("app:app", host="127.0.0.1", port=BACKEND_PORT, reload=False)
