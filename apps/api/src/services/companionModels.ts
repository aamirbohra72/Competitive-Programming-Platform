// Local models: text never leaves this server for embedding or reranking.
export const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';
const RERANK_MODEL = 'Xenova/ms-marco-MiniLM-L-6-v2';

function lazy<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= load().catch((error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}

const embedder = lazy(async () => {
  const { pipeline } = await import('@huggingface/transformers');
  return pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'q8' });
});

const reranker = lazy(async () => {
  const { AutoTokenizer, AutoModelForSequenceClassification } = await import('@huggingface/transformers');
  const [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained(RERANK_MODEL),
    AutoModelForSequenceClassification.from_pretrained(RERANK_MODEL, { dtype: 'q8' }),
  ]);
  return { tokenizer, model };
});

/** Returns one normalized 384-dimension vector per text. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  const extract = await embedder();
  const output = await extract(texts, { pooling: 'mean', normalize: true });
  return output.tolist() as number[][];
}

/** Relevance of each passage to the query, from 0 to 1. */
export async function rerankPassages(query: string, passages: string[]): Promise<number[]> {
  if (!passages.length) return [];
  const { tokenizer, model } = await reranker();
  const inputs = tokenizer(passages.map(() => query), { text_pair: passages, padding: true, truncation: true });
  const { logits } = await model(inputs);
  return (logits.tolist() as number[][]).map(([logit]) => 1 / (1 + Math.exp(-logit)));
}

export async function warmCompanionModels(): Promise<void> {
  await Promise.all([embedder(), reranker()]);
}
