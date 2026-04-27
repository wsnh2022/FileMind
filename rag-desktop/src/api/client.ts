const BASE = "http://127.0.0.1:8787";

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

export async function getFiles(): Promise<string[]> {
  try {
    const res = await fetch(`${BASE}/files`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.files ?? [];
  } catch {
    return [];
  }
}

export async function indexFile(file: File): Promise<{ indexed: number; file: string }> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/index`, { method: "POST", body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Index failed: ${res.status}`);
  return data;
}

export async function askQuestion(question: string): Promise<{ answer: string; sources: string[] }> {
  const res = await fetch(`${BASE}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Ask failed: ${res.status}`);
  return data;
}
