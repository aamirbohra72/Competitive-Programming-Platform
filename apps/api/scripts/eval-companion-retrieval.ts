/** Checks retrieval and reranking against the indexed database. Run companion:ingest first. */
import { resolve } from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: resolve(__dirname, '../../../.env') });
dotenv.config({ path: resolve(__dirname, '../.env'), override: true });

// `expected` is a source key that must appear in the results; null means nothing should match.
const cases: Array<{ query: string; expected: string | null }> = [
  { query: 'Which courses are available?', expected: 'overview' },
  { query: 'What is the price of Salaam React?', expected: 'course-3' },
  { query: 'What does the DSA course cover?', expected: 'course-1' },
  { query: 'Do you have a free Python course for beginners?', expected: 'course-6' },
  { query: 'Is there a course about system design interviews?', expected: 'course-5' },
  { query: 'Tell me about the FDE bootcamp', expected: 'fde' },
  { query: 'Which bootcamp module teaches RAG?', expected: 'fde' },
  { query: 'How do I become a full stack web engineer?', expected: 'roadmap-fullstack' },
  { query: 'How should I prepare for placements?', expected: 'placement-' },
  { query: 'How can I improve my resume?', expected: 'placement-' },
  { query: 'What is the capital of France?', expected: null },
  { query: 'Recipe for a chocolate cake', expected: null },
  { query: 'Who won the football match yesterday?', expected: null },
];

async function main() {
  const { prisma } = await import('@codeforces/db');
  const { retrieveKnowledge } = await import('../src/services/companionRetrieval');
  let failures = 0;
  for (const test of cases) {
    const results = await retrieveKnowledge(test.query);
    const passed = test.expected === null
      ? results.length === 0
      : results.some((result) => result.id.startsWith(test.expected as string));
    if (!passed) failures += 1;
    console.log(`${passed ? 'PASS' : 'FAIL'} ${test.query} -> ${results.map((r) => `${r.id} (${r.score.toFixed(3)})`).join(', ') || 'no match'}`);
  }
  console.log(`Retrieval evaluation: ${cases.length - failures}/${cases.length} passed.`);
  if (failures) process.exitCode = 1;
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
