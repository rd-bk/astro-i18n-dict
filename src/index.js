/**
 * astro-i18n-dict — 基準ロケールの JSON を単一ソースにした型付き多言語辞書。
 *
 * 設計の要点:
 *   - 辞書は **同期** で引く。1 ページに 15 回 await が並ぶ動的 import をやめ、
 *     コンポーネント側の Props は { lang } のままにする
 *   - キーはドット記法。型 (StringKey / ListKey) で縛るのでタイポはコンパイル時に落ちる
 *   - 実行時に引けなかったキーは既定ロケールで代替する。生のキー文字列を
 *     読者に見せるより、原文が出るほうがまだ良い
 */
import { createTranslator } from './core.js';
import { alternateLinks, detectLang, localizedPath, normalizeLocales } from './url.js';

export { createTranslator, interpolate, placeholdersOf, resolveKey } from './core.js';
export { alternateLinks, detectLang, localizedPath, normalizeLocales } from './url.js';

/**
 * @param config.locales        ロケール定義。label / hreflang / ogLocale / path
 * @param config.defaultLocale  既定ロケール。path 省略時は '/' になる
 * @param config.dictionaries   ロケール → 辞書オブジェクト
 * @param config.onMissing      'warn' (既定) | 'throw' | 'silent'
 */
export function createI18n(config) {
  const { locales, defaultLocale, dictionaries, onMissing = 'warn' } = config;
  const normalized = normalizeLocales(locales, defaultLocale);
  const localeList = Object.keys(normalized);

  for (const key of localeList) {
    if (!dictionaries[key]) {
      throw new Error(`[astro-i18n-dict] ロケール "${key}" の辞書がありません`);
    }
  }

  const base = dictionaries[defaultLocale];

  // ロケールごとに 1 回だけ作って使い回す
  const translators = new Map();
  const translatorFor = (lang) => {
    const key = localeList.includes(lang) ? lang : defaultLocale;
    let translator = translators.get(key);
    if (!translator) {
      translator = createTranslator(dictionaries[key], { fallback: base, lang: key, onMissing });
      translators.set(key, translator);
    }
    return translator;
  };

  return {
    locales: normalized,
    defaultLocale,
    localeList,
    dictionaries,

    /** そのロケールの { t, tList } を返す */
    useTranslations: translatorFor,

    /** 辞書そのものが要るとき (配列の中身を map したい等) */
    getDictionary: (lang) => dictionaries[localeList.includes(lang) ? lang : defaultLocale],

    isSupported: (value) => localeList.includes(value),

    getCurrentLang: (url) => detectLang(url, normalized, defaultLocale),

    getLocalizedUrl: (url, target, options) =>
      localizedPath(url, target, normalized, defaultLocale, options),

    getAlternateLinks: (url, origin) => alternateLinks(url, normalized, defaultLocale, origin),
  };
}
