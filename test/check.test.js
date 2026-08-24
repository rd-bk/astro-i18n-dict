import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { checkLocaleDir, collectKeyPaths, compareDictionaries, findDottedKeys } from '../src/check.js';

const WORK = new URL('./.work/locales/', import.meta.url).pathname;

async function seed(files) {
  await rm(WORK, { recursive: true, force: true });
  await mkdir(WORK, { recursive: true });
  for (const [name, value] of Object.entries(files)) {
    await writeFile(join(WORK, `${name}.json`), JSON.stringify(value, null, 2));
  }
}

after(() => rm(new URL('./.work/', import.meta.url).pathname, { recursive: true, force: true }));

const BASE = {
  site: { title: 'タイトル' },
  news: { count: '{current}/{total}' },
  about: { paragraphs: ['一', '二'] },
};

test('collectKeyPaths は葉だけを種別つきで拾う', () => {
  const paths = collectKeyPaths(BASE);
  assert.deepEqual(
    [...paths.entries()].sort(),
    [
      ['about.paragraphs', 'list'],
      ['news.count', 'string'],
      ['site.title', 'string'],
    ],
  );
});

test('collectKeyPaths は文字列以外の配列を other にする', () => {
  assert.equal(collectKeyPaths({ a: [1, 2] }).get('a'), 'other');
  assert.equal(collectKeyPaths({ a: null }).get('a'), 'other');
});

test('findDottedKeys はドット記法で掘れないキーを見つける', () => {
  assert.deepEqual(findDottedKeys({ 'a.b': 'x', c: { 'd.e': 'y' } }), ['a.b', 'c.d.e']);
  assert.deepEqual(findDottedKeys(BASE), []);
});

test('compareDictionaries は欠落・余分・型・補間・要素数を分けて返す', () => {
  const diff = compareDictionaries(BASE, {
    site: {},
    news: { count: '{total}件' },
    about: { paragraphs: ['一'] },
    stale: 'いらないキー',
  });
  assert.deepEqual(diff.missing, ['site.title']);
  assert.deepEqual(diff.extra, ['stale']);
  assert.deepEqual(diff.placeholder, [
    { path: 'news.count', expected: ['current', 'total'], actual: ['total'] },
  ]);
  assert.deepEqual(diff.listLength, [{ path: 'about.paragraphs', expected: 2, actual: 1 }]);
});

test('compareDictionaries は種別違いを型として報告する', () => {
  const diff = compareDictionaries(BASE, { ...BASE, about: { paragraphs: 'ただの文字列' } });
  assert.deepEqual(diff.kind, [{ path: 'about.paragraphs', expected: 'list', actual: 'string' }]);
  // 型が違う時点で補間の比較はしない (二重報告を避ける)
  assert.deepEqual(diff.placeholder, []);
});

test('checkLocaleDir: 構造が揃っていれば ok', async () => {
  await seed({ ja: BASE, en: BASE, ko: BASE });
  const result = await checkLocaleDir({ dir: WORK, base: 'ja' });
  assert.equal(result.ok, true);
  assert.equal(result.keyCount, 3);
  assert.deepEqual(
    result.locales.map((l) => l.locale),
    ['en', 'ko'],
  );
});

test('checkLocaleDir: 欠落があれば ok=false', async () => {
  await seed({ ja: BASE, en: { site: { title: 'T' }, news: BASE.news, about: BASE.about }, ko: BASE });
  const bad = { ...BASE, site: {} };
  await seed({ ja: BASE, en: bad, ko: BASE });
  const result = await checkLocaleDir({ dir: WORK, base: 'ja' });
  assert.equal(result.ok, false);
  assert.equal(result.locales.find((l) => l.locale === 'en').failed, true);
  assert.equal(result.locales.find((l) => l.locale === 'ko').failed, false);
});

test('checkLocaleDir: --allow-extra は余分なキーを見逃す', async () => {
  await seed({ ja: BASE, en: { ...BASE, stale: 'x' } });
  assert.equal((await checkLocaleDir({ dir: WORK, base: 'ja' })).ok, false);
  assert.equal((await checkLocaleDir({ dir: WORK, base: 'ja', allowExtra: true })).ok, true);
});

test('checkLocaleDir: 要素数の違いは既定では警告、strict で失敗', async () => {
  await seed({ ja: BASE, en: { ...BASE, about: { paragraphs: ['one'] } } });
  assert.equal((await checkLocaleDir({ dir: WORK, base: 'ja' })).ok, true);
  assert.equal((await checkLocaleDir({ dir: WORK, base: 'ja', strict: true })).ok, false);
});

test('checkLocaleDir: 基準辞書のドットキーは全体を失敗させる', async () => {
  await seed({ ja: { 'a.b': 'x' }, en: { 'a.b': 'y' } });
  const result = await checkLocaleDir({ dir: WORK, base: 'ja' });
  assert.equal(result.ok, false);
  assert.deepEqual(result.dottedKeys, ['a.b']);
});

test('checkLocaleDir: 基準ロケールが無ければ投げる', async () => {
  await seed({ en: BASE });
  await assert.rejects(() => checkLocaleDir({ dir: WORK, base: 'ja' }), /基準ロケール ja\.json/);
});
