import { Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth';
import { AppError, requireUserId } from '../lib/errors';
import { markTopicComplete, scoreQuiz } from '../services/courseGeneratorService';
import {
  completeLearningItem,
  getCourseLearningProgress,
  getMyLearningSummary,
} from '../services/learningProgressService';
import { isPremiumCourseProduct, userHasEnrollment } from '../services/productCatalog';
import {
  enrollFdeCourse,
  getFdeModuleCohortStats,
  submitFdeAssessmentAnswer,
} from '../services/fdeAssessmentService';

const quizBodySchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)),
});

const completeItemSchema = z.object({
  courseId: z.string().min(1),
  courseKind: z.enum(['catalog', 'generated']).optional(),
  title: z.string().optional(),
  itemId: z.string().min(1),
  itemType: z.enum(['tutorial', 'module', 'topic', 'assignment']),
  itemTitle: z.string().optional(),
  itemHref: z.string().optional(),
  score: z.number().int().min(0).max(100).optional(),
  totalCount: z.number().int().min(1).max(500).optional(),
});

const fdeAssessmentAnswerSchema = z.object({
  moduleId: z.string().min(1).max(100),
  questionId: z.string().min(1).max(100),
  answerIndex: z.number().int().min(0).max(3),
});

export const progressController = {
  async complete(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const { topicId } = req.params;
    await markTopicComplete(userId, topicId);
    const summary = await getMyLearningSummary(userId);
    res.json({ ok: true, streak: summary.streak });
  },

  async submitQuiz(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const { topicId } = req.params;
    const body = quizBodySchema.parse(req.body);
    const result = await scoreQuiz(userId, topicId, body.answers);
    const summary = await getMyLearningSummary(userId);
    res.json({ ...result, streak: summary.streak });
  },

  async completeItem(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const body = completeItemSchema.parse(req.body);
    if (body.courseId === 'fde-bootcamp' && body.itemId.startsWith('fde-assessment-v2:')) {
      throw new AppError('ASSESSMENT_SUBMISSION_REQUIRED', 400, 'Submit FDE assessment answers through the assessment endpoint');
    }
    const kind = body.courseKind ?? 'catalog';
    if (kind === 'catalog' && isPremiumCourseProduct(body.courseId)) {
      const enrolled = await userHasEnrollment(userId, body.courseId);
      if (!enrolled) {
        throw new AppError('ENROLLMENT_REQUIRED', 402, 'Enrollment required for this course');
      }
    }
    const result = await completeLearningItem({
      userId,
      ...body,
    });
    res.json(result);
  },

  async submitFdeAssessmentAnswer(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const body = fdeAssessmentAnswerSchema.parse(req.body);
    const result = await submitFdeAssessmentAnswer({ userId, ...body });
    if (!result) {
      throw new AppError('ASSESSMENT_QUESTION_NOT_FOUND', 404, 'FDE assessment question not found');
    }
    res.json(result);
  },

  async enrollFde(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    await enrollFdeCourse(userId);
    res.json({ enrolled: true });
  },

  async fdeModuleStats(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const moduleId = String(req.params.moduleId || '');
    const stats = await getFdeModuleCohortStats(userId, moduleId);
    if (!stats) {
      throw new AppError('FDE_MODULE_NOT_FOUND', 404, 'FDE module not found');
    }
    res.json(stats);
  },

  async me(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const summary = await getMyLearningSummary(userId);
    res.json(summary);
  },

  async course(req: AuthRequest, res: Response): Promise<void> {
    const userId = requireUserId(req.user?.userId);
    const courseId = String(req.params.courseId || '');
    const progress = await getCourseLearningProgress(userId, courseId);
    res.json({ progress });
  },
};
