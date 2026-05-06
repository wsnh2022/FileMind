import { useEffect, useRef, useState } from "react";

type EmbedRequest = { texts: string[]; id: number };
type EmbedResponse = { vectors: number[][]; id: number; error?: string };
type Pending = { resolve: (v: number[][]) => void; reject: (e: Error) => void };

export function useEmbedder() {
  const [ready, setReady] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<number, Pending>());
  const nextId = useRef(0);

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/embedder.worker.ts", import.meta.url),
      { type: "module" }
    );

    worker.onmessage = (e: MessageEvent<EmbedResponse>) => {
      const { id, vectors, error } = e.data;
      const pending = pendingRef.current.get(id);
      if (!pending) return;
      pendingRef.current.delete(id);
      error ? pending.reject(new Error(error)) : pending.resolve(vectors);
    };

    // Warm-up: load model immediately so it's ready when user needs it
    const warmId = ++nextId.current;
    pendingRef.current.set(warmId, {
      resolve: () => setReady(true),
      reject: () => setReady(true),
    });
    worker.postMessage({ texts: ["warmup"], id: warmId } satisfies EmbedRequest);

    workerRef.current = worker;
    return () => worker.terminate();
  }, []);

  const embed = (texts: string[]): Promise<number[][]> =>
    new Promise((resolve, reject) => {
      if (!workerRef.current) return reject(new Error("Embedder not ready"));
      const id = ++nextId.current;
      pendingRef.current.set(id, { resolve, reject });
      workerRef.current.postMessage({ texts, id } satisfies EmbedRequest);
    });

  return { ready, embed };
}
