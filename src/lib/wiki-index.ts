import { newestFirst, parseEntryId, type RelatedLike } from './content-utils';
import type { Locale } from '../i18n/routing';

type Entry = RelatedLike & { data: { draft?: boolean; noindex?: boolean } };
const key = (...fields: string[]) => JSON.stringify(fields);

function bucket<T>(map: Map<string, T>, id: string, make: () => T): T {
  if (!map.has(id)) map.set(id, make());
  return map.get(id)!;
}

// Build secondary indexes only from the visible collection. Maps and arrays
// remain private; a consumer sorting a list cannot change another query.
export function indexWiki<T extends Entry>(entries: T[], dev: boolean, slugify: (tag: string) => string) {
  const byId = new Map<string, T>();
  const articles = new Map<string, T[]>();
  const categories = new Map<string, T[]>();
  const tags = new Map<string, T[]>();
  const names = new Map<string, string>();
  const counts = new Map<string, Map<string, number>>();
  const editions = new Map<string, Set<Locale>>();
  const addLocale = (id: string, locale: Locale) =>
    bucket(editions, id, () => new Set<Locale>()).add(locale);
  for (const entry of entries) {
    if (entry.data.draft && !dev) continue;
    byId.set(entry.id.replace(/\.mdx$/, ''), entry);
    const parts = parseEntryId(entry.id);
    if (!parts) continue;
    const { locale, category, slug } = parts;
    bucket(articles, locale, () => []).push(entry);
    bucket(categories, key(category, locale), () => []).push(entry);
    addLocale(key('category', category), locale);
    if (!entry.data.noindex) addLocale(key('entry', category, slug), locale);
    const byLabel = bucket(counts, locale, () => new Map<string, number>());
    const included = new Set<string>();
    for (const tag of entry.data.tags) {
      byLabel.set(tag, (byLabel.get(tag) ?? 0) + 1);
      const tagSlug = slugify(tag);
      if (included.has(tagSlug)) continue;
      included.add(tagSlug);
      const id = key(tagSlug, locale);
      if (!names.has(id)) names.set(id, tag);
      bucket(tags, id, () => []).push(entry);
      addLocale(key('tag', tagSlug), locale);
    }
  }
  for (const map of [categories, articles, tags]) {
    for (const items of map.values()) items.sort(newestFirst);
  }
  return {
    get: (id: string) => byId.get(id),
    category: (id: string, locale: Locale) => (categories.get(key(id, locale)) ?? []).slice(),
    recent: (locale: Locale, limit?: number) => (articles.get(locale) ?? []).slice(0, limit),
    locales: (...fields: string[]) => Array.from(editions.get(key(...fields)) ?? []),
    label: (slug: string, locale: Locale) => names.get(key(slug, locale)) ?? null,
    tagged: (slug: string, locale: Locale) => (tags.get(key(slug, locale)) ?? []).slice(),
    counts: (locale: Locale) => Array.from(counts.get(locale) ?? [], ([tag, count]) => ({tag, count}))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, locale)),
  };
}

// Share the in-flight work as well. Never keep a rejected read.
export function scopedLoader<T>(load: () => Promise<T>) {
  let active: { id: string; value: Promise<T> } | undefined;
  return (id?: string) => {
    if (!id) { active = undefined; return load(); }
    if (active?.id === id) return active.value;
    const value = load().catch((error) => {
      if (active?.value === value) active = undefined;
      throw error;
    });
    active = {id, value};
    return value;
  };
}
