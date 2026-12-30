export type ResumeTemplateId = 'classic' | 'compact' | 'modern';

export interface ResumeExperience {
  id: string;
  company: string;
  title: string;
  location?: string;
  start: string;
  end: string;
  bullets: string[];
}

export interface ResumeProject {
  id: string;
  name: string;
  link?: string;
  tech?: string;
  bullets: string[];
}

export interface ResumeEducation {
  id: string;
  school: string;
  degree: string;
  year: string;
  details?: string;
}

export interface ResumeAchievement {
  id: string;
  title: string;
  year?: string;
  description?: string;
}

export interface ResumeData {
  fullName: string;
  headline: string;
  email: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  leetcode?: string;
  portfolio?: string;
  summary: string;
  skills: string[];
  tools: string[];
  experience: ResumeExperience[];
  projects: ResumeProject[];
  achievements: ResumeAchievement[];
  education: ResumeEducation[];
}

export interface ResumeSuggestions {
  score: number;
  criticalIssues: string[];
  improvements: string[];
  resume: ResumeData;
}

export type TailoringEvidence =
  | { section: 'summary' }
  | { section: 'skills' | 'tools'; index: number }
  | { section: 'experience' | 'projects'; entryId: string; bulletIndex: number };

type TailoringChangeDetails = {
  id: string;
  reason: string;
  evidence: TailoringEvidence[];
};

export type TailoringChange = TailoringChangeDetails & (
  | { kind: 'summary'; before: string; after: string }
  | { kind: 'skills' | 'tools'; before: string[]; after: string[] }
  | { kind: 'experience' | 'projects'; entryId: string; bulletIndex: number; before: string; after: string }
);

export interface ResumeTailoringResult {
  changes: TailoringChange[];
  matchedRequirements: { requirement: string; evidence: TailoringEvidence[] }[];
  missingRequirements: string[];
  warnings: string[];
}

export interface ResumeBuilderState {
  templateId: ResumeTemplateId | null;
  data: ResumeData;
}

export const RESUME_TEMPLATES: {
  id: ResumeTemplateId;
  name: string;
  blurb: string;
}[] = [
  { id: 'classic', name: 'Classic ATS', blurb: 'Single-column, clear headings, recruiter favorite.' },
  { id: 'compact', name: 'Compact ATS', blurb: 'Tighter spacing for more content on one page.' },
  { id: 'modern', name: 'Modern ATS', blurb: 'Teal accent, skill chips, polished social icons.' },
];

export function createEmptyResume(seed?: { name?: string; role?: string }): ResumeData {
  return {
    fullName: seed?.name?.trim() || '',
    headline: seed?.role?.trim() || '',
    email: '',
    phone: '',
    location: '',
    linkedin: '',
    github: '',
    leetcode: '',
    portfolio: '',
    summary: '',
    skills: [],
    tools: [],
    experience: [],
    projects: [],
    achievements: [],
    education: [],
  };
}

export function resumeCompleteness(data: ResumeData): {
  personal: boolean;
  skills: boolean;
  experience: boolean;
  projects: boolean;
  achievements: boolean;
  needsWork: string[];
} {
  const needsWork: string[] = [];
  const personal = Boolean(data.fullName.trim() && data.email.trim() && data.headline.trim());
  const skills = data.skills.filter(Boolean).length >= 4;
  const experience = data.experience.some((e) => e.company && e.bullets.some((b) => b.trim().length > 20));
  const projects = data.projects.some((p) => p.name && p.bullets.some((b) => b.trim()));
  const achievements = (data.achievements ?? []).some((a) => a.title.trim());
  if (!data.summary.trim()) needsWork.push('summary');
  if (!skills) needsWork.push('skills');
  if (!experience) needsWork.push('experience');
  if (!projects) needsWork.push('projects');
  return { personal, skills, experience, projects, achievements, needsWork };
}
