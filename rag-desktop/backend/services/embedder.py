import logging
from config import MODEL_PATH
from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)

# Load once at import time — never reload per request
logger.info("Loading embedding model from %s", MODEL_PATH)
_model = SentenceTransformer("all-MiniLM-L6-v2", cache_folder=MODEL_PATH)
EMBEDDING_DIM = 384
logger.info("Embedding model loaded (dim=%d)", EMBEDDING_DIM)


def embed_text(text: str) -> list[float]:
    """Embed a single string — for query-time use only."""
    vector = _model.encode(
        text,
        normalize_embeddings=True,
    )
    return vector.tolist()


def embed_batch(texts: list[str]) -> list[list[float]]:
    """Embed a list of strings — always use this for bulk indexing."""
    vectors = _model.encode(
        texts,
        normalize_embeddings=True,
        batch_size=32,
        show_progress_bar=False,
    )
    return [v.tolist() for v in vectors]
