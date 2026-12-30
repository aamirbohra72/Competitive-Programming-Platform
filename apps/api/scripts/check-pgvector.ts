import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

async function main(): Promise<void> {
  const { prisma } = await import('@codeforces/db');
  try {
    const installed = await prisma.$queryRaw<Array<{ version: string }>>`
      SELECT extversion AS version FROM pg_extension WHERE extname = 'vector'
    `;
    if (!installed.length) throw new Error('pgvector is not installed in the configured database.');
    const result = await prisma.$queryRaw<Array<{ similarity: number }>>`
      SELECT 1 - ('[1,0,0]'::vector <=> '[1,0,0]'::vector) AS similarity
    `;
    if (Math.abs(result[0].similarity - 1) > 0.000001) {
      throw new Error('pgvector cosine similarity returned an unexpected result.');
    }
    console.log(`pgvector ${installed[0].version}: cosine similarity check passed.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && error.message.startsWith('pgvector ')) {
    console.error(error.message);
  } else {
    console.error('Could not verify pgvector. Check database connectivity and extension permissions.');
  }
  process.exitCode = 1;
});
