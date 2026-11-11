import { prisma } from '@codeforces/db';
import { completeLearningItem } from './learningProgressService';

const FDE_ASSESSMENT_TOTAL_COUNT = 130;

const answerKeys: Record<string, Record<string, number>> = {
  foundations: { collections: 0, 'async-limits': 1, 'linux-permissions': 2 },
  'api-development': { 'request-validation': 0, 'graphql-n-plus-one': 1, 'test-boundary': 2 },
  'cloud-networking': { 'storage-choice': 1, 'private-database': 1, 'budget-alerts': 2 },
  containers: { 'container-secrets': 2, 'container-user': 0, 'pipeline-gate': 0 },
  'llm-fundamentals': { 'prompt-boundary': 1, 'structured-output': 1, 'tool-authorization': 0 },
  'vector-rag': { 'chunk-overlap': 0, 'retrieval-permissions': 0, 'hybrid-search': 0 },
  'knowledge-graphs': { 'graph-identifiers': 0, 'cypher-parameters': 1, 'graph-fit': 0 },
  multimodal: { 'document-extraction': 1, 'chart-reading': 1, 'page-provenance': 1 },
  'agent-frameworks': { 'agent-bounds': 1, 'graph-state': 0, 'parallel-merge': 0 },
  'agent-orchestration': { 'human-approval': 1, 'retry-policy': 2, 'mcp-security': 1 },
  'legacy-integration': { 'webhook-safety': 0, 'xml-security': 1, 'sql-assistant': 0 },
  identity: { 'jwt-validation': 1, 'group-mapping': 0, 'retrieval-access': 0 },
  'ai-security': { 'prompt-injection': 1, 'pii-evaluation': 1, 'guardrail-limits': 0 },
  observability: { 'retry-idempotency': 0, 'llm-judge': 1, 'trace-redaction': 1 },
};

export function getFdeCorrectAnswerIndex(moduleId: string, questionId: string): number | null {
  return answerKeys[moduleId]?.[questionId] ?? null;
}

export async function submitFdeAssessmentAnswer(input: {
  userId: string;
  moduleId: string;
  questionId: string;
  answerIndex: number;
}) {
  const correctAnswerIndex = getFdeCorrectAnswerIndex(input.moduleId, input.questionId);
  if (correctAnswerIndex === null) return null;

  await enrollFdeCourse(input.userId);

  const correct = input.answerIndex === correctAnswerIndex;
  const progress = correct
    ? await completeLearningItem({
        userId: input.userId,
        courseId: 'fde-bootcamp',
        courseKind: 'catalog',
        title: 'FDE Bootcamp',
        itemId: `fde-assessment-v2:${input.moduleId}:${input.questionId}`,
        itemType: 'assignment',
        itemTitle: `${input.moduleId} - ${input.questionId}`,
        itemHref: `/learn/fde-bootcamp?module=${input.moduleId}`,
        score: 100,
        totalCount: FDE_ASSESSMENT_TOTAL_COUNT,
      })
    : null;

  return { correct, correctAnswerIndex, progress: progress?.progress ?? null };
}

export async function enrollFdeCourse(userId: string) {
  return prisma.enrollment.upsert({
    where: { userId_productId: { userId, productId: 'fde-bootcamp' } },
    create: { userId, productId: 'fde-bootcamp' },
    update: {},
  });
}

export async function getFdeModuleCohortStats(userId: string, moduleId: string) {
  const questions = answerKeys[moduleId];
  if (!questions) return null;

  const enrollments = await prisma.enrollment.findMany({
    where: { productId: 'fde-bootcamp' },
    select: { userId: true },
  });
  const enrolledUserIds = enrollments.map((enrollment) => enrollment.userId);
  if (!enrolledUserIds.includes(userId)) return null;

  const questionItemIds = Object.keys(questions).map(
    (questionId) => `fde-assessment-v2:${moduleId}:${questionId}`,
  );
  const progressRows = await prisma.courseLearningProgress.findMany({
    where: { courseId: 'fde-bootcamp', userId: { in: enrolledUserIds } },
    select: {
      userId: true,
      items: {
        where: { itemId: { in: questionItemIds }, completed: true, score: 100 },
        select: { itemId: true },
      },
    },
  });

  const solvedByUser = new Map(enrolledUserIds.map((enrolledUserId) => [enrolledUserId, 0]));
  for (const progress of progressRows) {
    solvedByUser.set(progress.userId, progress.items.length);
  }

  const solved = solvedByUser.get(userId) ?? 0;
  const rank = 1 + [...solvedByUser.values()].filter((count) => count > solved).length;
  return {
    moduleId,
    solved,
    assigned: questionItemIds.length,
    psp: Math.round((solved / questionItemIds.length) * 100),
    rank,
    cohortSize: enrolledUserIds.length,
  };
}