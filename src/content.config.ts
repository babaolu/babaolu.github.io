import { defineCollection } from 'astro:content';
import { z } from 'zod';
import {
  ProfileSchema,
  VisibleProjectSchema,
  loadProfileData,
  loadProjectsData,
} from './lib/portfolio.js';

const profile = defineCollection({
  loader: {
    name: 'portfolio-profile-loader',
    load: async ({ store, parseData }) => {
      const data = await loadProfileData();
      store.clear();
      const parsed = await parseData({
        id: 'profile',
        data: data as unknown as Record<string, unknown>,
      });
      store.set({ id: 'profile', data: parsed });
    },
  },
  schema: ProfileSchema,
});

const projects = defineCollection({
  loader: {
    name: 'portfolio-projects-loader',
    load: async ({ store, parseData }) => {
      const items = await loadProjectsData();
      store.clear();
      for (const project of items) {
        const parsed = await parseData({
          id: project.slug,
          data: project as unknown as Record<string, unknown>,
        });
        store.set({ id: project.slug, data: parsed });
      }
    },
  },
  schema: VisibleProjectSchema.extend({
    order: z.number().int(),
  }),
});

export const collections = { profile, projects };
