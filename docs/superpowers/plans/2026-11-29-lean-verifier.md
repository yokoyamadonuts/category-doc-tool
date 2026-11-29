# 検証を catdoc-verify に任せる 実装計画(計画 3、TS 版)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `src/domain/services/VerificationService.ts` をやめ、Lean で書いて正しさを証明した検証器 `catdoc-verify` を CLI、REST API、MCP の道具から呼ぶ。外に返す結果を Spring 版と同じ `VerificationReport` にし、実行ファイルを npm パッケージに入れて 0.2.0 にする。

**Architecture:** `catdoc-verified` を git submodule として `vendor/catdoc-verified/` に置く。`src/infrastructure/verifier/` が、YAML を読んだ設定を `catdoc-verify` の入力の JSON にし、`Bun.spawn` で実行ファイルを起動して `VerificationReport` を受け取る。実行ファイルは、環境変数、パッケージに入れた環境ごとの実行ファイル、submodule でビルドしたもの、の順に探す。

**Tech Stack:** Bun 1.3、TypeScript 5、zod 4、commander、Hono、MCP SDK、`catdoc-verified`(Lean 4 v4.36.0、elan)、GitHub Actions。

**Spec:** `vendor/catdoc-verified/docs/2026-11-29-catdoc-lean-verification-design.md`(Task 1 で入れる submodule の中。改訂 1 を先に読む)。`catdoc-verify` の約束は `vendor/catdoc-verified/README.md` の「`catdoc-verify` の約束」。

## Global Constraints

- `catdoc-verified` は git submodule として `vendor/catdoc-verified/` に置き、commit `f6d06f9a2ef2fcc690477e9d83af662ee8da64d2` に固定する。
- 検証の判定と誤りの文言は `catdoc-verify` が決める。TS の側では判定を足さず、文言を書き換えず、接頭辞(今の `[<id>] `)を付けず、項目を並べ替えず、落とさない。
- 外に返す検証の結果は `VerificationReport`(`{categories, functors, naturalTransformations, valid}`、項目は `{errors, id, name, valid, warnings}`)。`warnings` はいつも空の配列。今の `isValid`、`summary`、`timestamp`、`categoriesChecked` などはなくす。
- `catdoc-verify` への入力は `vendor/catdoc-verified/README.md` の入力の形に合わせる。カテゴリは `id`、`name`、`objects`(`[{id}]`)、`morphisms`(`[{id,name,source,target,identity}]`)、`compositions`(`[{first,then,result}]`)。関手と自然変換は今の YAML と同じ欄。
- `catdoc-verify` の終了コードが 0 でない、標準出力が空、`{"error":...}` が返る、タイムアウトのどれかなら、検証の失敗(`VerifierError`)として扱う。
- 実行ファイルを入れて配布する環境は macOS arm64 と Linux x64 だけ。ほかの環境では、何をすればよいかを書いた誤りで止まる。
- npm への公開(`npm publish`)は、この計画ではしない。ユーザーに確かめてから、ユーザーがする。push もユーザーに確かめてから。

## この計画で決めたこと

| 項目 | 決めたこと | 理由 |
|---|---|---|
| submodule の場所 | `vendor/catdoc-verified/` | `src/` と並べず、外から借りたものと分かるように |
| 実行ファイルを探す順 | 1. 環境変数 `CATDOC_VERIFY_PATH` 2. パッケージの `native/catdoc-verify-<platform>-<arch>`(`darwin-arm64`、`linux-x64`) 3. `vendor/catdoc-verified/build/bin/catdoc-verify`(開発用) | 配布と開発の両方で、設定なしに動く |
| どれもないとき | `VerifierError("catdoc-verify is not available for <platform>-<arch>. Set CATDOC_VERIFY_PATH to a catdoc-verify executable.")` | |
| タイムアウト | 環境変数 `CATDOC_VERIFY_TIMEOUT_MS`、既定 10000 | 大きな圏では時間が急に伸びる |
| 入力を作る元 | `YamlParser.parse` の結果(`ConfigData`)。ドメインのエンティティは使わない | エンティティには恒等射の印と合成の表がない。検証のためだけにエンティティを広げない |
| CLI の出力 | 既定は人が読む形(下の Task 5)。`--json` で `catdoc-verify` の出力をそのまま書く。使われていなかった `--categories`、`--functors`、`--natural-transformations` は消す | 今のフラグは受け取っても何もしない |
| CLI の終了コード | 0: すべて valid。1: どれかに誤り。2: 読めない YAML、検証の失敗 | 誤りと、道具の失敗を区別する |
| REST | `POST /api/validate` は `VerificationReport` を 200 で返す。検証の失敗は 500 で `{"error": <理由>}` | |
| MCP | `catdoc_validate` は `VerificationReport`(`categoryId` があればその項目)。`catdoc_validate_category`、`catdoc_validate_functor`、`catdoc_validate_natural_transformation` はその項目 `VerificationEntry`。静的な説明文の `validations` はなくす。見つからなければ今と同じ誤り | 1つずつ確かめる道具も、同じ検証器の結果の一部を返す |
| 空のカテゴリの警告 | なくす | `warnings` はいつも空 |
| init のひな形 | 2つの対象に恒等射(`identity: true`)を足し、ひな形がそのまま valid になるようにする | 今のひな形は、作った直後の検証で誤りになる |
| 例のデータ | `vendor/catdoc-verified/cases/dev-project/NOTES.md` と `cases/math-docs/NOTES.md` の足し方をそのまま `examples/` に入れる。dev-project は新しい射 `infra-auth-uses-db-via-user` を足す。math-docs は合成先の射を5つ足す | ユーザーが決めた |
| 版の照合 | テストで、`catdoc-verify --commit` が submodule の commit と同じかを確かめる。パッケージを組む CI でも、入れる実行ファイルごとに確かめる | 証明した版と動く版が同じことを、取り込む側でも確かめる |
| CLI の版 | `.version("1.0.0")` をやめ、`package.json` の `version` を読む | 0.2.0 と食い違わないように |

## Review Focus

1. **実行ファイルのない環境**(Windows、Linux arm64、macOS x64): CLI は Global Constraints の文言で終了コード 2、MCP は `isError` の結果、REST は 500。Task 3 のテスト。
2. **`catdoc-verify` が返らない、または異常終了する**: 既定 10 秒で止め、子プロセスを残さない。Task 3 の偽の実行ファイルのテスト。
3. **大きな入力**: 数 MB の入力でも、標準入力を書く間に標準出力を読んで詰まらない。Task 3 の大きな入力のテスト。
4. **古い形式の YAML**(`identity` を書かない): 読み込みは通り、検証が `missingIdentity` を返す。`identity: "yes"` のような型の誤りは zod の誤りで終了コード 2。Task 4 と Task 5 のテスト。
5. **日本語の ID と `∘`、`→`、`η`**: 入力から CLI の表示と MCP の JSON まで化けない。Task 3 と Task 5 のテスト。

---

## ファイルの構成

```
.gitmodules                                       新規
vendor/catdoc-verified/                           submodule
src/infrastructure/verifier/
  locate.ts                                       新規。実行ファイルを探す
  catdocVerify.ts                                 新規。起動して結果を読む
  input.ts                                        新規。ConfigData → 入力の JSON
  types.ts                                        新規。VerificationReport、VerificationEntry、VerifierError
src/infrastructure/parsers/YamlParser.ts          identity と compositions
src/application/cli/validate.ts                   書き直す。validateProject と表示
src/application/cli/init.ts                       ひな形に恒等射
src/application/api/server.ts                     /api/validate
src/presentation/mcp/tools/validate.ts            4つの道具
src/index.ts                                      validate のコマンド、--json、終了コード、版
src/domain/services/VerificationService.ts        削除
tests/domain/services/VerificationService.test.ts 削除
tests/infrastructure/verifier/*.test.ts           新規
tests/fixtures/fake-verify/                       新規。偽の実行ファイル
tests/…                                           既存のテストを直す
examples/dev-project/category.yaml, examples/math-docs/category.yaml
native/                                           CI が実行ファイルを置く(git では無視)
package.json                                      0.2.0、files、scripts
.gitignore                                        native/
.github/workflows/ci.yml                          新規
README.md, CHANGELOG.md                           直す、新規
```

---

### Task 1: submodule と実行ファイルのビルド

**Files:**
- Create: `.gitmodules`, `vendor/catdoc-verified/`
- Modify: `package.json`(scripts)、`.gitignore`

**Interfaces:**
- Produces: `bun run build:verifier`(`cd vendor/catdoc-verified && scripts/build-exe.sh`)。`vendor/catdoc-verified/build/bin/catdoc-verify`。

- [ ] **Step 1:** `git submodule add https://github.com/yokoyamadonuts/catdoc-verified.git vendor/catdoc-verified` を走らせ、`git -C vendor/catdoc-verified checkout f6d06f9a2ef2fcc690477e9d83af662ee8da64d2` で固定する。
- [ ] **Step 2:** `package.json` に `"build:verifier": "cd vendor/catdoc-verified && scripts/build-exe.sh"` を足し、`.gitignore` に `native/` を足す。
- [ ] **Step 3:** `bun run build:verifier` で実行ファイルができ、`vendor/catdoc-verified/build/bin/catdoc-verify --commit` が `f6d06f9a2ef2fcc690477e9d83af662ee8da64d2` を出すことを確かめる。
- [ ] **Step 4:** commit `chore: catdoc-verified を submodule として取り込む`。

### Task 2: YAML に恒等射の印と合成の表を足す

**Files:**
- Modify: `src/infrastructure/parsers/YamlParser.ts`, `tests/infrastructure/parsers/YamlParser.test.ts`

**Interfaces:**
- Produces:
  - `MorphismConfig` に `identity: boolean`(zod: `z.boolean().default(false)`)
  - `CompositionConfig = { first: string; then: string; result: string }`(zod: 3つとも `z.string().min(1)`)
  - `CategoryConfigItem` に `compositions: CompositionConfig[]`(zod: `.default([])`)

- [ ] **Step 1:** `YamlParser.test.ts` に `identity と compositions を読む`、`identity を書かなければ false、compositions は空`、`identity が真偽値でなければ読み込みで誤り` を足す。
- [ ] **Step 2:** `bun test tests/infrastructure/parsers` が失敗することを確かめる。
- [ ] **Step 3:** スキーマと型を直す。`toEntities` は変えない。
- [ ] **Step 4:** 同じテストが通ることを確かめる。
- [ ] **Step 5:** commit `feat: category.yaml に恒等射の印と合成の表を足す`。

### Task 3: `catdoc-verify` を探して呼ぶ

**Files:**
- Create: `src/infrastructure/verifier/types.ts`, `locate.ts`, `input.ts`, `catdocVerify.ts`, `tests/infrastructure/verifier/catdocVerify.test.ts`, `tests/infrastructure/verifier/locate.test.ts`, `tests/infrastructure/verifier/version.test.ts`, `tests/fixtures/fake-verify/{hang,crash,error,empty}.sh`

**Interfaces:**
- Consumes: `ConfigData`(Task 2)
- Produces:
  ```ts
  export type VerificationEntry = { errors: string[]; id: string; name: string; valid: boolean; warnings: string[] };
  export type VerificationReport = { categories: VerificationEntry[]; functors: VerificationEntry[];
    naturalTransformations: VerificationEntry[]; valid: boolean };
  export class VerifierError extends Error {}
  export function locateVerifier(env?: NodeJS.ProcessEnv, platform?: string, arch?: string): string  // 見つからなければ VerifierError
  export function toVerifierInput(config: ConfigData): unknown
  export async function runVerifier(config: ConfigData, options?: { path?: string; timeoutMs?: number }): Promise<VerificationReport>
  ```
  `runVerifier` は `Bun.spawn([path], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })` で起動し、標準入力に UTF-8 で書いて閉じるのと、標準出力を最後まで読むのを並べて待つ。タイムアウトで `kill()` し、`VerifierError("catdoc-verify timed out after <n> ms")`。

- [ ] **Step 1:** `locate.test.ts`: `CATDOC_VERIFY_PATH があればそれ`、`なければ native/catdoc-verify-<platform>-<arch>`、`それもなければ vendor のビルド`、`どれもなければ Global Constraints の文言の VerifierError`(platform `win32`、arch `x64` を渡す)。
- [ ] **Step 2:** `catdocVerify.test.ts`(本物の実行ファイル): `正しいカテゴリは valid`、`恒等射の欠けを文言どおりに返す`(`Object 'a' lacks an identity morphism (id: a → a)`)、`合成の欠けを文言どおりに返す`(`Missing composition: g∘f (a → c)`)、`日本語の ID が化けない`(`要件-認証`)、`5 MB の入力でも詰まらない`(多数の対象と恒等射。結果が valid)。
- [ ] **Step 3:** 同じファイルに偽の実行ファイルのテスト: `返らなければタイムアウトで VerifierError、子プロセスを残さない`(`hang.sh`、timeout 500 ms)、`終了コードが 0 でなければ VerifierError`、`{"error":...} なら理由つきの VerifierError`、`標準出力が空なら VerifierError`。
- [ ] **Step 4:** `version.test.ts`: `catdoc-verify --commit が submodule の commit と同じ`(`git -C vendor/catdoc-verified rev-parse HEAD` と比べる)。
- [ ] **Step 5:** `bun test tests/infrastructure/verifier` が失敗することを確かめる。
- [ ] **Step 6:** 4つのファイルを書く。
- [ ] **Step 7:** 同じテストが通ることを確かめる。
- [ ] **Step 8:** commit `feat: catdoc-verify を探して呼ぶ`。

### Task 4: 検証を `catdoc-verify` に置き換える

**Files:**
- Modify: `src/application/cli/validate.ts`, `src/application/api/server.ts`, `src/presentation/mcp/tools/validate.ts`, `src/application/cli/init.ts`, `examples/dev-project/category.yaml`, `examples/math-docs/category.yaml`, `tests/application/cli/validate.test.ts`, `tests/application/api/server.test.ts`, `tests/integration/api.test.ts`, `tests/integration/cli.test.ts`, `tests/application/cli/init.test.ts`, `tests/presentation/mcp/integration.test.ts`
- Delete: `src/domain/services/VerificationService.ts`, `tests/domain/services/VerificationService.test.ts`

**Interfaces:**
- Consumes: `runVerifier`, `VerificationReport`, `VerificationEntry`, `VerifierError`(Task 3)
- Produces: `export async function validateProject(config: ConfigData): Promise<VerificationReport>`。`export function findEntry(report, kind: "category" | "functor" | "naturalTransformation", id: string): VerificationEntry | undefined`(最初に一致した項目)。

- [ ] **Step 1:** テストを書き直す。
  - `validate.test.ts`: `正しい設定はすべて valid`、`恒等射の欠けは文言どおり`、`findEntry は最初に一致した項目を返す`。
  - `server.test.ts` と `integration/api.test.ts`: `POST /api/validate は VerificationReport を 200 で返す`(キーが `categories`、`functors`、`naturalTransformations`、`valid` だけ)、`検証が失敗したら 500 で {error}`(`CATDOC_VERIFY_PATH` に `crash.sh`)。
  - `presentation/mcp/integration.test.ts`: 4つの道具の出力の形(`catdoc_validate` は `VerificationReport`、`categoryId` つきと3つの個別の道具は `VerificationEntry`、見つからない ID は今と同じ誤り)。
  - `init.test.ts` と `integration/cli.test.ts`: `init のひな形はそのまま valid`、`examples の dev-project と math-docs はすべて valid`。
- [ ] **Step 2:** `bun test` が失敗することを確かめる。
- [ ] **Step 3:** `validate.ts` を `validateProject` と `findEntry` だけにする。REST と MCP を `VerificationReport` と `VerificationEntry` で書き直す。`VerificationService.ts` とそのテストを消す。
- [ ] **Step 4:** init のひな形に `id-obj-1`(`name: id`、`source: obj-1`、`target: obj-1`、`identity: true`)と `id-obj-2` を足し、`compositions` の書き方をコメントで示す。
- [ ] **Step 5:** 例のデータを直す。`vendor/catdoc-verified/cases/dev-project/NOTES.md` と `cases/math-docs/NOTES.md` の YAML を、そのまま `examples/*/category.yaml` に入れる(恒等射の射に `identity: true`、`metadata.isIdentity` は残す。合成先の射を NOTES の順に足す。math-docs の `forgetful-alg` の `morphismMapping` に5つを足す)。
- [ ] **Step 6:** `bun test`、`bun run typecheck`、`bun run lint` が通ることを確かめる。
- [ ] **Step 7:** commit `feat: 検証を catdoc-verify に置き換え、結果を VerificationReport にする`。

### Task 5: CLI の表示と終了コード

**Files:**
- Modify: `src/index.ts`, `src/application/cli/validate.ts`(表示の関数), `tests/integration/cli.test.ts`

**Interfaces:**
- Produces: `export function formatReport(report: VerificationReport): string`。形は次のとおり(誤りのない項目は1行、誤りのある項目はその下に誤りを1行ずつ字下げして並べる)。

  ```
  Categories (5)
    ✓ requirements
    ✗ infrastructure
        Missing composition: infra-user-uses-db∘infra-auth-uses-user (infra-k8s-auth → infra-database)
  Functors (4)
    ✓ specify-functor
  Natural transformations (0)

  ✗ 1 error in 1 of 9 items
  ```
  すべて valid なら最後の行は `✓ All 9 items are valid`。

- [ ] **Step 1:** `cli.test.ts` に、`bun src/index.ts validate` を子プロセスで走らせるテストを足す: `正しいプロジェクトは終了コード 0 で ✓ All`、`誤りのあるプロジェクトは終了コード 1 で文言を表示`、`--json は catdoc-verify の出力そのまま`、`読めない YAML は終了コード 2`、`CATDOC_VERIFY_PATH が crash.sh なら終了コード 2`、`--version は package.json の版`。
- [ ] **Step 2:** `bun test tests/integration/cli.test.ts` が失敗することを確かめる。
- [ ] **Step 3:** `formatReport` と `validate` のコマンドを書き直す(`--json`、終了コード、使われていなかったフラグを消す)。`.version()` を `package.json` から読む。
- [ ] **Step 4:** 同じテストが通ることを確かめる。
- [ ] **Step 5:** commit `feat: validate の表示を項目ごとにし、--json と終了コードを決める`。

### Task 6: パッケージと CI

**Files:**
- Create: `.github/workflows/ci.yml`, `scripts/pack-native.ts`, `CHANGELOG.md`
- Modify: `package.json`, `README.md`

**Interfaces:**
- Produces:
  - `package.json`: `"version": "0.2.0"`、`"files"` に `"native"` を足す、`"engines": { "bun": ">=1.3" }`。
  - `scripts/pack-native.ts <dir>`: `<dir>` に置いた `catdoc-verify-darwin-arm64` と `catdoc-verify-linux-x64` を `native/` に写し、それぞれの `--commit` が submodule の commit と同じかを確かめ(走らせられる環境のものだけ。走らせられないものは CI のその環境の job が確かめる)、実行の権限を付ける。
  - CI の job: `test`(`ubuntu-24.04`、`submodules: true`、elan、`bun run build:verifier`、`bun install`、`bun run ci`)、`native`(matrix: `macos-14` → `darwin-arm64`、`ubuntu-24.04` → `linux-x64`。`build:verifier` してから `--commit` を確かめ、`catdoc-verify-<platform>-<arch>` として artifact に上げる)、`package`(`native` の artifact を落として `bun scripts/pack-native.ts`、`npm pack --dry-run` の一覧に2つの実行ファイルがあることを確かめる)。`npm publish` の job は置かない。

- [ ] **Step 1:** `scripts/pack-native.ts` を書き、手元(macOS arm64)で `darwin-arm64` の1つだけを置いて走らせ、`native/` にでき、`npm pack --dry-run` に入ることを確かめる。
- [ ] **Step 2:** `ci.yml` を書き、YAML として読めることと、`test` の job の手順を手元でなぞって通ることを確かめる。
- [ ] **Step 3:** `README.md` を直す。検証の節(規則は `catdoc-verify` が決め、正しさは Lean で証明されていること。`identity` と `compositions` の書き方。誤りの文言は `vendor/catdoc-verified/README.md` の表を見ること)、CLI の出力と終了コード、`POST /api/validate` の応答の形、MCP の道具の出力、対応する環境と `CATDOC_VERIFY_PATH`、`git clone --recurse-submodules`。MCP の設定例の古いパッケージ名 `@anthropic-ai/catdoc-mcp` を `@mayyya/catdoc-mcp` に直す。
- [ ] **Step 4:** `CHANGELOG.md` に 0.2.0 を書く(互換を壊す変更: 検証の結果の形、CLI の終了コードとフラグ、MCP の道具の出力、恒等射の印と合成の表が要ること)。
- [ ] **Step 5:** `bun run ci` が通ることを確かめる。
- [ ] **Step 6:** commit `build: 実行ファイルを npm パッケージに入れ、CI を足して 0.2.0 にする`。push と `npm publish` はユーザーに確かめてから。
