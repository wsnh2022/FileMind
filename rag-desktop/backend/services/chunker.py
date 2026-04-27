import logging
import tiktoken

logger = logging.getLogger(__name__)

CHUNK_SIZE = 500   # tokens per chunk
OVERLAP    = 75    # tokens overlap between consecutive chunks

_enc = tiktoken.get_encoding("cl100k_base")


def chunk_text(text: str, file_name: str) -> list[dict]:
    """
    Split text into overlapping token chunks.
    Returns list of {"chunk_id", "file_name", "text", "token_count"}
    """
    tokens = _enc.encode(text)
    chunks = []
    start = 0

    while start < len(tokens):
        end = min(start + CHUNK_SIZE, len(tokens))
        chunk_tokens = tokens[start:end]

        if not chunk_tokens:
            break

        chunk_text_str = _enc.decode(chunk_tokens)
        chunks.append({
            "chunk_id":    len(chunks),   # int32 — matches LanceDB schema in Phase 5
            "file_name":   file_name,
            "text":        chunk_text_str,
            "token_count": len(chunk_tokens),
        })

        if end == len(tokens):
            break

        start += CHUNK_SIZE - OVERLAP  # slide forward with overlap

    logger.info("Chunked '%s' → %d chunks", file_name, len(chunks))
    return chunks
