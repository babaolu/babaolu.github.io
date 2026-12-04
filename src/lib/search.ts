export interface SearchIndexItem {
  id: string;
  section: 'Pages' | 'Projects' | 'Experience' | 'Skills';
  title: string;
  subtitle: string;
  href: string;
  keywords: string;
}

export function fuzzyScore(rawQuery: string, candidateText: string): number {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return 1;

  const text = candidateText.toLowerCase();
  if (text === query) return 1000;
  if (text.startsWith(query)) return 800 - (text.length - query.length) * 0.1;

  const substringIndex = text.indexOf(query);
  if (substringIndex !== -1) {
    const atWordBoundary = substringIndex === 0 || /[\s\-_/.]/.test(text[substringIndex - 1]);
    return (atWordBoundary ? 620 : 480) - substringIndex * 0.5;
  }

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
  return Math.max(10, 300 - gapPenalty * 4 - text.length * 0.2);
}

export function filterSearchItems(
  items: SearchIndexItem[],
  query: string,
  limit = 14,
): SearchIndexItem[] {
  const trimmed = query.trim();
  if (!trimmed) {
    const pages = items.filter((item) => item.section === 'Pages');
    const projects = items.filter((item) => item.section === 'Projects').slice(0, 6);
    return [...pages, ...projects].slice(0, limit);
  }

  const scored: Array<{ item: SearchIndexItem; score: number }> = [];
  for (const item of items) {
    const titleScore = fuzzyScore(trimmed, item.title);
    const metaScore = fuzzyScore(trimmed, `${item.subtitle} ${item.keywords}`);
    const combined = Math.max(titleScore * 1.4, metaScore);
    if (combined > 0) {
      scored.push({ item, score: combined });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.slice(0, limit).map((entry) => entry.item);
}
