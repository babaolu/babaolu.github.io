import type { APIRoute } from 'astro';
import { getOrderedProjects, getPortfolioProfile } from '../lib/content.js';
import { buildSearchIndex } from '../lib/search.js';

export const GET: APIRoute = async () => {
  const [profile, projects] = await Promise.all([getPortfolioProfile(), getOrderedProjects()]);
  const items = buildSearchIndex(profile, projects);

  return new Response(JSON.stringify(items), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
