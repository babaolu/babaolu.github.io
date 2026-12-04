import { getCollection, getEntry } from 'astro:content';
import {
  compareProjects,
  type OrderedProject,
  type ProfileData,
} from './portfolio.js';

export async function getPortfolioProfile(): Promise<ProfileData> {
  const entry = await getEntry('profile', 'profile');
  if (!entry) {
    throw new Error('Portfolio profile entry is missing from content store.');
  }
  return entry.data;
}

export async function getOrderedProjects(): Promise<OrderedProject[]> {
  const entries = await getCollection('projects');
  return entries
    .map((entry) => entry.data as OrderedProject)
    .sort((a, b) => a.order - b.order || compareProjects(a, b));
}
