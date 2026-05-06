const BASE = "http://127.0.0.1:8787";

export type Chunk = { chunk_id: number; text: string };
export type EmbeddedChunk = Chunk & { vector: number[] };

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

export async function getFiles(): Promise<{ name: string; chunks: number }[]> {
  try {
    const res = await fetch(`${BASE}/files`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.files ?? [];
  } catch {
    return [];
  }
}

export async function parseFile(file: File): Promise<{ file_name: string; chunks: Chunk[] }> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/parse`, { method: "POST", body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Parse failed: ${res.status}`);
  return data;
}

export async function storeChunks(
  file_name: string,
  chunks: EmbeddedChunk[]
): Promise<{ indexed: number; file: string }> {
  const res = await fetch(`${BASE}/store`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_name, chunks }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Store failed: ${res.status}`);
  return data;
}

export async function getSettings(): Promise<{ api_key: string; model: string }> {
  const res = await fetch(`${BASE}/settings`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Settings fetch failed: ${res.status}`);
  return data;
}

export async function saveSettings(updates: { api_key?: string; model?: string }): Promise<void> {
  const res = await fetch(`${BASE}/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error ?? `Settings save failed: ${res.status}`);
  }
}

export async function deleteFile(fileName: string): Promise<void> {
  const res = await fetch(`${BASE}/files/${encodeURIComponent(fileName)}`, { method: "DELETE" });
  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error ?? `Delete failed: ${res.status}`);
  }
}

export type TokenUsage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };
export type SourceChunk = { file_name: string; text: string };

export async function askQuestionStream(
  question: string,
  vector: number[],
  history: { role: string; content: string }[],
  onSources: (sources: SourceChunk[]) => void,
  onChunk: (token: string) => void,
  onError: (msg: string) => void,
  onUsage?: (usage: TokenUsage) => void,
): Promise<void> {
  const res = await fetch(`${BASE}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, vector, history }),
  });
  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error ?? `Ask failed: ${res.status}`);
  }
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const payload = line.slice(6).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const event = JSON.parse(payload);
        if (event.type === "sources") onSources(event.sources as SourceChunk[]);
        else if (event.type === "token") onChunk(event.content);
        else if (event.type === "error") onError(event.message);
        else if (event.type === "usage" && onUsage) onUsage({ prompt_tokens: event.prompt_tokens, completion_tokens: event.completion_tokens, total_tokens: event.total_tokens });
      } catch { /* skip malformed line */ }
    }
  }
}
