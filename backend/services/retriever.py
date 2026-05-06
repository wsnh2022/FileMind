"""
retriever.py — Phase 2 hybrid search, query rewrite, and LLM rerank.

API key / model are read from services.llm at call time so that /settings
updates propagate automatically without needing a separate copy here.
"""
import json
import logging

import requests
from rank_bm25 import BM25Okapi

logger = logging.getLogger(__name__)

_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"


def _api_key() -> str:
    import services.llm as _llm
    return _llm.OPENROUTER_API_KEY


def _model() -> str:
    import services.llm as _llm
    return _llm._MODEL


# ── BM25 ─────────────────────────────────────────────────────────────────────

def bm25_search(query: str, all_chunks: list[dict], top_k: int = 20) -> list[dict]:
    """Build a per-query BM25 index and return top_k chunks by keyword relevance."""
    if not all_chunks or not query.strip():
        return []
    tokenized_corpus = [doc["text"].lower().split() for doc in all_chunks]
    bm25 = BM25Okapi(tokenized_corpus)
    scores = bm25.get_scores(query.lower().split())
    scored = sorted(zip(scores, all_chunks), key=lambda x: x[0], reverse=True)
    return [chunk for _, chunk in scored[:top_k]]


# ── RRF MERGE ─────────────────────────────────────────────────────────────────

def rrf_merge(
    vector_results: list[dict],
    bm25_results: list[dict],
    k: int = 60,
    top_n: int = 8,
) -> list[dict]:
    """
    Reciprocal Rank Fusion: score = 1/(k + rank_vec) + 1/(k + rank_bm25).
    Chunks identified by (file_name, chunk_id). Returns top_n unique chunks.
    """
    def _key(c: dict) -> tuple:
        return (c["file_name"], c["chunk_id"])

    rrf_scores: dict[tuple, float] = {}
    chunk_map: dict[tuple, dict] = {}

    for rank, chunk in enumerate(vector_results, start=1):
        key = _key(chunk)
        rrf_scores[key] = rrf_scores.get(key, 0.0) + 1.0 / (k + rank)
        chunk_map[key] = chunk

    for rank, chunk in enumerate(bm25_results, start=1):
        key = _key(chunk)
        rrf_scores[key] = rrf_scores.get(key, 0.0) + 1.0 / (k + rank)
        chunk_map.setdefault(key, chunk)

    sorted_keys = sorted(rrf_scores, key=lambda key: rrf_scores[key], reverse=True)
    return [chunk_map[key] for key in sorted_keys[:top_n]]


# ── QUERY REWRITE ─────────────────────────────────────────────────────────────

_REWRITE_PROMPT = (
    "You are a search query optimizer. Rewrite the user's question into a concise, "
    "keyword-rich search query that will retrieve the most relevant document chunks. "
    "Remove filler words. Keep named entities (names, codes, acronyms) exactly as given. "
    "Output ONLY the rewritten query — no explanation, no quotes, no prefix.\n\n"
    "User question: {question}\n"
    "Rewritten query:"
)


def rewrite_query(question: str) -> str:
    """Call the LLM to produce a keyword-rich search query. Falls back to the original."""
    try:
        resp = requests.post(
            _OPENROUTER_URL,
            headers={
                "Authorization": f"Bearer {_api_key()}",
                "Content-Type": "application/json",
            },
            json={
                "model": _model(),
                "messages": [{"role": "user", "content": _REWRITE_PROMPT.format(question=question)}],
                "max_tokens": 80,
                "temperature": 0.0,
                "stream": False,
            },
            timeout=10,
        )
        if resp.status_code != 200:
            logger.warning("rewrite_query: LLM returned %d — using original", resp.status_code)
            return question
        rewritten = resp.json()["choices"][0]["message"]["content"].strip()
        if not rewritten:
            return question
        logger.info("Query rewritten: %r → %r", question[:60], rewritten[:60])
        return rewritten
    except Exception as e:
        logger.warning("rewrite_query failed (%s) — using original", e)
        return question


# ── LLM RERANK ────────────────────────────────────────────────────────────────

_RERANK_PROMPT = (
    "You are a document relevance ranker. Given a question and a numbered list of "
    "text excerpts, rank them from most to least relevant for answering the question.\n\n"
    "Return ONLY a JSON array of the excerpt numbers in your preferred order, "
    "e.g.: [3, 1, 5, 2, 4, 0, 7, 6]\n"
    "Do not include any explanation. Output must be valid JSON.\n\n"
    "Question: {question}\n\n"
    "Excerpts:\n{excerpts}\n\n"
    "Ranked indices (JSON array):"
)


def llm_rerank(question: str, chunks: list[dict], top_n: int = 4) -> list[dict]:
    """Ask the LLM to rank chunks by relevance. Returns top_n in reranked order."""
    if len(chunks) <= top_n:
        return chunks

    excerpts_text = "\n\n".join(
        f"[{i}] {chunk['text'][:400]}"
        for i, chunk in enumerate(chunks)
    )
    prompt = _RERANK_PROMPT.format(question=question, excerpts=excerpts_text)

    try:
        resp = requests.post(
            _OPENROUTER_URL,
            headers={
                "Authorization": f"Bearer {_api_key()}",
                "Content-Type": "application/json",
            },
            json={
                "model": _model(),
                "messages": [{"role": "user", "content": prompt}],
                "max_tokens": 64,
                "temperature": 0.0,
                "stream": False,
            },
            timeout=15,
        )
        if resp.status_code != 200:
            logger.warning("llm_rerank: LLM returned %d — using pre-rerank order", resp.status_code)
            return chunks[:top_n]

        raw = resp.json()["choices"][0]["message"]["content"].strip()

        # Strip markdown code fences if the model wraps the JSON
        if raw.startswith("```"):
            raw = raw.strip("`").lstrip("json").strip()

        indices = json.loads(raw)
        if not isinstance(indices, list):
            raise ValueError("LLM did not return a list")

        valid = [i for i in indices if isinstance(i, int) and 0 <= i < len(chunks)]
        if not valid:
            raise ValueError("No valid indices in LLM response")

        seen: set[int] = set()
        ordered: list[dict] = []
        for i in valid:
            if i not in seen:
                seen.add(i)
                ordered.append(chunks[i])
            if len(ordered) == top_n:
                break

        # Pad with remaining chunks if LLM returned fewer than top_n
        if len(ordered) < top_n:
            for idx, chunk in enumerate(chunks):
                if idx not in seen:
                    ordered.append(chunk)
                if len(ordered) == top_n:
                    break

        logger.info("Reranked %d → top %d", len(chunks), len(ordered))
        return ordered

    except Exception as e:
        logger.warning("llm_rerank failed (%s) — using pre-rerank order", e)
        return chunks[:top_n]
