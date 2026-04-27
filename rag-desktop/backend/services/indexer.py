import datetime
import logging

import lancedb
import pyarrow as pa

from config import DB_PATH
from services.chunker import chunk_text
from services.embedder import EMBEDDING_DIM, embed_batch, embed_text
from services.parser import parse_file

logger = logging.getLogger(__name__)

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
    """Open existing table or create it — no manual migration needed."""
    if "documents" in _DB.table_names():
        return _DB.open_table("documents")
    return _DB.create_table("documents", schema=SCHEMA)


def index_document(file_path: str, original_name: str = None) -> dict:
    """Parse → chunk → embed → store. Returns chunk count indexed."""
    table  = _table()
    parsed = parse_file(file_path)

    # Use original filename if provided (temp files have random names)
    if original_name:
        parsed["file_name"] = original_name

    chunks = chunk_text(parsed["text"], parsed["file_name"])
    if not chunks:
        logger.warning("No chunks produced for %s", parsed["file_name"])
        return {"indexed": 0, "file": parsed["file_name"]}

    vectors = embed_batch([c["text"] for c in chunks])
    now     = datetime.datetime.utcnow().isoformat()

    records = [
        {
            "id":         f"{parsed['file_name']}_{c['chunk_id']}",
            "file_name":  parsed["file_name"],
            "chunk_id":   c["chunk_id"],
            "text":       c["text"],
            "vector":     v,
            "created_at": now,
        }
        for c, v in zip(chunks, vectors)
    ]

    table.add(records)
    logger.info("Indexed %d chunks from '%s'", len(records), parsed["file_name"])
    return {"indexed": len(records), "file": parsed["file_name"]}


def search_chunks(query: str, top_k: int = 8) -> list:
    """Embed query and return top_k most similar chunks."""
    results = _table().search(embed_text(query)).limit(top_k).to_list()
    logger.info("Search '%s' → %d results", query[:60], len(results))
    return results


def list_files() -> list:
    """Return sorted list of unique file names currently in the index."""
    try:
        arrow_table = _table().to_lance().to_table(columns=["file_name"])
        names = arrow_table.column("file_name").to_pylist()
        return sorted(set(names))
    except Exception as e:
        logger.error("list_files failed: %s", e)
        return []
