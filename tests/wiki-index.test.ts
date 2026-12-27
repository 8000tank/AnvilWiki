import { expect, it, vi } from 'vitest';
import { indexWiki, scopedLoader } from '../src/lib/wiki-index';
import { defaultLocale } from '../src/i18n/routing';

it('preserves visibility, counts, stable ordering and tag slug collisions', () => {
  const locale = defaultLocale;
  const entry = (slug: string) => ({
    id: locale + '/test/' + slug + '.mdx',
    data: { date: new Date(0), category: 'test', tags: ['Test', 'test'], noindex: slug === 'z', draft: slug === 'd' },
  });
  const [z, a, d] = ['z', 'a', 'd'].map(entry);
  const make = (dev: boolean) => indexWiki([z, a, d], dev, tag => tag.toLowerCase());
  const index = make(false);
  expect(index.get(locale + '/test/d')).toBeUndefined();
  expect(make(true).get(locale + '/test/d')).toBe(d);
  expect(index.locales('entry','test','z')).toEqual([]);
  expect(index.locales('entry','test','a')).toEqual([locale]);
  expect(index.locales('category','test')).toEqual([locale]);
  expect(index.locales('tag','test')).toEqual([locale]);
  expect(index.recent(locale,1)).toEqual([a]);
  expect(index.category('missing',locale)).toEqual([]);
  expect(index.tagged('test',locale)).toEqual([a,z]);
  expect(index.counts(locale).map(x => x.count)).toEqual([2,2]);
  expect(index.label('test',locale)).toBe('Test');
  index.category('test', locale).pop();
  expect(index.category('test', locale)).toEqual([a,z]);
});

it('retries failed reads, shares a build only and bypasses development', async () => {
  const load = vi.fn(async () => ({})).mockRejectedValueOnce(Error('read failed'));
  const get = scopedLoader(load);
  await expect(get('a')).rejects.toThrow('read failed');
  const one = get('a');
  expect(get('a')).toBe(one);
  await one;
  expect(await get('b')).not.toBe(await one);
  expect(await get()).not.toBe(await get());
  expect(load).toHaveBeenCalledTimes(5);
});
