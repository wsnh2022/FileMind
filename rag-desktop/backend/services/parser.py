import tempfile
import os
import logging
from pathlib import Path

logger = logging.getLogger(__name__)

SUPPORTED_EXTENSIONS = {".txt", ".pdf", ".docx", ".md"}
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB


def parse_file(file_path: str) -> dict:
    """
    Parse a file and return its text content.
    Returns: {"file_name", "extension", "chars", "text"}
    """
    path = Path(file_path)
    ext = path.suffix.lower()

    if ext == ".pdf":
        text = _parse_pdf(file_path)
    elif ext == ".txt" or ext == ".md":
        text = _parse_text(file_path)
    elif ext == ".docx":
        text = _parse_docx(file_path)
    else:
        raise ValueError(f"Unsupported file type: {ext}")

    logger.info("Parsed %s - %d chars", path.name, len(text))

    return {
        "file_name": path.name,
        "extension": ext,
        "chars": len(text),
        "text": text,
    }


def _parse_pdf(file_path: str) -> str:
    import fitz  # PyMuPDF - always import fitz, never pymupdf
    doc = fitz.open(file_path)
    pages = [page.get_text() for page in doc]
    doc.close()
    return "\n".join(pages)


def _parse_text(file_path: str) -> str:
    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def _parse_docx(file_path: str) -> str:
    from docx import Document
    doc = Document(file_path)
    return "\n".join(para.text for para in doc.paragraphs)
