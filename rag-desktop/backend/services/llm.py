import json
import logging
from typing import Iterator

import requests
from config import OPENROUTER_API_KEY, LLM_MODEL

logger = logging.getLogger(__name__)

_URL   = "https://openrouter.ai/api/v1/chat/completions"
_MODEL = LLM_MODEL


def build_prompt(query: str, chunks: list) -> str:
    context = "\n\n".join(
        f"[{c['file_name']}]\n{c['text']}"
        for c in chunks
    )
    return (
        "Answer the question using ONLY the provided context. "
        "Use all relevant information available to give a complete, well-structured answer. "
        "Cite the source filename in parentheses when referencing a fact, e.g. (Tutorial_python.pdf). "
        "Only say 'I don't know based on the provided documents' if the context contains absolutely no relevant information.\n\n"
        f"Context:\n{context}\n\n"
        f"Question: {query}\n\nAnswer:"
    )


def ask_llm_stream(prompt: str, history: list | None = None, usage_out: dict | None = None) -> Iterator[str]:
    """Stream tokens from OpenRouter. history is a list of {role, content} dicts.
    If usage_out dict is provided, it is populated with prompt/completion/total token counts."""
    messages = list(history or []) + [{"role": "user", "content": prompt}]
    logger.info("Streaming request to OpenRouter (model=%s, history=%d turns)", _MODEL, len(history or []))
    resp = requests.post(
        _URL,
        headers={
            "Authorization": f"Bearer {OPENROUTER_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": _MODEL,
            "messages": messages,
            "max_tokens": 1024,
            "temperature": 0.2,
            "stream": True,
        },
        stream=True,
        timeout=60,
    )
    if resp.status_code == 401:
        raise ValueError("OpenRouter API key invalid or expired")
    resp.raise_for_status()
    for raw in resp.iter_lines():
        line = raw.decode("utf-8") if isinstance(raw, bytes) else raw
        if not line.startswith("data: "):
            continue
        payload = line[6:]
        if payload == "[DONE]":
            break
        try:
            data = json.loads(payload)
            if usage_out is not None and "usage" in data:
                usage_out.update(data["usage"])
            delta = data["choices"][0]["delta"].get("content")
            if delta:
                yield delta
        except (KeyError, json.JSONDecodeError):
            continue
    logger.info("LLM stream complete")
