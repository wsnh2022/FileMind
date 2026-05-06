import { pipeline, env } from "@huggingface/transformers";

env.allowLocalModels = false;
env.useBrowserCache = true;

type EmbedRequest = { texts: string[]; id: number };
type EmbedResponse = { vectors: number[][]; id: number; error?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let extractor: any = null;

const getExtractor = async () => {
  if (!extractor) {
    extractor = await pipeline(
      "feature-extraction",
      "Xenova/all-MiniLM-L6-v2",
      { quantized: true } as any
    );
  }
  return extractor;
};

const BATCH_SIZE = 8;

self.onmessage = async (e: MessageEvent<EmbedRequest>) => {
  const { texts, id } = e.data;
  try {
    const pipe = await getExtractor();
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const output = await pipe(batch, { pooling: "mean", normalize: true });
      vectors.push(...(output as any).tolist());
    }
    self.postMessage({ vectors, id } satisfies EmbedResponse);
  } catch (err) {
    self.postMessage({ vectors: [], id, error: String(err) } satisfies EmbedResponse);
  }
};
