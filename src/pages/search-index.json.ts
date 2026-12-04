import type { APIRoute } from 'astro';
import { getOrderedProjects, getPortfolioProfile } from '../lib/content.js';
import { formatDateRange } from '../lib/portfolio.js';
import type { SearchIndexItem } from '../lib/search.js';

export const GET: APIRoute = async () => {
  const [profile, projects] = await Promise.all([getPortfolioProfile(), getOrderedProjects()]);

  const items: SearchIndexItem[] = [
    {
      id: 'page-home',
      section: 'Pages',
      title: 'Home',
      subtitle: 'Selected work and profile overview',
      href: '/',
      keywords: `${profile.name} ${profile.tagline}`,
    },
    {
      id: 'page-projects',
      section: 'Pages',
      title: 'Projects',
      subtitle: 'Flagship and open-source engineering work',
      href: '/projects',
      keywords: 'projects portfolio software ai',
    },
    {
      id: 'page-experience',
      section: 'Pages',
      title: 'Experience & Education',
      subtitle: 'Engineering roles and academic background',
      href: '/experience',
      keywords: 'work career resume cv',
    },
    {
      id: 'page-about',
      section: 'Pages',
      title: 'About & Skills',
      subtitle: 'Focus areas, technical skills, and authorship model',
      href: '/about',
      keywords: 'skills stack contact bio',
    },
    {
      id: 'page-built',
      section: 'Pages',
      title: 'How this site is built',
      subtitle: 'Pipeline architecture and live GitHub Actions build status',
      href: '/how-this-site-is-built',
      keywords: 'architecture astro elkjs github actions yaml',
    },
  ];

  for (const project of projects) {
    items.push({
      id: `proj-${project.slug}`,
      section: 'Projects',
      title: project.title,
      subtitle: `${project.category}${project.visibility === 'private' ? ' · Private' : ''}`,
      href: `/projects/${project.slug}`,
      keywords: [project.slug, project.category, project.role ?? '', ...project.stack].join(' '),
    });
  }

  profile.experience.forEach((exp, idx) => {
    items.push({
      id: `exp-${idx}`,
      section: 'Experience',
      title: `${exp.title} — ${exp.org}`,
      subtitle: formatDateRange(exp.start, exp.end),
      href: '/experience',
      keywords: `${exp.title} ${exp.org} ${exp.summary}`,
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
        keywords: `${group.category} ${skill}`,
      });
    }
  }

  return new Response(JSON.stringify(items), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
