/**
 * astro-i18n-dict の型定義。実装は JS (ビルド無し) なので手で書いている。
 */

/** ロケール定義の入力。hreflang と path は省略時に導出する */
export interface LocaleInput {
  /** 言語切替 UI に出す表示名 (例 '日本語') */
  label?: string;
  /** hreflang 属性の値。既定はロケールキーそのもの */
  hreflang?: string;
  /** og:locale の値 (例 'ja_JP') */
  ogLocale?: string;
  /** URL の prefix。既定ロケールは '/'、他は '/<key>/' */
  path?: string;
}

/** 正規化後のロケール定義 */
export interface LocaleMeta {
  label: string;
  hreflang: string;
  ogLocale?: string;
  path: string;
}

export type MissingBehavior = 'warn' | 'throw' | 'silent';

/**
 * 値が string の葉だけをドット記法で列挙する。
 * これで t() のキーが縛られ、タイポはコンパイル時に落ちる。
 */
export type StringKey<T> = T extends object
  ? {
      [K in keyof T & string]: T[K] extends string
        ? K
        : T[K] extends readonly unknown[]
          ? never
          : T[K] extends object
            ? `${K}.${StringKey<T[K]>}`
            : never;
    }[keyof T & string]
  : never;

/** 値が string[] の葉だけを列挙する。tList() 用 */
export type ListKey<T> = T extends object
  ? {
      [K in keyof T & string]: T[K] extends readonly string[]
        ? K
        : T[K] extends string
          ? never
          : T[K] extends object
            ? `${K}.${ListKey<T[K]>}`
            : never;
    }[keyof T & string]
  : never;

export interface Translator<TDict> {
  /** 文字列を引く。`{n}` は vars で置換する */
  t(key: StringKey<TDict>, vars?: Record<string, string | number>): string;
  /** 文字列配列を引く */
  tList(key: ListKey<TDict>): string[];
}

export interface LocalizedUrlOptions {
  /** クエリを残す (既定 false) */
  keepQuery?: boolean;
  /** ハッシュを残す (既定 false)。1 ページ構成の言語切替で効く */
  keepHash?: boolean;
}

export interface AlternateLink {
  hreflang: string;
  href: string;
}

export interface CreateI18nConfig<TLocale extends string, TDict extends object> {
  locales: Record<TLocale, LocaleInput>;
  /**
   * NoInfer で推論の起点から外す。ここを推論に使わせると 'ja' 1 つだけが
   * 候補になり、TLocale がロケール全体ではなく 'ja' に潰れる。
   * (TypeScript 5.4 以降が要る)
   */
  defaultLocale: NoInfer<TLocale>;
  dictionaries: Record<TLocale, TDict>;
  /** 引けなかったキーの扱い。既定 'warn' (既定ロケールで代替しつつ警告) */
  onMissing?: MissingBehavior;
}

export interface I18n<TLocale extends string, TDict extends object> {
  locales: Record<TLocale, LocaleMeta>;
  defaultLocale: TLocale;
  localeList: TLocale[];
  dictionaries: Record<TLocale, TDict>;

  useTranslations(lang: TLocale): Translator<TDict>;
  getDictionary(lang: TLocale): TDict;
  isSupported(value: string): value is TLocale;

  getCurrentLang(url: URL | string): TLocale;
  getLocalizedUrl(url: URL | string, target: TLocale, options?: LocalizedUrlOptions): string;
  getAlternateLinks(url: URL | string, origin: string): AlternateLink[];
}

export function createI18n<TLocale extends string, TDict extends object>(
  config: CreateI18nConfig<TLocale, TDict>,
): I18n<TLocale, TDict>;

// --- 下位ユーティリティ (通常は createI18n 経由で足りる) ---

export function createTranslator<TDict extends object>(
  dict: TDict,
  options?: { fallback?: object; lang?: string; onMissing?: MissingBehavior },
): Translator<TDict>;

export function resolveKey(dict: object, key: string): unknown;
export function interpolate(template: string, vars?: Record<string, string | number>): string;
export function placeholdersOf(template: string): Set<string>;

export function normalizeLocales<TLocale extends string>(
  locales: Record<TLocale, LocaleInput>,
  defaultLocale: TLocale,
): Record<TLocale, LocaleMeta>;

export function detectLang<TLocale extends string>(
  url: URL | string,
  normalized: Record<TLocale, LocaleMeta>,
  defaultLocale: TLocale,
): TLocale;

export function localizedPath<TLocale extends string>(
  url: URL | string,
  target: TLocale,
  normalized: Record<TLocale, LocaleMeta>,
  defaultLocale: TLocale,
  options?: LocalizedUrlOptions,
): string;

export function alternateLinks<TLocale extends string>(
  url: URL | string,
  normalized: Record<TLocale, LocaleMeta>,
  defaultLocale: TLocale,
  origin: string,
): AlternateLink[];
