/**
 * check.js — ロケール JSON どうしのズレを検出する。
 *
 * 型 (satisfies Dictionary) はキーの **欠落** を捕まえるが、JSON インポートは
 * オブジェクトリテラルではないので TypeScript の余剰プロパティ検査が効かず、
 * **余分なキー** は素通りする。翻訳を差し替えたときに残る古いキーはここで拾う。
 * 型で 8 割・このスクリプトで残り 2 割、という分担。
 */
import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

import { placeholdersOf } from './core.js';

/**
 * 辞書を走査して「葉のパス → 種別」の Map を作る。
 * 種別は 'string' | 'list' | 'other'。オブジェクトは中を掘るだけで葉にしない。
 */
export function collectKeyPaths(value, prefix = '', out = new Map()) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    out.set(prefix, kindOf(value));
    return out;
  }
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === 'object' && !Array.isArray(child)) {
      collectKeyPaths(child, path, out);
    } else {
      out.set(path, kindOf(child));
    }
  }
  return out;
}

function kindOf(value) {
  if (typeof value === 'string') return 'string';
  if (Array.isArray(value)) return value.every((v) => typeof v === 'string') ? 'list' : 'other';
  return 'other';
}

/** ドットを含むキーは resolveKey で掘れないので、基準辞書の時点で弾く */
export function findDottedKeys(value, prefix = '', out = []) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (key.includes('.')) out.push(path);
    findDottedKeys(child, path, out);
  }
  return out;
}

/**
 * 基準辞書と 1 ロケールを突き合わせる。
 *
 * missing / extra / kind は失敗、listLength は警告 (段落数が言語で変わるのは正当なこともある)。
 */
export function compareDictionaries(base, other) {
  const basePaths = collectKeyPaths(base);
  const otherPaths = collectKeyPaths(other);

  const missing = [];
  const extra = [];
  const kind = [];
  const placeholder = [];
  const listLength = [];

  for (const [path, baseKind] of basePaths) {
    if (!otherPaths.has(path)) {
      missing.push(path);
      continue;
    }
    const otherKind = otherPaths.get(path);
    if (baseKind !== otherKind) {
      kind.push({ path, expected: baseKind, actual: otherKind });
      continue;
    }
    const baseValue = getAt(base, path);
    const otherValue = getAt(other, path);
    if (baseValue === undefined || otherValue === undefined) continue;

    if (baseKind === 'string') {
      const want = placeholdersOf(baseValue);
      const got = placeholdersOf(otherValue);
      if (!sameSet(want, got)) {
        placeholder.push({ path, expected: [...want], actual: [...got] });
      }
    }
    if (baseKind === 'list') {
      if (baseValue.length !== otherValue.length) {
        listLength.push({ path, expected: baseValue.length, actual: otherValue.length });
      }
    }
  }

  for (const path of otherPaths.keys()) {
    if (!basePaths.has(path)) extra.push(path);
  }

  return { missing, extra, kind, placeholder, listLength };
}

/**
 * 葉の値を取り出す。キー自体にドットが含まれる辞書ではパスが曖昧になるので
 * 素朴に掘ると落ちる。ドットキーは findDottedKeys が別途エラーとして出すため、
 * ここでは undefined に倒して比較だけ諦める。
 */
function getAt(dict, path) {
  let value = dict;
  for (const part of path.split('.')) {
    if (value === null || typeof value !== 'object' || !(part in value)) return undefined;
    value = value[part];
  }
  return value;
}

function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/**
 * ディレクトリ内の *.json を全部読み、基準ロケールと突き合わせる。
 *
 * @param options.dir         ロケール JSON の置き場
 * @param options.base        基準ロケール名 (拡張子なし)
 * @param options.allowExtra  余分なキーを失敗にしない
 * @param options.strict      listLength の食い違いも失敗にする
 */
export async function checkLocaleDir(options) {
  const { dir, base = 'ja', allowExtra = false, strict = false } = options;

  const entries = (await readdir(dir)).filter((f) => extname(f) === '.json').sort();
  if (entries.length === 0) throw new Error(`[astro-i18n-dict] ${dir} に JSON がありません`);

  const baseFile = `${base}.json`;
  if (!entries.includes(baseFile)) {
    throw new Error(`[astro-i18n-dict] 基準ロケール ${baseFile} が ${dir} にありません`);
  }

  const load = async (file) => JSON.parse(await readFile(join(dir, file), 'utf8'));
  const baseDict = await load(baseFile);

  const dotted = findDottedKeys(baseDict);
  const locales = [];
  let ok = dotted.length === 0;

  for (const file of entries) {
    if (file === baseFile) continue;
    const name = basename(file, '.json');
    const result = compareDictionaries(baseDict, await load(file));
    const failed =
      result.missing.length > 0 ||
      result.kind.length > 0 ||
      result.placeholder.length > 0 ||
      (!allowExtra && result.extra.length > 0) ||
      (strict && result.listLength.length > 0);
    if (failed) ok = false;
    locales.push({ locale: name, file, failed, ...result });
  }

  return {
    ok,
    base,
    dir,
    keyCount: collectKeyPaths(baseDict).size,
    dottedKeys: dotted,
    locales,
  };
}
