import datetime
import logging

import lancedb
import pyarrow as pa
import pyarrow.compute as pc

from config import DB_PATH
from services.chunker import chunk_text
from services.parser import parse_file

logger = logging.getLogger(__name__)

EMBEDDING_DIM = 384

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


def parse_document(file_path: str, original_name: str = None) -> dict:
    """Parse file into chunks. Returns {file_name, chunks: [{chunk_id, text}]}."""
    parsed = parse_file(file_path)
    if original_name:
        parsed["file_name"] = original_name
    chunks = chunk_text(parsed["text"], parsed["file_name"])
    return {
        "file_name": parsed["file_name"],
        "chunks": [{"chunk_id": c["chunk_id"], "text": c["text"]} for c in chunks],
    }


def store_chunks(file_name: str, chunks: list[dict]) -> dict:
    """Store pre-embedded chunks. chunks: [{chunk_id, text, vector: [float×384]}]."""
    if not chunks:
        return {"indexed": 0, "file": file_name}
    table = _table()
    now = datetime.datetime.utcnow().isoformat()
    records = [
        {
            "id":         f"{file_name}_{c['chunk_id']}",
            "file_name":  file_name,
            "chunk_id":   c["chunk_id"],
            "text":       c["text"],
            "vector":     c["vector"],
            "created_at": now,
        }
        for c in chunks
    ]
    table.delete(f"file_name = '{file_name}'")
    table.add(records)
    logger.info("Stored %d chunks from '%s'", len(records), file_name)
    return {"indexed": len(records), "file": file_name}


def vector_search(vector: list[float], top_k: int = 8, score_threshold: float = 0.7) -> list:
    """Search LanceDB with a pre-computed query vector from the frontend."""
    results = _table().search(vector).limit(top_k).to_list()
    filtered = [r for r in results if r.get("_distance", 1.0) <= score_threshold]
    if not filtered and results:
        filtered = results[:3]  # fallback: always return top 3 if threshold filters everything
    logger.info("Vector search → %d results, %d pass threshold", len(results), len(filtered))
    return filtered


def get_all_chunks() -> list[dict]:
    """Return all stored chunks (text fields only, no vectors) for BM25 index construction."""
    try:
        arrow_table = _table().to_lance().to_table(columns=["file_name", "chunk_id", "text"])
        return arrow_table.to_pylist()
    except Exception as e:
        logger.error("get_all_chunks failed: %s", e)
        return []


def list_files() -> list:
    """Return sorted list of unique file names currently in the index."""
    try:
        arrow_table = _table().to_lance().to_table(columns=["file_name"])
        names = arrow_table.column("file_name").to_pylist()
        return sorted(set(names))
    except Exception as e:
        logger.error("list_files failed: %s", e)
        return []


def list_files_with_counts() -> list:
    """Return sorted list of {name, chunks} dicts for all indexed files."""
    try:
        arrow_table = _table().to_lance().to_table(columns=["file_name"])
        counts = pc.value_counts(arrow_table.column("file_name"))
        return sorted(
            [{"name": item["values"], "chunks": item["counts"]} for item in counts.to_pylist()],
            key=lambda x: x["name"],
        )
    except Exception as e:
        logger.error("list_files_with_counts failed: %s", e)
        return []


def delete_file(file_name: str) -> bool:
    """Delete all chunks for a file. Returns True if file existed, False otherwise."""
    if file_name not in list_files():
        return False
    _table().delete(f"file_name = '{file_name.replace(chr(39), chr(39)*2)}'")
    logger.info("Deleted all chunks for '%s'", file_name)
    return True
