/**
 * Article loader with language fallback.
 *
 * Two distinct behaviors (intentional asymmetry — see PRD §9.3):
 *
 *   - getEntryWithFallback(category, slug, locale):
 *       SINGLE article. If the requested locale version is missing,
 *       fall back to English (DO NOT 404). Direct URL access must always resolve.
 *
 *   - getEntriesByCategory(category, locale):
 *       LIST page. Does NOT fall back. If the locale has no articles,
 *       return empty array → list page shows the "no articles" empty state.
 *
 * Why the asymmetry: list = accuracy (don't advertise content that doesn't exist);
 * detail = reachability (a URL shared on social media must never break).
 */

import { getCollection, type CollectionEntry } from 'astro:content';
import { defaultLocale, type Locale } from './routing';
import { slugifyTag } from '~/lib/url';
import { selectRelatedEntries } from '~/lib/content-utils';
import { indexWiki, scopedLoader } from '~/lib/wiki-index';

export type WikiEntry = CollectionEntry<'wiki'>;

export interface ResolvedEntry {
  entry: WikiEntry;
  /** The locale actually served (may differ from requested if fell back). */
  servedLocale: Locale;
  /** True when the requested locale was missing and English was served instead. */
  isFallback: boolean;
}

/**
 * Draft visibility rule: drafts are visible in dev (author preview) but
 * excluded from the production build everywhere (pages, lists, recent,
 * related, hreflang, sitemap).
 */
const isDev = import.meta.env.DEV;

const getIndex = scopedLoader(async () => indexWiki(await getCollection('wiki'), isDev, slugifyTag));
function wiki() {
  const id = process.env.WIKI_BUILD_ID;
  return getIndex(isDev || !id || process.env.PUBLICATION_SNAPSHOT_DISABLE === '1'
    ? undefined : JSON.stringify([process.cwd(), import.meta.env.MODE, id]));
}

// parseEntryId lives in lib/content-utils.ts (pure, vitest-testable).
export { parseEntryId } from '~/lib/content-utils';

/**
 * Load a single article. Falls back to English if the locale version is missing.
 * Returns null only when no version exists in any language (caller should 404).
 */
export async function getEntryWithFallback(
  category: string,
  slug: string,
  locale: Locale,
): Promise<ResolvedEntry | null> {
  const byId = await wiki();
  // 1. Try the requested locale first.
  const requested = byId.get(`${locale}/${category}/${slug}`);
  if (requested) {
    return { entry: requested, servedLocale: locale, isFallback: false };
  }

  // 2. Fall back to English (default locale).
  if (locale !== defaultLocale) {
    const fallback = byId.get(`${defaultLocale}/${category}/${slug}`);
    if (fallback) {
      return { entry: fallback, servedLocale: defaultLocale, isFallback: true };
    }
  }

  return null;
}

/**
 * List all articles in a category for a locale. Does NOT fall back to English.
 * An empty result means "this locale has no translated articles in this category".
 */
export async function getEntriesByCategory(category: string, locale: Locale): Promise<WikiEntry[]> {
  return (await wiki()).category(category, locale);
}

/**
 * All locales that have at least one indexable article for a given
 * (category, slug). Used to generate hreflang alternates. Only lists locales
 * whose page is actually built (the default-locale page exists only if an
 * English MDX exists), so alternates never point at a 404.
 *
 * noindex entries are skipped on purpose: their page renders
 * `noindex, nofollow`, so hreflang must not claim it as a language version —
 * the sitemap side enforces the same rule via astro.config's detailCoverage.
 * Category-level coverage (localesForCategory) deliberately still counts
 * noindex articles: the category list page itself is indexable.
 */
export async function localesForEntry(category: string, slug: string): Promise<Locale[]> {
  return (await wiki()).locales('entry', category, slug);
}

/**
 * All locales that have at least one published article in a category.
 * Drives the list-page hreflang alternates: declaring a locale whose list
 * page is the empty state would advertise a thin-content page (and must
 * mirror the sitemap-side coverage in astro.config.ts).
 */
export async function localesForCategory(category: string): Promise<Locale[]> {
  return (await wiki()).locales('category', category);
}

/**
 * Recent articles for a locale (for homepage "Recent Updates").
 */
export async function getRecentEntries(locale: Locale, limit = 6): Promise<WikiEntry[]> {
  return (await wiki()).recent(locale, limit);
}

/**
 * Related articles — three-tier fallback (Aniimo production lesson: word-level
 * tags rarely overlap, so a tags-only match left 54/56 articles with zero
 * related links). Tiers: shared tags → same category → newest site-wide (only
 * when nothing matched at all — a "Related" section of unrelated articles is
 * worse than none). Selection logic lives in selectRelatedEntries
 * (lib/content-utils.ts, vitest-loadable); this wrapper only loads the pool.
 */
export async function getRelatedEntries(
  current: WikiEntry,
  locale: Locale,
  limit = 3,
): Promise<WikiEntry[]> {
  const pool = (await wiki()).recent(locale).filter(e => e.id !== current.id);
  return selectRelatedEntries(pool, current, limit);
}

/**
 * All tags for a locale with article counts, most-used first.
 * Does NOT fall back to English (list accuracy rule — PRD §9.3).
 */
export async function getTagsWithCounts(locale: Locale): Promise<Array<{ tag: string; count: number }>> {
  return (await wiki()).counts(locale);
}

/**
 * All articles in a locale carrying a given tag (matched by slugified tag).
 * Does NOT fall back to English — empty result shows the empty state.
 */
export async function getEntriesByTag(tagSlug: string, locale: Locale): Promise<WikiEntry[]> {
  return (await wiki()).tagged(tagSlug, locale);
}

/**
 * All locales where at least one article carries this tag slug.
 * Used to build hreflang alternates that never point at a 404
 * (tag pages don't fall back to English).
 */
export async function localesForTag(tagSlug: string): Promise<Locale[]> {
  return (await wiki()).locales('tag', tagSlug);
}

/**
 * The display tag (original casing) for a tag slug in a locale,
 * or null when no article carries it.
 */
export async function tagLabelFor(tagSlug: string, locale: Locale): Promise<string | null> {
  return (await wiki()).label(tagSlug, locale);
}

// Staleness constants + predicate live in lib/content-utils.ts (pure,
// vitest-testable — this module imports astro:content and can't be loaded
// outside a build).
export { isPossiblyOutdated, STALE_AFTER_DAYS, STALE_CATEGORIES } from '~/lib/content-utils';
