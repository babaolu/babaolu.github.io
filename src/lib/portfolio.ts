import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import {
  buildPrivateInquiryHref,
  formatDateRange,
  formatStatusLabel,
  formatYm,
  renderInlineMarkdown,
  type PortfolioProject,
  type ProjectStatus,
} from './format.js';

export {
  buildPrivateInquiryHref,
  formatDateRange,
  formatStatusLabel,
  formatYm,
  renderInlineMarkdown,
};

export const PROFILE_RAW_URL =
  'https://raw.githubusercontent.com/babaolu/babaolu/main/portfolio/profile.yaml';
export const PROJECTS_RAW_URL =
  'https://raw.githubusercontent.com/babaolu/babaolu/main/portfolio/projects.yaml';

export const ExtraLinkSchema = z.object({
  label: z.string().min(1),
  url: z.url(),
});

export const ProjectModuleSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
});

export const ProjectStatusSchema = z.enum(['active', 'ongoing', 'prototype', 'completed']);

export const RawProjectSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  visibility: z.enum(['public', 'private']),
  repo_url: z.url().nullable().optional(),
  live_url: z.url().nullable().optional(),
  extra_links: z.array(ExtraLinkSchema).optional(),
  status: ProjectStatusSchema.optional(),
  priority: z.number().int().optional(),
  summary: z.string().optional(),
  modules: z.array(ProjectModuleSchema).optional(),
  highlights: z.array(z.string().min(1)).optional(),
  stack: z.array(z.string().min(1)).optional(),
  role: z.string().nullable().optional(),
  category: z.string().optional(),
  started: z.string().optional(),
  last_active: z.string().optional(),
  featured: z.boolean().optional().default(false),
  hidden: z.boolean().optional().default(false),
  source: z.enum(['auto', 'manual']),
  approved: z.boolean(),
});

export const VisibleProjectSchema = RawProjectSchema.extend({
  summary: z.string().min(1),
  highlights: z.array(z.string().min(1)).min(1),
  stack: z.array(z.string().min(1)),
  category: z.string().min(1),
  approved: z.literal(true),
  hidden: z.literal(false),
});

export const FocusAreaSchema = z.object({
  title: z.string().min(1),
  bullets: z.array(z.string().min(1)).min(1),
});

export const ExperienceItemSchema = z.object({
  title: z.string().min(1),
  org: z.string().min(1),
  start: z.string().min(1),
  end: z.string().min(1),
  summary: z.string().min(1),
  highlights: z.array(z.string().min(1)).optional().default([]),
});

export const EducationItemSchema = z.object({
  degree: z.string().min(1),
  institution: z.string().min(1),
  period: z.string().min(1),
});

export const SkillGroupSchema = z.object({
  category: z.string().min(1),
  items: z.array(z.string().min(1)).min(1),
});

export const ProfileSchema = z.object({
  name: z.string().min(1),
  github_user: z.string().min(1),
  tagline: z.string().min(1),
  intro: z.string().min(1),
  focus_areas: z.array(FocusAreaSchema).min(1),
  experience: z.array(ExperienceItemSchema).optional().default([]),
  education: z.array(EducationItemSchema).optional().default([]),
  skills: z.array(SkillGroupSchema).min(1),
  contact: z.object({
    email: z.email(),
    linkedin: z.url().optional(),
    website: z.url().optional(),
    links: z.array(ExtraLinkSchema).optional(),
  }),
  voice: z.object({
    authorship: z.string().min(1),
    tone: z.string().optional(),
  }),
});

export type ProfileData = z.infer<typeof ProfileSchema>;
export type RawProjectData = z.infer<typeof RawProjectSchema>;
export type VisibleProjectData = z.infer<typeof VisibleProjectSchema>;
export type { PortfolioProject, ProjectStatus };

export interface OrderedProject extends VisibleProjectData {
  order: number;
}

export interface LoadOptions {
  dataDir?: string;
  fetchImpl?: typeof fetch;
}

export function compareProjects(
  a: Pick<VisibleProjectData, 'visibility' | 'priority' | 'featured' | 'last_active' | 'slug'>,
  b: Pick<VisibleProjectData, 'visibility' | 'priority' | 'featured' | 'last_active' | 'slug'>,
): number {
  if (a.visibility !== b.visibility) {
    return a.visibility === 'private' ? -1 : 1;
  }

  const aHasPrio = typeof a.priority === 'number';
  const bHasPrio = typeof b.priority === 'number';
  if (aHasPrio !== bHasPrio) {
    return aHasPrio ? -1 : 1;
  }
  if (aHasPrio && bHasPrio && a.priority !== b.priority) {
    return (a.priority as number) - (b.priority as number);
  }

  if (Boolean(a.featured) !== Boolean(b.featured)) {
    return a.featured ? -1 : 1;
  }

  const aActive = a.last_active ?? '';
  const bActive = b.last_active ?? '';
  if (aActive !== bActive) {
    return bActive.localeCompare(aActive);
  }

  return a.slug.localeCompare(b.slug);
}

export function validateAndProcessProjects(rawInput: unknown): OrderedProject[] {
  const rawList =
    Array.isArray(rawInput)
      ? rawInput
      : rawInput && typeof rawInput === 'object' && Array.isArray((rawInput as { projects?: unknown }).projects)
        ? (rawInput as { projects: unknown[] }).projects
        : null;

  if (!rawList) {
    throw new Error('Invalid projects.yaml: expected a YAML array of project entries.');
  }

  const parsedRaw = z.array(RawProjectSchema).parse(rawList);

  // Build-time security guard: never allow unapproved or repo-linked private entries.
  for (const entry of parsedRaw) {
    if (entry.visibility === 'private') {
      if (entry.repo_url) {
        throw new Error(
          `Build-time guard failed: private project '${entry.slug}' must not have repo_url set.`,
        );
      }
      if (entry.approved !== true) {
        throw new Error(
          `Build-time guard failed: private project '${entry.slug}' must have approved: true.`,
        );
      }
    }
  }

  const visible: VisibleProjectData[] = [];
  for (const entry of parsedRaw) {
    if (entry.approved !== true || entry.hidden === true) {
      continue;
    }
    const validated = VisibleProjectSchema.parse(entry);
    if (validated.visibility === 'public' && !validated.repo_url) {
      throw new Error(`Public project '${validated.slug}' must define repo_url.`);
    }
    visible.push(validated);
  }

  visible.sort(compareProjects);

  return visible.map((project, index) => ({
    ...project,
    order: index,
  }));
}

export function validateProfile(rawInput: unknown): ProfileData {
  return ProfileSchema.parse(rawInput);
}

async function readYamlSource(
  filename: 'profile.yaml' | 'projects.yaml',
  remoteUrl: string,
  options: LoadOptions = {},
): Promise<unknown> {
  const dataDir = (options.dataDir ?? process.env.PORTFOLIO_DATA_DIR ?? '').trim();

  if (dataDir) {
    const resolvedPath = path.resolve(process.cwd(), dataDir, filename);
    const content = await readFile(resolvedPath, 'utf-8');
    return parseYaml(content);
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (!fetchFn) {
    throw new Error(`Global fetch unavailable while loading ${remoteUrl}.`);
  }

  const response = await fetchFn(remoteUrl, {
    headers: { Accept: 'text/yaml, text/plain;q=0.9, */*;q=0.8' },
  });
  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${remoteUrl}: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const text = await response.text();
  return parseYaml(text);
}

export async function loadProfileData(options: LoadOptions = {}): Promise<ProfileData> {
  const raw = await readYamlSource('profile.yaml', PROFILE_RAW_URL, options);
  return validateProfile(raw);
}

export async function loadProjectsData(options: LoadOptions = {}): Promise<OrderedProject[]> {
  const raw = await readYamlSource('projects.yaml', PROJECTS_RAW_URL, options);
  return validateAndProcessProjects(raw);
}
