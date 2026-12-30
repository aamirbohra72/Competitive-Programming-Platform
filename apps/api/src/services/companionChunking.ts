/** Cosine similarity of two L2-normalized vectors. */
function similarity(a: number[], b: number[]): number {
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

/**
 * Merges neighbouring units while they stay on the same subject.
 * `vectors[i]` is the normalized embedding of `units[i]`.
 */
export function chunkBySimilarity(
  units: string[],
  vectors: number[][],
  { minSimilarity = 0.35, maxChars = 800 } = {},
): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < units.length; i += 1) {
    const last = chunks.length - 1;
    if (
      last >= 0 &&
      chunks[last].length + units[i].length + 1 <= maxChars &&
      similarity(vectors[i - 1], vectors[i]) >= minSimilarity
    ) {
      chunks[last] = `${chunks[last]}\n${units[i]}`;
    } else {
      chunks.push(units[i]);
    }
  }
  return chunks;
}
