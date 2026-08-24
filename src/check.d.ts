/** ロケール JSON の検査。CI から `astro-i18n-dict check` で叩くのが主用途 */

export type LeafKind = 'string' | 'list' | 'other';

export interface DiffResult {
  missing: string[];
  extra: string[];
  kind: { path: string; expected: LeafKind; actual: LeafKind }[];
  placeholder: { path: string; expected: string[]; actual: string[] }[];
  listLength: { path: string; expected: number; actual: number }[];
}

export interface LocaleDiff extends DiffResult {
  locale: string;
  file: string;
  failed: boolean;
}

export interface CheckResult {
  ok: boolean;
  base: string;
  dir: string;
  keyCount: number;
  dottedKeys: string[];
  locales: LocaleDiff[];
}

export function collectKeyPaths(value: unknown, prefix?: string, out?: Map<string, LeafKind>): Map<string, LeafKind>;
export function findDottedKeys(value: unknown, prefix?: string, out?: string[]): string[];
export function compareDictionaries(base: object, other: object): DiffResult;
export function checkLocaleDir(options: {
  dir: string;
  base?: string;
  allowExtra?: boolean;
  strict?: boolean;
}): Promise<CheckResult>;
