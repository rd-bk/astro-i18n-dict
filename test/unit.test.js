import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  alternateLinks,
  createI18n,
  createTranslator,
  detectLang,
  interpolate,
  localizedPath,
  normalizeLocales,
  placeholdersOf,
  resolveKey,
} from '../src/index.js';

const LOCALES = {
  ja: { label: '日本語', ogLocale: 'ja_JP' },
  en: { label: 'English', ogLocale: 'en_US' },
  'zh-cn': { label: '简体中文', hreflang: 'zh-CN' },
};

const JA = {
  site: { title: 'ルクスナイト' },
  news: { count: '{n}件の新着' },
  about: { paragraphs: ['一段落目', '二段落目'] },
};

test('resolveKey はドット記法で掘る', () => {
  assert.equal(resolveKey(JA, 'site.title'), 'ルクスナイト');
  assert.deepEqual(resolveKey(JA, 'about.paragraphs'), ['一段落目', '二段落目']);
  assert.equal(resolveKey(JA, 'site.missing'), undefined);
  assert.equal(resolveKey(JA, 'site.title.deeper'), undefined);
});

test('interpolate は未指定のプレースホルダを残す', () => {
  assert.equal(interpolate('{n}件', { n: 3 }), '3件');
  // 消すと「翻訳が壊れた」ことに気づけなくなるので、そのまま残す
  assert.equal(interpolate('{n}件と{m}件', { n: 3 }), '3件と{m}件');
  assert.equal(interpolate('固定', undefined), '固定');
});

test('placeholdersOf は名前を集める', () => {
  assert.deepEqual([...placeholdersOf('{current}/{total}ページ')], ['current', 'total']);
});

test('createTranslator: 見つからないキーは既定ロケールで代替する', () => {
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (m) => warnings.push(m);
  try {
    const { t, tList } = createTranslator({ site: {} }, { fallback: JA, lang: 'en' });
    assert.equal(t('site.title'), 'ルクスナイト');
    assert.deepEqual(tList('about.paragraphs'), ['一段落目', '二段落目']);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 2);
});

test('createTranslator: どこにも無ければキー自体を返す', () => {
  const { t, tList } = createTranslator(JA, { onMissing: 'silent' });
  assert.equal(t('does.not.exist'), 'does.not.exist');
  assert.deepEqual(tList('nope'), []);
});

test('createTranslator: onMissing=throw は投げる', () => {
  const { t } = createTranslator(JA, { onMissing: 'throw' });
  assert.throws(() => t('does.not.exist'), /does\.not\.exist/);
});

test('createTranslator: 型が違う値は「無い」とみなす', () => {
  const { t } = createTranslator({ about: { paragraphs: ['x'] } }, { onMissing: 'silent' });
  // 配列を t() で引いてもキーが返る (文字列化して出さない)
  assert.equal(t('about.paragraphs'), 'about.paragraphs');
});

test('normalizeLocales は path と hreflang を導出する', () => {
  const n = normalizeLocales(LOCALES, 'ja');
  assert.equal(n.ja.path, '/');
  assert.equal(n.en.path, '/en/');
  assert.equal(n.ja.hreflang, 'ja');
  assert.equal(n['zh-cn'].hreflang, 'zh-CN');
});

test('normalizeLocales は不正な設定を弾く', () => {
  assert.throws(() => normalizeLocales({}, 'ja'), /locales が空/);
  assert.throws(() => normalizeLocales(LOCALES, 'fr'), /defaultLocale/);
  assert.throws(() => normalizeLocales({ ja: {}, en: { path: '/en' } }, 'ja'), /スラッシュ/);
});

test('detectLang は先頭セグメントで判定し、外れたら既定に落ちる', () => {
  const n = normalizeLocales(LOCALES, 'ja');
  assert.equal(detectLang('/', n, 'ja'), 'ja');
  assert.equal(detectLang('/en/', n, 'ja'), 'en');
  assert.equal(detectLang('/zh-cn/about/', n, 'ja'), 'zh-cn');
  assert.equal(detectLang('/about/', n, 'ja'), 'ja');
  assert.equal(detectLang(new URL('https://example.com/en/'), n, 'ja'), 'en');
});

test('localizedPath はロケール prefix を差し替える', () => {
  const n = normalizeLocales(LOCALES, 'ja');
  assert.equal(localizedPath('/', 'en', n, 'ja'), '/en/');
  assert.equal(localizedPath('/en/', 'ja', n, 'ja'), '/');
  assert.equal(localizedPath('/en/about/', 'zh-cn', n, 'ja'), '/zh-cn/about/');
  assert.equal(localizedPath('/about/', 'en', n, 'ja'), '/en/about/');
  assert.throws(() => localizedPath('/', 'fr', n, 'ja'), /未知のロケール/);
});

test('localizedPath はクエリとハッシュを既定では落とす', () => {
  const n = normalizeLocales(LOCALES, 'ja');
  const url = new URL('https://example.com/en/?a=1#news');
  assert.equal(localizedPath(url, 'ja', n, 'ja'), '/');
  assert.equal(localizedPath(url, 'ja', n, 'ja', { keepHash: true }), '/#news');
  assert.equal(localizedPath(url, 'ja', n, 'ja', { keepQuery: true, keepHash: true }), '/?a=1#news');
});

test('alternateLinks は x-default を既定ロケールに向ける', () => {
  const n = normalizeLocales(LOCALES, 'ja');
  const links = alternateLinks('/en/', n, 'ja', 'https://example.com/');
  assert.deepEqual(links, [
    { hreflang: 'ja', href: 'https://example.com/' },
    { hreflang: 'en', href: 'https://example.com/en/' },
    { hreflang: 'zh-CN', href: 'https://example.com/zh-cn/' },
    { hreflang: 'x-default', href: 'https://example.com/' },
  ]);
});

test('createI18n: 辞書が欠けていたら作成時に落とす', () => {
  assert.throws(
    () => createI18n({ locales: LOCALES, defaultLocale: 'ja', dictionaries: { ja: JA } }),
    /辞書がありません/,
  );
});

test('createI18n: 未知のロケールは既定ロケールとして扱う', () => {
  const i18n = createI18n({
    locales: LOCALES,
    defaultLocale: 'ja',
    dictionaries: { ja: JA, en: JA, 'zh-cn': JA },
    onMissing: 'silent',
  });
  assert.equal(i18n.isSupported('en'), true);
  assert.equal(i18n.isSupported('fr'), false);
  assert.equal(i18n.useTranslations('fr').t('site.title'), 'ルクスナイト');
  assert.equal(i18n.getDictionary('fr'), JA);
});

test('createI18n: translator はロケールごとに使い回す', () => {
  const i18n = createI18n({
    locales: LOCALES,
    defaultLocale: 'ja',
    dictionaries: { ja: JA, en: JA, 'zh-cn': JA },
  });
  assert.equal(i18n.useTranslations('en'), i18n.useTranslations('en'));
  assert.equal(i18n.useTranslations('en').t('news.count', { n: 5 }), '5件の新着');
});
