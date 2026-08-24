# astro-i18n-dict

基準ロケール（例 `ja.json`）を単一ソースにした**型付き多言語辞書**。
`t('about.lead')` のキーをコンパイル時に縛り、ロケール間のズレを CLI で検査する。

Astro の i18n ルーティング（`prefixDefaultLocale: false`）を前提に URL ヘルパも持つが、
**`astro:i18n` は import しない**ので素の Node でも動く（テストも CLI もそのまま回る）。

- 実行時の辞書ロードは**同期**。1 ページに `await getTranslations()` が 15 回並ぶのをやめる
- 引けなかったキーは**既定ロケールで代替**する。生のキー文字列を読者に見せない
- 余分なキー（差し替え後に残った古い翻訳）は型では取れないので CLI で拾う

## なぜ型と CLI の二段構えなのか

`satisfies` や `Record<Locale, Dictionary>` の注釈は**キーの欠落**を捕まえる。
だが JSON インポートはオブジェクトリテラルではないため TypeScript の
余剰プロパティ検査が効かず、**余分なキーは素通りする**。
型で 8 割、`astro-i18n-dict check` で残り 2 割、という分担になっている。

## インストール

```sh
npm i -D github:rd-bk/astro-i18n-dict
```

Node 22.12 以上、TypeScript 5.4 以上 (`NoInfer` を使う)。ランタイム依存なし。

**npm 12 以降は git 依存が既定で禁止**（`allow-git=none`）なので、
そのままだと `EALLOWGIT` で撥ねられる。プロジェクトの `.npmrc` に次を置く。

```ini
; この package.json に直接書いた git 依存だけを許す（依存の依存は許さない）
allow-git=root
```

`.npmrc` だけでは「追加」と「更新」ができない（`npm i <git spec>` の時点では
package.json の記述がまだ古く、npm が root 由来の git 依存と見なせない）。
その 1 回だけ CLI で明示する。

```sh
npm i -D github:rd-bk/astro-i18n-dict#v0.1.0 --allow-git=all
```

## 使い方

### 1. ロケール JSON を置く

```
src/i18n/locales/
  ja.json     ← 基準。ここに無いキーは他言語にも存在してはいけない
  en.json
  zh-cn.json
```

キーに `.` を含めないこと（ドット記法で掘れなくなる。CLI が検出する）。

### 2. 辞書を組み立てる

```ts
// src/i18n/index.ts
import { createI18n } from 'astro-i18n-dict';

import ja from './locales/ja.json';
import en from './locales/en.json';
import zhCn from './locales/zh-cn.json';

/** ja.json の構造がそのまま型になる */
export type Dictionary = typeof ja;
export type SupportedLanguage = 'ja' | 'en' | 'zh-cn';

// この注釈が「他言語が ja と同じ構造を持つ」ことの強制点。
// キーが欠けていればここで型エラーになり、どのファイルが悪いかも出る。
const dictionaries: Record<SupportedLanguage, Dictionary> = { ja, en, 'zh-cn': zhCn };

export const i18n = createI18n({
  locales: {
    ja: { label: '日本語', ogLocale: 'ja_JP' },
    en: { label: 'English', ogLocale: 'en_US' },
    'zh-cn': { label: '简体中文', hreflang: 'zh-CN', ogLocale: 'zh_CN' },
  },
  defaultLocale: 'ja',
  dictionaries,
});
```

`path` と `hreflang` は省略時に導出する（既定ロケールは `/`、他は `/<key>/`)。

`tsconfig.json` に `"resolveJsonModule": true` が要る。

### 3. コンポーネントから引く

```astro
---
import { i18n } from '../i18n';
const { lang = 'ja' } = Astro.props;
const { t, tList } = i18n.useTranslations(lang);
---

<h2>{t('about.label')}</h2>
<p>{t('news.count', { n: 3 })}</p>
{tList('about.paragraphs').map((p) => <p>{p}</p>)}
```

存在しないキーは**コンパイルエラー**になる。`t()` は string の葉だけ、
`tList()` は string[] の葉だけを受け付ける。

### 4. head の hreflang

```astro
---
const alternates = i18n.getAlternateLinks(Astro.url, Astro.site.origin);
---
{alternates.map((a) => <link rel="alternate" hreflang={a.hreflang} href={a.href} />)}
```

`x-default` は既定ロケールに向く。

### 5. 言語切替

```astro
{i18n.localeList.map((key) => (
  <a href={i18n.getLocalizedUrl(Astro.url, key)}>{i18n.locales[key].label}</a>
))}
```

クエリとハッシュは既定で落とす。1 ページ構成でアンカー位置を保ちたいときだけ
`{ keepHash: true }` を渡す。

## CLI

```sh
npx astro-i18n-dict check                     # 既定 src/i18n/locales、基準 ja
npx astro-i18n-dict check src/i18n/locales --base ja
```

| オプション | 意味 |
|---|---|
| `--base <locale>` | 基準ロケール（既定 `ja`） |
| `--allow-extra` | 余分なキーを失敗にしない（翻訳を先行投入している最中など） |
| `--strict` | 配列の要素数の食い違いも失敗にする |

検出するもの:

| 種別 | 既定 | 内容 |
|---|---|---|
| 欠落 | 失敗 | 基準にあるキーが無い |
| 余分 | 失敗 | 基準に無いキーがある（差し替え後の残骸） |
| 型 | 失敗 | 基準が `string` なのに配列、など |
| 補間 | 失敗 | `{n}` の名前集合が基準と違う |
| 要素数 | 警告 | 配列の長さが違う（言語によって段落数が変わるのは正当なこともある） |
| ドットキー | 失敗 | 基準辞書のキーに `.` が含まれる |

`package.json` に入れて CI で回す。

```json
"scripts": { "i18n:check": "astro-i18n-dict check" }
```

## API

| | |
|---|---|
| `createI18n(config)` | 下の一式をまとめて返す |
| `i18n.useTranslations(lang)` | `{ t, tList }` |
| `i18n.getDictionary(lang)` | 辞書そのもの（配列の中身を map したいとき） |
| `i18n.getCurrentLang(url)` | URL からロケールを判定。外れたら既定ロケール |
| `i18n.getLocalizedUrl(url, target, opts?)` | ロケール prefix を差し替えたパス |
| `i18n.getAlternateLinks(url, origin)` | hreflang 一覧（`x-default` 込み） |
| `i18n.isSupported(value)` | 型ガード |
| `i18n.locales` / `localeList` / `defaultLocale` / `dictionaries` | 正規化済みの設定 |

`onMissing` で引けなかったキーの扱いを変えられる（`'warn'` 既定 / `'throw'` / `'silent'`）。

## 踏んだ罠（実装に織り込み済み）

- **補間で未指定のプレースホルダを消さない。** `{m}` を空文字にすると
  「翻訳が壊れている」ことに誰も気づけない。`{m}` のまま出す
- **型が違う値は「無い」とみなす。** `t()` で配列を引いたとき `String(value)` すると
  `一,二` のようなカンマ区切りが本番に出る。キーを返して目立たせる
- **キーにドットを含む辞書はパスが曖昧になる。** `{"a.b": "x"}` と `{"a": {"b": "x"}}` が
  同じパスに潰れる。検査時に落とす
- **`astro:i18n` を import しない。** 仮想モジュールなので Astro のビルド外では
  解決できず、パッケージ全体が `node --test` で回せなくなる。
  やっているのは規約どおりの文字列操作なので素の JS で足りる

## ライセンス

MIT
