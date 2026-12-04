import type { OrderedProject, ProfileData } from './portfolio.js';

export interface SearchIndexItem {
  id: string;
  section: 'Pages' | 'Projects' | 'Experience' | 'Skills';
  title: string;
  subtitle: string;
  href: string;
  tags: string[];
  body: string;
  priority?: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+.#]+/)
    .filter(Boolean);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fuzzySubsequenceScore(query: string, candidateText: string): number {
  const text = candidateText.toLowerCase();
  let qi = 0;
  let gapPenalty = 0;
  let lastMatch = -1;
  for (let ti = 0; ti < text.length && qi < query.length; ti++) {
    if (text[ti] === query[qi]) {
      if (lastMatch !== -1) {
        gapPenalty += ti - lastMatch - 1;
      }
      lastMatch = ti;
      qi++;
    }
  }
  if (qi < query.length) return -1;
  return Math.max(10, 300 - gapPenalty * 6 - text.length * 0.25);
}

function scoreNonFuzzy(item: SearchIndexItem, q: string): { tier: number; subscore: number } | null {
  const isShort = q.length < 4;
  const titleLower = item.title.toLowerCase();
  const titleWords = tokenize(titleLower);

  // Tier 1: Exact word or prefix match in the title
  if (titleLower === q) {
    return { tier: 5, subscore: 1000 };
  }
  if (titleWords.some((w) => w === q)) {
    return { tier: 5, subscore: 700 - titleWords.length * 5 };
  }
  if (titleWords.some((w) => w.startsWith(q))) {
    return { tier: 5, subscore: 400 - titleLower.length };
  }

  // Tier 2: Substring match in the title (for 4+ chars; short queries remain word-start only)
  if (!isShort) {
    const titleIdx = titleLower.indexOf(q);
    if (titleIdx !== -1) {
      return { tier: 4, subscore: 500 - titleIdx };
    }
  }

  // Tier 3: Match in tags / stack / category / module names
  const tagText = `${item.subtitle} ${item.tags.join(' ')}`.toLowerCase();
  const tagWords = tokenize(tagText);
  const exactTagMatches = tagWords.filter((w) => w === q).length;
  if (exactTagMatches > 0) {
    return { tier: 3, subscore: 700 + Math.min(200, exactTagMatches * 40) };
  }
  const prefixTagMatches = tagWords.filter((w) => w.startsWith(q)).length;
  if (prefixTagMatches > 0) {
    return { tier: 3, subscore: 400 + Math.min(150, prefixTagMatches * 30) };
  }
  if (!isShort && tagText.includes(q)) {
    return { tier: 3, subscore: 200 };
  }

  // Tier 4: Match in summary + highlights body (short queries match only at word starts)
  const bodyLower = item.body.toLowerCase();
  if (bodyLower) {
    const wordRe = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(q)}(?:$|[^a-z0-9])`);
    if (wordRe.test(bodyLower)) {
      return { tier: 2, subscore: 500 };
    }
    const wordStartRe = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(q)}`);
    if (wordStartRe.test(bodyLower)) {
      return { tier: 2, subscore: 380 };
    }
    if (!isShort) {
      const bodyIdx = bodyLower.indexOf(q);
      if (bodyIdx !== -1) {
        return { tier: 2, subscore: 300 - Math.min(250, bodyIdx * 0.2) };
      }
    }
  }

  return null;
}

function sectionFactor(section: SearchIndexItem['section']): number {
  switch (section) {
    case 'Projects':
      return 1;
    case 'Pages':
      return 0.92;
    case 'Experience':
      return 0.85;
    case 'Skills':
      return 0.45;
  }
}

export function buildSearchIndex(
  profile: ProfileData,
  projects: OrderedProject[],
): SearchIndexItem[] {
  const items: SearchIndexItem[] = [
    {
      id: 'page-home',
      section: 'Pages',
      title: 'Home',
      subtitle: 'Selected work and profile overview',
      href: '/',
      tags: [profile.name, 'portfolio'],
      body: profile.tagline,
    },
    {
      id: 'page-projects',
      section: 'Pages',
      title: 'Projects',
      subtitle: 'Flagship and open-source engineering work',
      href: '/projects',
      tags: ['projects', 'portfolio', 'ai', 'systems'],
      body: '',
    },
    {
      id: 'page-experience',
      section: 'Pages',
      title: 'Experience & Education',
      subtitle: 'Engineering roles and academic background',
      href: '/experience',
      tags: ['work', 'career', 'experience', 'education'],
      body: '',
    },
    {
      id: 'page-about',
      section: 'Pages',
      title: 'About & Skills',
      subtitle: 'Focus areas, technical skills, and authorship model',
      href: '/about',
      tags: ['skills', 'stack', 'contact', 'about'],
      body: profile.intro,
    },
    {
      id: 'page-built',
      section: 'Pages',
      title: 'How this site is built',
      subtitle: 'Pipeline architecture and live GitHub Actions build status',
      href: '/how-this-site-is-built',
      tags: ['architecture', 'astro', 'elkjs', 'github actions', 'yaml'],
      body: 'Single source of truth YAML portfolio pipeline and build-time ELK SVG layout.',
    },
  ];

  for (const project of projects) {
    const slugNeedle = project.slug.toLowerCase();
    const titleNeedle = project.title.toLowerCase();
    const matchingFocusTitles = profile.focus_areas
      .filter((area) =>
        area.bullets.some((bullet) => {
          const lower = bullet.toLowerCase();
          return lower.includes(slugNeedle) || lower.includes(titleNeedle);
        }),
      )
      .map((area) => area.title);

    items.push({
      id: `proj-${project.slug}`,
      section: 'Projects',
      title: project.title,
      subtitle: `${project.category}${project.visibility === 'private' ? ' · Private' : ''}`,
      href: `/projects/${project.slug}`,
      tags: [
        project.slug,
        project.category,
        ...(project.role ? [project.role] : []),
        ...project.stack,
        ...(project.modules?.map((m) => m.name) ?? []),
        ...matchingFocusTitles,
      ],
      body: [
        project.summary,
        ...project.highlights,
        ...(project.modules?.map((m) => m.description) ?? []),
      ].join(' '),
      priority: typeof project.priority === 'number' ? project.priority : 99,
    });
  }

  profile.experience.forEach((exp, idx) => {
    items.push({
      id: `exp-${idx}`,
      section: 'Experience',
      title: `${exp.title} — ${exp.org}`,
      subtitle: `${exp.start} – ${exp.end}`,
      href: '/experience',
      tags: [exp.title, exp.org],
      body: [exp.summary, ...exp.highlights].join(' '),
      priority: idx + 1,
    });
  });

  for (const group of profile.skills) {
    for (const skill of group.items) {
      items.push({
        id: `skill-${group.category}-${skill}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        section: 'Skills',
        title: skill,
        subtitle: group.category,
        href: '/about#heading-skills',
        tags: [group.category],
        body: '',
      });
    }
  }

  return items;
}

export function filterSearchItems(
  items: SearchIndexItem[],
  query: string,
  limit = 14,
): SearchIndexItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const pages = items.filter((item) => item.section === 'Pages');
    const projects = items.filter((item) => item.section === 'Projects').slice(0, 6);
    return [...pages, ...projects].slice(0, limit);
  }

  const directMatches: Array<{ item: SearchIndexItem; total: number }> = [];
  for (const item of items) {
    const res = scoreNonFuzzy(item, q);
    if (!res) continue;

    // Ensure Skills entries match cleanly below full Projects using the same keyword tier
    const base = res.tier * 2000 + res.subscore;
    const weighted = base * sectionFactor(item.section);
    const priorityTiebreak = item.priority !== undefined ? Math.max(0, 50 - item.priority) : 0;
    directMatches.push({ item, total: weighted + priorityTiebreak });
  }

  if (directMatches.length > 0 && q.length < 4) {
    directMatches.sort((a, b) => b.total - a.total || a.item.title.localeCompare(b.item.title));
    return directMatches.slice(0, limit).map((m) => m.item);
  }

  const scored: Array<{ item: SearchIndexItem; total: number }> = [...directMatches];
  const directIds = new Set(directMatches.map((m) => m.item.id));

  if (q.length >= 4 || directMatches.length === 0) {
    for (const item of items) {
      if (directIds.has(item.id)) continue;
      const titleFuzzy = fuzzySubsequenceScore(q, item.title);
      const tagFuzzy = fuzzySubsequenceScore(q, item.tags.join(' '));
      const best = Math.max(titleFuzzy, tagFuzzy * 0.7);
      if (best > 0) {
        scored.push({ item, total: best * sectionFactor(item.section) });
      }
    }
  }

  scored.sort((a, b) => b.total - a.total || a.item.title.localeCompare(b.item.title));
  return scored.slice(0, limit).map((entry) => entry.item);
}
