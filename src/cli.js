#!/usr/bin/env node
/**
 * cli.js — ロケール JSON の検査。CI とローカルの両方で回す。
 *
 *   astro-i18n-dict check [dir]     ロケール間のズレを検査する (ズレがあれば exit 1)
 *
 * オプション:
 *   --base <locale>   基準ロケール (既定: ja)
 *   --allow-extra     余分なキーを失敗にしない (翻訳の先行投入中など)
 *   --strict          配列の要素数の食い違いも失敗にする
 *
 * dir の既定は src/i18n/locales。
 */
import { checkLocaleDir } from './check.js';

const DEFAULT_DIR = 'src/i18n/locales';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      args[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
    } else {
      args._.push(a);
    }
  }
  return args;
}

function usage() {
  console.log(`astro-i18n-dict check [dir]   ロケール JSON のズレを検査する

  dir               既定 ${DEFAULT_DIR}
  --base <locale>   基準ロケール (既定 ja)
  --allow-extra     余分なキーを失敗にしない
  --strict          配列の要素数の食い違いも失敗にする`);
}

function report(result) {
  const label = `${result.dir} (基準 ${result.base}, ${result.keyCount} キー)`;

  if (result.dottedKeys.length > 0) {
    console.error(`✗ 基準辞書にドットを含むキーがある。ドット記法で掘れないので改名すること:`);
    for (const path of result.dottedKeys) console.error(`    ${path}`);
  }

  for (const locale of result.locales) {
    const lines = [];
    for (const path of locale.missing) lines.push(`欠落  ${path}`);
    for (const path of locale.extra) lines.push(`余分  ${path}`);
    for (const e of locale.kind) lines.push(`型   ${e.path} — 基準は ${e.expected} だが ${e.actual}`);
    for (const e of locale.placeholder) {
      lines.push(`補間  ${e.path} — 基準は {${e.expected.join('} {')}} だが {${e.actual.join('} {')}}`);
    }
    for (const e of locale.listLength) {
      lines.push(`要素数 ${e.path} — 基準は ${e.expected} 件だが ${e.actual} 件`);
    }

    if (lines.length === 0) {
      console.log(`✓ ${locale.locale}`);
    } else {
      console[locale.failed ? 'error' : 'warn'](`${locale.failed ? '✗' : '!'} ${locale.locale}`);
      for (const line of lines) console.log(`    ${line}`);
    }
  }

  console.log(result.ok ? `\n✓ ${label} — ズレなし` : `\n✗ ${label} — 上記を直すこと`);
}

const args = parseArgs(process.argv.slice(2));
const command = args._[0] ?? 'check';

if (args.help || args.h || command === 'help') {
  usage();
  process.exit(0);
}

if (command !== 'check') {
  console.error(`不明なコマンド: ${command}`);
  usage();
  process.exit(2);
}

try {
  const result = await checkLocaleDir({
    dir: args._[1] ?? DEFAULT_DIR,
    base: typeof args.base === 'string' ? args.base : 'ja',
    allowExtra: Boolean(args['allow-extra']),
    strict: Boolean(args.strict),
  });
  report(result);
  process.exit(result.ok ? 0 : 1);
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
