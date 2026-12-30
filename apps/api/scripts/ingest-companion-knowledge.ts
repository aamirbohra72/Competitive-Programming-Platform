/**
 * Indexes public platform content for the Support Companion. Safe to re-run.
 * Paid lesson bodies and quiz answers are deliberately excluded.
 */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { CAREER_CHECKLIST_SECTIONS } from '../../web/src/data/careers/checklist';
import { COURSE_DETAILS } from '../../web/src/data/courses';
import { FDE_COURSE_TITLE, FDE_MODULES, FDE_TOTAL_WEEKS } from '../../web/src/data/fde-bootcamp';
import { ROADMAPS } from '../../web/src/data/roadmaps';
import { dsaBank } from '../../web/src/data/tutorials/catalog-dsa';
import { javascriptBank } from '../../web/src/data/tutorials/catalog-javascript';
import { nodeBank } from '../../web/src/data/tutorials/catalog-nodejs';
import { pythonBank } from '../../web/src/data/tutorials/catalog-python';
import { reactBank } from '../../web/src/data/tutorials/catalog-react';
import { systemDesignTutorials } from '../../web/src/data/tutorials/system-design';

dotenv.config({ path: resolve(__dirname, '../../../.env') });
dotenv.config({ path: resolve(__dirname, '../.env'), override: true });

type Document = { key: string; title: string; url: string; units: string[] };

async function buildDocuments(): Promise<Document[]> {
  const { listProducts, getProduct } = await import('../src/services/productCatalog');
  const price = (paise: number) => `INR ${paise / 100}`;
  const tutorials: Record<string, Array<{ title: string }>> = {
    '1': dsaBank.tutorials, '2': nodeBank.tutorials, '3': reactBank.tutorials,
    '4': javascriptBank.tutorials, '5': systemDesignTutorials, '6': pythonBank.tutorials,
  };

  const courses = Object.entries(COURSE_DETAILS).map(([id, course]) => {
    const product = getProduct(id);
    return { id, ...course, cost: product ? price(product.amountPaise) : 'free' };
  });
  const documents: Document[] = [{
    key: 'overview',
    title: 'Available courses',
    url: '/learn',
    units: [
      `Courses available on the platform: ${courses.map((course) => `${course.title} (${course.cost})`).join(', ')}, and ${FDE_COURSE_TITLE} (free).`,
    ],
  }];

  for (const course of courses) {
    const topics = tutorials[course.id].map((tutorial) => tutorial.title);
    documents.push({
      key: `course-${course.id}`,
      title: `${course.title} course`,
      url: `/learn/${course.id}`,
      units: [
        `${course.title} is a ${course.isPremium ? 'paid' : 'free'} ${course.category} course. Price: ${course.cost}.`,
        course.description,
        `Outcome: ${course.outcome}`,
        `Syllabus topics: ${topics.join('; ')}.`,
      ],
    });
  }

  for (const bundle of listProducts().filter((product) => product.kind === 'bundle')) {
    documents.push({
      key: bundle.productId,
      title: bundle.title,
      url: '/learn',
      units: [`${bundle.title}: ${bundle.description}. Bundle price: ${price(bundle.amountPaise)}.`],
    });
  }

  documents.push({
    key: 'fde',
    title: FDE_COURSE_TITLE,
    url: '/learn/fde-bootcamp',
    units: [`${FDE_COURSE_TITLE} is a free ${FDE_TOTAL_WEEKS}-week enterprise AI bootcamp. Modules: ${FDE_MODULES.map((module) => module.title).join('; ')}.`],
  });
  for (const fdeModule of FDE_MODULES) {
    documents.push({
      key: `fde-${fdeModule.id}`,
      title: `${FDE_COURSE_TITLE}: ${fdeModule.title}`,
      url: '/learn/fde-bootcamp',
      units: [fdeModule.description, ...fdeModule.lessons.map((lesson) => `${lesson.title}: ${lesson.overview}`)],
    });
  }

  for (const roadmap of ROADMAPS) {
    documents.push({
      key: `roadmap-${roadmap.id}`,
      title: `${roadmap.title} career roadmap`,
      url: '/roadmaps',
      units: [
        `${roadmap.description} Level: ${roadmap.level}. About ${roadmap.estimatedWeeks} weeks.`,
        ...roadmap.steps.map((step) => `Step: ${step.title}. ${step.description}`),
      ],
    });
  }

  for (const section of CAREER_CHECKLIST_SECTIONS) {
    documents.push({
      key: `placement-${section.id}`,
      title: `Placement preparation: ${section.title}`,
      url: '/placement',
      units: section.tasks.map((task) => `${task.label}. ${task.detailPoints.join('. ')}.`),
    });
  }
  return documents;
}

async function main() {
  const { prisma } = await import('@codeforces/db');
  const { chunkBySimilarity } = await import('../src/services/companionChunking');
  const { embedTexts, EMBEDDING_MODEL } = await import('../src/services/companionModels');

  const chunks = [];
  for (const document of await buildDocuments()) {
    const parts = chunkBySimilarity(document.units, await embedTexts(document.units));
    for (const [index, part] of parts.entries()) {
      // The title keeps every chunk understandable on its own.
      const content = `${document.title}\n${part}`;
      chunks.push({
        id: `${document.key}#${index}`,
        title: document.title,
        url: document.url,
        content,
        contentHash: createHash('sha256').update(`${EMBEDDING_MODEL}\n${document.url}\n${content}`).digest('hex'),
      });
    }
  }

  const stored = new Map(
    (await prisma.companionChunk.findMany({ select: { id: true, contentHash: true } }))
      .map((row) => [row.id, row.contentHash]),
  );
  const changed = chunks.filter((chunk) => stored.get(chunk.id) !== chunk.contentHash);
  const vectors = await embedTexts(changed.map((chunk) => chunk.content));
  for (const [index, chunk] of changed.entries()) {
    await prisma.$executeRaw`
      INSERT INTO "CompanionChunk" ("id", "title", "url", "content", "contentHash", "embedding", "updatedAt")
      VALUES (${chunk.id}, ${chunk.title}, ${chunk.url}, ${chunk.content}, ${chunk.contentHash}, ${JSON.stringify(vectors[index])}::vector, NOW())
      ON CONFLICT ("id") DO UPDATE SET "title" = EXCLUDED."title", "url" = EXCLUDED."url",
        "content" = EXCLUDED."content", "contentHash" = EXCLUDED."contentHash",
        "embedding" = EXCLUDED."embedding", "updatedAt" = NOW()`;
  }
  const removed = await prisma.companionChunk.deleteMany({ where: { id: { notIn: chunks.map((chunk) => chunk.id) } } });
  console.log(`Companion index: ${chunks.length} chunks, ${changed.length} embedded, ${removed.count} removed.`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
