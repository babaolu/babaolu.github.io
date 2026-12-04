import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildArchitectureViewData,
  DESKTOP_DIAGRAM_MAX_WIDTH,
  measureNodeBox,
} from '../src/lib/diagram.js';
import {
  buildPrivateInquiryHref,
  formatDateRange,
  formatYm,
  loadProfileData,
  loadProjectsData,
  validateAndProcessProjects,
  validateProfile,
} from '../src/lib/portfolio.js';
import { buildSearchIndex, filterSearchItems, type SearchIndexItem } from '../src/lib/search.js';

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

  it('filters out needs_review entries and validates architecture, planned nodes, and media', () => {
    const result = validateAndProcessProjects([
      makeProject({
        slug: 'pending-draft',
        hidden: false,
        needs_review: true,
        source: 'auto',
      }),
      makeProject({
        slug: 'with-arch',
        architecture: {
          direction: 'LR',
          nodes: [
            { id: 'in', label: 'Ingest', detail: 'Reads PDF.', kind: 'input' },
            { id: 'future', label: 'Queue', detail: 'Planned worker.', kind: 'service', planned: true },
          ],
          edges: [{ from: 'in', to: 'future', label: 'jobs' }],
        },
        media: [
          {
            type: 'video',
            src: 'demo.mp4',
            poster: 'demo-poster.jpg',
            alt: 'Workflow clip',
            caption: 'Run locally',
          },
        ],
      }),
    ]);

    expect(result.map((p) => p.slug)).toEqual(['with-arch']);

    expect(() =>
      validateAndProcessProjects([
        makeProject({
          slug: 'bad-cycle',
          architecture: {
            direction: 'LR',
            nodes: [
              { id: 'a', label: 'A', detail: 'First.', kind: 'process' },
              { id: 'b', label: 'B', detail: 'Second.', kind: 'process' },
            ],
            edges: [
              { from: 'a', to: 'b' },
              { from: 'b', to: 'a' },
            ],
          },
        }),
      ]),
    ).toThrow(/cycle/i);

    expect(() =>
      validateAndProcessProjects([
        makeProject({
          slug: 'bad-media',
          media: [{ type: 'image', src: '../secret.png', alt: 'Bad path' }],
        }),
      ]),
    ).toThrow();
  });

  it('computes LR and TB ELK layouts, wraps node boxes, and falls back to TB when LR exceeds desktop budget', async () => {
    const sized = measureNodeBox({
      id: 'n1',
      label: 'Provider-Agnostic LLMClient Service Node',
      detail: 'Test.',
      kind: 'service',
    });
    expect(sized.lines.length).toBeLessThanOrEqual(2);
    expect(sized.width).toBeGreaterThanOrEqual(140);

    const view = await buildArchitectureViewData({
      direction: 'LR',
      nodes: [
        { id: 'a', label: 'API Server', detail: 'Handles HTTP.', kind: 'service' },
        { id: 'b', label: 'Future Worker', detail: 'Queued work.', kind: 'process', planned: true },
      ],
      edges: [{ from: 'a', to: 'b', label: 'future job' }],
    });

    expect(view.desktop.direction).toBe('LR');
    expect(view.mobile.direction).toBe('TB');
    expect(view.desktop.edges[0].planned).toBe(true);
    expect(view.desktop.edges[0].path).toMatch(/^M /);
    expect(view.mobile.nodes[1].planned).toBe(true);

    // Wide 8-step LR chain should fall back to TB on desktop instead of downscaling below 12px
    const chain = await buildArchitectureViewData({
      direction: 'LR',
      nodes: Array.from({ length: 8 }, (_, idx) => ({
        id: `s${idx}`,
        label: `Pipeline Stage Number ${idx + 1}`,
        detail: 'Step detail.',
        kind: 'process' as const,
      })),
      edges: Array.from({ length: 7 }, (_, idx) => ({
        from: `s${idx}`,
        to: `s${idx + 1}`,
        label: `payload ${idx + 1}`,
      })),
    });
    expect(chain.desktop.direction).toBe('TB');
    expect(chain.desktop.width).toBeLessThanOrEqual(DESKTOP_DIAGRAM_MAX_WIDTH);

    // Every ELK-placed edge label rect must sit clear of every node rect
    for (const layout of [view.desktop, view.mobile, chain.desktop, chain.mobile]) {
      for (const edge of layout.edges) {
        if (!edge.labelWidth || !edge.labelHeight) continue;
        for (const node of layout.nodes) {
          const overlaps =
            edge.labelX + edge.labelWidth > node.x &&
            edge.labelX < node.x + node.width &&
            edge.labelY + edge.labelHeight > node.y &&
            edge.labelY < node.y + node.height;
          expect(overlaps).toBe(false);
        }
      }
    }
  });

  it('ranks command-palette queries in tiers across real project fields', () => {
    const profileFixture = validateProfile({
      ...validProfile,
      focus_areas: [
        {
          title: 'LLM Pipelines & Evaluation',
          bullets: ['Designed learn-assist to test whether an automated pipeline works cleanly.'],
        },
      ],
      skills: [
        { category: 'Graphics', items: ['Vulkan 1.1–1.4'] },
        { category: 'AI Frameworks', items: ['Multi-Provider LLM Clients'] },
      ],
    });

    const projectFixtures = validateAndProcessProjects([
      makeProject({
        slug: 'graceplace',
        title: 'GracePlace Ibadan Management Platform',
        visibility: 'private',
        repo_url: undefined,
        priority: 1,
        summary: 'Church administration platform with a switchable multi-provider LLM reporting pipeline.',
        modules: [{ name: 'LLM Reporting & Exports', description: 'AI report parsing.' }],
        highlights: ['Multi-subdomain Express API.'],
        stack: ['TypeScript', 'Supabase'],
        category: 'AI Systems & Full-Stack Platform',
      }),
      makeProject({
        slug: 'learn-assist',
        title: 'learn-assist',
        priority: 1,
        summary: 'Empirical tutoring and evaluation pipeline for scanned technical textbooks.',
        highlights: ['Stage 1 math-PDF ingestion and cross-model verification.'],
        stack: ['Python', 'FastAPI OCR Microservice', 'Vision Models'],
        category: 'AI Systems & Educational Tooling',
      }),
      makeProject({
        slug: 'myg',
        title: 'MyG (VulkanMind)',
        priority: 2,
        summary: 'Local multi-agent AI system for Vulkan-Hpp/VMA graphics and C++ engineering.',
        highlights: [
          'Dual-path RAG combining metadata-filtered Qdrant queries with Graphify.',
          'Provider-agnostic LLMClient layer.',
        ],
        stack: ['Python', 'LangGraph', 'Qdrant'],
        category: 'LLM Agents & Developer Tooling',
      }),
      makeProject({
        slug: 'mobilecad',
        title: 'MobileCAD',
        priority: 7,
        summary: 'Native Android 3D CAD application targeting C++20 and Vulkan 1.1–1.4 with Cook-Torrance GGX shading.',
        highlights: ['Cook-Torrance PBR rendering loop on ANativeWindow.'],
        stack: ['C++', 'Vulkan', 'CMake'],
        category: 'Graphics & Mobile Systems',
      }),
      makeProject({
        slug: 'poot',
        title: 'Poot',
        priority: 8,
        summary: 'Prototype decentralized mobile compute and storage network in C++23.',
        highlights: ['Erasure-coded shard engine and 10-node testnet.'],
        stack: ['C++23', 'PostgreSQL'],
        category: 'Distributed Systems & Infrastructure',
      }),
      makeProject({
        slug: 'clirt',
        title: 'clirt',
        priority: 5,
        summary: 'Custom T-shirt shop with browser drag-and-drop previews.',
        highlights: ['Drag custom artwork across sizes and colors.'],
        stack: ['TypeScript', 'SvelteKit'],
        category: 'Full-Stack Web & Mobile',
      }),
      makeProject({
        slug: '3ill',
        title: '3ill',
        priority: 6,
        summary: 'Multi-phone 3D scene reconstruction with Three.js coverage viewer.',
        highlights: ['COLMAP sparse registration and coverage frustum viewer.'],
        stack: ['Python', 'Three.js'],
        category: '3D Reconstruction & Computer Vision',
      }),
    ]);

    const index = buildSearchIndex(profileFixture, projectFixtures);

    const ragResults = filterSearchItems(index, 'rag');
    expect(ragResults[0]?.id).toBe('proj-myg');
    expect(ragResults.filter((item) => item.section === 'Projects').map((item) => item.id)).toEqual([
      'proj-myg',
    ]);
    expect(ragResults.some((item) => /mobilecad|cook-torrance/i.test(`${item.title} ${item.body}`))).toBe(false);

    const vulkanResults = filterSearchItems(index, 'vulkan');
    expect(vulkanResults.slice(0, 2).map((item) => item.id)).toEqual(['proj-myg', 'proj-mobilecad']);

    const llmTop3 = filterSearchItems(index, 'llm').slice(0, 3).map((item) => item.id);
    expect(llmTop3).toContain('proj-graceplace');
    expect(llmTop3).toContain('proj-learn-assist');
  });

  it('supports fuzzy subsequence only for 4+ chars or empty direct matches', () => {
    const sample: SearchIndexItem[] = [
      {
        id: 'p1',
        section: 'Projects',
        title: 'learn-assist',
        subtitle: 'AI Systems',
        href: '/projects/learn-assist',
        tags: ['python', 'fastapi', 'ocr'],
        body: '',
      },
      {
        id: 'pg1',
        section: 'Pages',
        title: 'How this site is built',
        subtitle: 'Pipeline architecture',
        href: '/how-this-site-is-built',
        tags: ['astro', 'elkjs'],
        body: '',
      },
    ];

    expect(filterSearchItems(sample, 'lrna')[0]?.id).toBe('p1');
    expect(filterSearchItems(sample, 'elkjs')[0]?.id).toBe('pg1');
    expect(filterSearchItems(sample, 'zzzzz')).toEqual([]);
  });
});
