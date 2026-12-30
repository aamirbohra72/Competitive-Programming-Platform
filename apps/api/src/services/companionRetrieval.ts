import { prisma } from '@codeforces/db';
import { embedTexts, rerankPassages } from './companionModels';

export type RetrievedChunk = { id: string; title: string; url: string; content: string; score: number };

const CANDIDATES = 15;
const MIN_SIMILARITY = 0.2;
export const MIN_RELEVANCE = 0.005;
const TOP_K = 4;

/** Vector search, then cross-encoder reranking. An empty list means nothing relevant is indexed. */
export async function retrieveKnowledge(query: string): Promise<RetrievedChunk[]> {
  const [vector] = await embedTexts([query]);
  const literal = JSON.stringify(vector);
  // Exact search is accurate and fast at this corpus size, so no approximate index is used.
  const rows = await prisma.$queryRaw<Array<Omit<RetrievedChunk, 'score'> & { similarity: number }>>`
    SELECT "id", "title", "url", "content", 1 - ("embedding" <=> ${literal}::vector) AS "similarity"
    FROM "CompanionChunk"
    ORDER BY "embedding" <=> ${literal}::vector
    LIMIT ${CANDIDATES}`;
  if (!rows.length) throw new Error('COMPANION_INDEX_EMPTY');
  const candidates = rows.filter((row) => row.similarity >= MIN_SIMILARITY);
  const scores = await rerankPassages(query, candidates.map((row) => row.content));
  return candidates
    .map(({ id, title, url, content }, index) => ({ id, title, url, content, score: scores[index] }))
    .filter((chunk) => chunk.score >= MIN_RELEVANCE)
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K);
}
