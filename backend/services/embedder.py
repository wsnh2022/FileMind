import logging
import os
import sys

def _mark(step: str) -> None:
    from pathlib import Path
    _dir = Path(os.path.dirname(sys.executable if getattr(sys, "frozen", False) else __file__))
    try:
        with open(_dir / "startup.log", "a") as _f:
            _f.write(step + "\n")
    except Exception:
        pass

_mark("torch_import_start")
import torch  # noqa: F401 - force torch DLLs to load before sentence_transformers
_mark("torch_ok")

from config import MODEL_PATH
_mark("st_import_start")
from sentence_transformers import SentenceTransformer
_mark("st_imported")

logger = logging.getLogger(__name__)

# Load once at import time - never reload per request
_mark("model_load_start")
logger.info("Loading embedding model from %s", MODEL_PATH)
_model = SentenceTransformer("all-MiniLM-L6-v2", cache_folder=MODEL_PATH, local_files_only=True)
EMBEDDING_DIM = 384
_mark("model_loaded")
logger.info("Embedding model loaded (dim=%d)", EMBEDDING_DIM)


def embed_text(text: str) -> list[float]:
    """Embed a single string - for query-time use only."""
    vector = _model.encode(
        text,
        normalize_embeddings=True,
    )
    return vector.tolist()


def embed_batch(texts: list[str]) -> list[list[float]]:
    """Embed a list of strings - always use this for bulk indexing."""
    vectors = _model.encode(
        texts,
        normalize_embeddings=True,
        batch_size=32,
        show_progress_bar=False,
    )
    return [v.tolist() for v in vectors]
