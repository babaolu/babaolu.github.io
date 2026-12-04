export type ProjectStatus = 'active' | 'ongoing' | 'prototype' | 'completed';

export interface ExtraLink {
  label: string;
  url: string;
}

export interface ProjectModule {
  name: string;
  description: string;
}

export interface PortfolioProject {
  slug: string;
  title: string;
  visibility: 'public' | 'private';
  repo_url?: string | null;
  live_url?: string | null;
  extra_links?: ExtraLink[];
  status?: ProjectStatus;
  priority?: number;
  summary: string;
  modules?: ProjectModule[];
  highlights: string[];
  stack: string[];
  role?: string | null;
  category: string;
  started?: string;
  last_active?: string;
  featured: boolean;
  hidden: boolean;
  source: 'auto' | 'manual';
  approved: true;
  order: number;
}

const MONTH_ABBR: Record<string, string> = {
  '01': 'Jan',
  '02': 'Feb',
  '03': 'Mar',
  '04': 'Apr',
  '05': 'May',
  '06': 'Jun',
  '07': 'Jul',
  '08': 'Aug',
  '09': 'Sep',
  '10': 'Oct',
  '11': 'Nov',
  '12': 'Dec',
};

export function formatYm(value?: string | null): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const match = /^(\d{4})-(\d{2})$/.exec(text);
  if (!match) return text;
  const month = MONTH_ABBR[match[2]];
  return month ? `${month} ${match[1]}` : text;
}

export function formatDateRange(
  start?: string | null,
  end?: string | null,
  status?: ProjectStatus | null,
): string {
  const startLabel = formatYm(start);
  const endLabel =
    status === 'active' || status === 'ongoing' ? 'Present' : formatYm(end);

  if (startLabel && endLabel) {
    return startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
  }
  return startLabel || endLabel;
}

export function buildPrivateInquiryHref(email: string, projectTitle: string): string {
  const subject = encodeURIComponent(`Portfolio: ${projectTitle}`);
  return `mailto:${email}?subject=${subject}`;
}

export function formatStatusLabel(status?: ProjectStatus | null): string {
  if (!status) return '';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function renderInlineMarkdown(input: string): string {
  const escaped = input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

  const withLinks = escaped.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_m, label: string, url: string) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer" class="inline-link">${label}</a>`,
  );

  return withLinks.replace(/`([^`]+)`/g, (_m, code: string) => `<code>${code}</code>`);
}
