import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPrivateInquiryHref,
  formatDateRange,
  formatYm,
  loadProfileData,
  loadProjectsData,
  validateAndProcessProjects,
  validateProfile,
} from '../src/lib/portfolio.js';

const validProfile = {
  name: 'Babatunde Adeoti',
  github_user: 'babaolu',
  tagline: 'Building LLM pipelines, evaluation systems, and AI-powered products end to end.',
  intro: 'I build AI-powered products and LLM pipelines.',
  focus_areas: [{ title: 'LLM Pipelines', bullets: ['Built learn-assist.'] }],
  experience: [
    {
      title: 'Platform Engineer (Volunteer)',
      org: 'GracePlace Ibadan',
      start: '2026-06',
      end: 'Present',
      summary: 'Led architecture.',
      highlights: ['Shipped multi-provider reporting.'],
    },
  ],
  education: [
    {
      degree: 'BSc Chemical Engineering',
      institution: 'Obafemi Awolowo University',
      period: '2014–2019',
    },
  ],
  skills: [{ category: 'LLM', items: ['LangGraph'] }],
  contact: {
    email: 'babaolu98@gmail.com',
    linkedin: 'https://www.linkedin.com/in/babatunde-adeoti-1614b2b9/',
  },
  voice: {
    authorship: 'I act as architect and technical lead.',
  },
};

function makeProject(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'sample-proj',
    title: 'Sample Project',
    visibility: 'public',
    repo_url: 'https://github.com/babaolu/sample-proj',
    summary: 'A verified sample project summary.',
    highlights: ['Highlight one'],
    stack: ['Python'],
    category: 'AI',
    started: '2026-05',
    last_active: '2026-10',
    featured: false,
    hidden: false,
    source: 'manual',
    approved: true,
    ...overrides,
  };
}

describe('portfolio loader and schemas', () => {
  it('validates profile schema and rejects invalid profile', () => {
    expect(validateProfile(validProfile).name).toBe('Babatunde Adeoti');
    expect(() => validateProfile({ ...validProfile, contact: { email: 'not-an-email' } })).toThrow();
  });

  it('filters hidden and unapproved public entries while preserving minimal hidden stubs', () => {
    const result = validateAndProcessProjects([
      makeProject({ slug: 'visible-pub', priority: 1 }),
      {
        slug: 'hidden-stub',
        title: 'Hidden Stub',
        visibility: 'public',
        repo_url: 'https://github.com/babaolu/hidden-stub',
        hidden: true,
        source: 'manual',
        approved: true,
      },
      makeProject({ slug: 'unapproved-pub', approved: false }),
    ]);

    expect(result.map((p) => p.slug)).toEqual(['visible-pub']);
  });

  it('fails the build if a private entry has repo_url set or approved is not true', () => {
    expect(() =>
      validateAndProcessProjects([
        makeProject({
          slug: 'bad-private-url',
          visibility: 'private',
          repo_url: 'https://github.com/org/secret',
          approved: true,
        }),
      ]),
    ).toThrow(/repo_url/);

    expect(() =>
      validateAndProcessProjects([
        makeProject({
          slug: 'bad-private-unapproved',
          visibility: 'private',
          repo_url: undefined,
          approved: false,
        }),
      ]),
    ).toThrow(/approved: true/);
  });

  it('orders private flagship projects first, then public, by priority -> featured -> last_active', () => {
    const result = validateAndProcessProjects([
      makeProject({ slug: 'pub-no-prio-recent', last_active: '2026-11' }),
      makeProject({ slug: 'pub-prio-2', priority: 2, last_active: '2026-01' }),
      makeProject({ slug: 'pub-no-prio-featured', featured: true, last_active: '2026-08' }),
      makeProject({
        slug: 'priv-2',
        visibility: 'private',
        repo_url: undefined,
        priority: 2,
        status: 'ongoing',
      }),
      makeProject({
        slug: 'priv-1',
        visibility: 'private',
        repo_url: undefined,
        priority: 1,
        status: 'active',
        modules: [{ name: 'Reporting', description: 'LLM reporting.' }],
      }),
      makeProject({ slug: 'pub-prio-1', priority: 1, last_active: '2026-05' }),
    ]);

    expect(result.map((p) => p.slug)).toEqual([
      'priv-1',
      'priv-2',
      'pub-prio-1',
      'pub-prio-2',
      'pub-no-prio-featured',
      'pub-no-prio-recent',
    ]);
  });

  it('loads YAML from PORTFOLIO_DATA_DIR when set and fails on HTTP error when fetching', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'portfolio-data-'));
    try {
      writeFileSync(path.join(dir, 'profile.yaml'), JSON.stringify(validProfile), 'utf-8');
      writeFileSync(
        path.join(dir, 'projects.yaml'),
        JSON.stringify([makeProject({ slug: 'disk-proj' })]),
        'utf-8',
      );

      const profile = await loadProfileData({ dataDir: dir });
      const projects = await loadProjectsData({ dataDir: dir });
      expect(profile.name).toBe('Babatunde Adeoti');
      expect(projects.map((p) => p.slug)).toEqual(['disk-proj']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const failingFetch = async () =>
      new Response('Not Found', { status: 404, statusText: 'Not Found' });
    await expect(
      loadProjectsData({ dataDir: '', fetchImpl: failingFetch as typeof fetch }),
    ).rejects.toThrow(/404/);
  });

  it('formats YYYY-MM dates as Mon YYYY', () => {
    expect(formatYm('2026-06')).toBe('Jun 2026');
    expect(formatYm('2026-04')).toBe('Apr 2026');
    expect(formatYm('Present')).toBe('Present');
    expect(formatYm('')).toBe('');
  });

  it('formats date ranges with Present for active/ongoing and single month when start equals end', () => {
    expect(formatDateRange('2026-06', '2026-11', 'active')).toBe('Jun 2026 – Present');
    expect(formatDateRange('2026-05', '2026-06', 'ongoing')).toBe('May 2026 – Present');
    expect(formatDateRange('2026-10', '2026-10')).toBe('Oct 2026');
    expect(formatDateRange('2026-10', '2026-10', 'completed')).toBe('Oct 2026');
    expect(formatDateRange('2026-04', '2026-05', 'prototype')).toBe('Apr 2026 – May 2026');
    expect(formatDateRange('', '2026-06', 'ongoing')).toBe('Present');
  });

  it('builds URL-encoded mailto links for private project inquiries', () => {
    expect(buildPrivateInquiryHref('babaolu98@gmail.com', 'GracePlace Ibadan Management Platform')).toBe(
      'mailto:babaolu98@gmail.com?subject=Portfolio%3A%20GracePlace%20Ibadan%20Management%20Platform',
    );
  });
});
