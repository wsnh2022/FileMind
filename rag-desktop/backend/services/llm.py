import logging
import requests
from config import OPENROUTER_API_KEY

logger = logging.getLogger(__name__)

_URL   = "https://openrouter.ai/api/v1/chat/completions"
_MODEL = "meta-llama/llama-3.3-70b-instruct"


def build_prompt(query: str, chunks: list) -> str:
    context = "\n\n".join(
        f"[Source {i+1}: {c['file_name']}]\n{c['text']}"
        for i, c in enumerate(chunks)
    )
    return (
        "Answer using ONLY the context below.\n"
        "If the answer is not present, say: 'I don't know based on the provided documents.'\n"
        "Always cite the source filename.\n\n"
        f"Context:\n{context}\n\n"
        f"Question: {query}\n\nAnswer:"
    )


def ask_llm(prompt: str) -> str:
    logger.info("Sending request to OpenRouter (model=%s)", _MODEL)
    resp = requests.post(
        _URL,
        headers={
            "Authorization": f"Bearer {OPENROUTER_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": _MODEL,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": 1024,
            "temperature": 0.2,
        },
        timeout=30,
    )
    if resp.status_code == 401:
        raise ValueError("OpenRouter API key invalid or expired")
    resp.raise_for_status()
    answer = resp.json()["choices"][0]["message"]["content"]
    logger.info("LLM response received (%d chars)", len(answer))
    return answer
