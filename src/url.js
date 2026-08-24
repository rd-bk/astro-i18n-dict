/**
 * url.js — ロケールの判定と URL 組み立て。
 *
 * `astro:i18n` を **使わない**。あれは仮想モジュールで、Astro のビルド外
 * (node --test, CLI) では解決できず、パッケージ全体がテスト不能になる。
 * やっていることは prefixDefaultLocale: false の規約どおりの文字列操作なので、
 * 素の JS で書くほうが移植性も検証しやすさも上になる。
 */

/**
 * 設定の locales を正規化する。hreflang と path は省略時に導出する。
 *
 *   ja (既定)  → path '/'
 *   en         → path '/en/'
 */
export function normalizeLocales(locales, defaultLocale) {
  const keys = Object.keys(locales);
  if (keys.length === 0) throw new Error('[astro-i18n-dict] locales が空です');
  if (!keys.includes(defaultLocale)) {
    throw new Error(`[astro-i18n-dict] defaultLocale "${defaultLocale}" が locales にありません`);
  }

  const out = {};
  for (const key of keys) {
    const meta = locales[key] ?? {};
    const path = meta.path ?? (key === defaultLocale ? '/' : `/${key}/`);
    if (!path.startsWith('/') || !path.endsWith('/')) {
      throw new Error(`[astro-i18n-dict] locales.${key}.path は前後をスラッシュで囲むこと: "${path}"`);
    }
    out[key] = {
      label: meta.label ?? key,
      hreflang: meta.hreflang ?? key,
      ogLocale: meta.ogLocale,
      path,
    };
  }
  return out;
}

/** path ('/en/') から先頭セグメント ('en') を取る。既定ロケールは '' */
function segmentOf(path) {
  return path.replace(/^\/|\/$/g, '');
}

/**
 * URL からロケールを判定する。判定できなければ既定ロケール。
 *
 * @param url URL | string (pathname だけでもよい)
 */
export function detectLang(url, normalized, defaultLocale) {
  const pathname = typeof url === 'string' ? url : url.pathname;
  const first = pathname.replace(/^\//, '').split('/')[0];
  if (!first) return defaultLocale;

  for (const [key, meta] of Object.entries(normalized)) {
    const seg = segmentOf(meta.path);
    if (seg && seg === first) return key;
  }
  return defaultLocale;
}

/**
 * 現在の URL を別ロケールに置き換えた **パス** を返す。
 *
 * クエリとハッシュは既定では落とす。1 ページ構成でアンカーを保ちたい場合だけ
 * keepHash を立てる (言語切替でセクション位置を保てる)。
 */
export function localizedPath(url, target, normalized, defaultLocale, options = {}) {
  const { keepQuery = false, keepHash = false } = options;
  if (!normalized[target]) {
    throw new Error(`[astro-i18n-dict] 未知のロケール: "${target}"`);
  }

  const current = detectLang(url, normalized, defaultLocale);
  const pathname = typeof url === 'string' ? url : url.pathname;

  // 現在ロケールの prefix を外して「ロケール非依存の部分」を取り出す
  const currentPath = normalized[current].path;
  let rest = pathname.startsWith(currentPath) ? pathname.slice(currentPath.length) : pathname.replace(/^\//, '');
  rest = rest.replace(/^\//, '');

  let out = normalized[target].path + rest;

  if (typeof url !== 'string') {
    if (keepQuery && url.search) out += url.search;
    if (keepHash && url.hash) out += url.hash;
  }
  return out;
}

/**
 * head に出す hreflang の一覧を作る。x-default は既定ロケールに向ける。
 *
 * @param origin `https://example.com` のようなオリジン (末尾スラッシュ不要)
 */
export function alternateLinks(url, normalized, defaultLocale, origin) {
  const base = origin.replace(/\/$/, '');
  const links = Object.entries(normalized).map(([key, meta]) => ({
    hreflang: meta.hreflang,
    href: base + localizedPath(url, key, normalized, defaultLocale),
  }));
  links.push({
    hreflang: 'x-default',
    href: base + localizedPath(url, defaultLocale, normalized, defaultLocale),
  });
  return links;
}
