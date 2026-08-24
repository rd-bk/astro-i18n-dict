/**
 * core.js — 辞書からの値の取り出しと補間。フレームワーク非依存。
 *
 * 型 (StringKey / ListKey) 側でキーは縛ってあるので、ここでの実行時エラーは
 * 「JSON がロケール間でズレている」ことを意味する。黙って握り潰さない。
 */

/** `{name}` 形式のプレースホルダ */
export const PLACEHOLDER = /\{(\w+)\}/g;

/**
 * ドット記法のキーで辞書を掘る。見つからなければ undefined。
 *
 * キーに `.` を含む JSON は掘れない。ロケール JSON のキーに `.` を使わないこと
 * (check サブコマンドが検出する)。
 */
export function resolveKey(dict, key) {
  let value = dict;
  for (const part of key.split('.')) {
    if (value === null || typeof value !== 'object' || !(part in value)) return undefined;
    value = value[part];
  }
  return value;
}

/**
 * `{n}` を vars の値で置換する。vars に無いキーはそのまま残す
 * (消すと「翻訳が壊れた」ことに気づけなくなる)。
 */
export function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(PLACEHOLDER, (whole, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/** 文字列中のプレースホルダ名を集める */
export function placeholdersOf(template) {
  const names = new Set();
  for (const m of String(template).matchAll(PLACEHOLDER)) names.add(m[1]);
  return names;
}

/**
 * 辞書 1 冊ぶんの t / tList を作る。
 *
 * @param dict     そのロケールの辞書
 * @param options.fallback     見つからないときに引く辞書 (既定ロケール)。省略可
 * @param options.lang         警告メッセージ用のロケール名
 * @param options.onMissing    'warn' (既定) | 'throw' | 'silent'
 */
export function createTranslator(dict, options = {}) {
  const { fallback, lang = '?', onMissing = 'warn' } = options;

  const miss = (key, detail) => {
    const message = `[astro-i18n-dict] ${lang}: ${detail} (key: ${key})`;
    if (onMissing === 'throw') throw new Error(message);
    if (onMissing === 'warn') console.warn(message);
  };

  /** 自ロケール → fallback の順に引く。型が合わない値は「無い」とみなす */
  const lookup = (key, wanted) => {
    const own = resolveKey(dict, key);
    if (matches(own, wanted)) return own;

    if (fallback && fallback !== dict) {
      const alt = resolveKey(fallback, key);
      if (matches(alt, wanted)) {
        miss(key, own === undefined ? '辞書に無いので既定ロケールで代替' : `型が ${wanted} でないので既定ロケールで代替`);
        return alt;
      }
    }
    return undefined;
  };

  const t = (key, vars) => {
    const value = lookup(key, 'string');
    if (value === undefined) {
      miss(key, '文字列として解決できない');
      return key;
    }
    return interpolate(value, vars);
  };

  const tList = (key) => {
    const value = lookup(key, 'list');
    if (value === undefined) {
      miss(key, '文字列配列として解決できない');
      return [];
    }
    return value;
  };

  return { t, tList };
}

function matches(value, wanted) {
  if (wanted === 'string') return typeof value === 'string';
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}
