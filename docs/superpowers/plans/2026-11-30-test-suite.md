# テストの種類をそろえる 実装計画(TS 版)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 単体テストに加えて、性質のテスト(PBT、fast-check)、ミューテーションテスト(Stryker)、npm パッケージと MCP の stdio を通す E2E をそろえる。`bun run ci` の出力から余分な行をなくす。

**Architecture:** PBT は `tests/` の下に `*.property.test.ts` として置き、`bun test` で一緒に走る。E2E は `e2e/` に置き、`bun run ci` からは外して `bun run test:e2e` で走らせる(`npm pack` と依存の取得が要るため)。ミューテーションは `@stryker-mutator/core` と command runner で `bun test` を呼ぶ。

**Tech Stack:** Bun 1.3、TypeScript 5、fast-check、StrykerJS、MCP SDK(`StdioClientTransport`)、GitHub Actions。

**前提:** 計画 `2026-11-29-lean-verifier.md` を終えた main(963382b)。`catdoc-verify` は `vendor/catdoc-verified/build/bin/catdoc-verify`(`bun run build:verifier`)。

## Global Constraints

- 検証の判定と誤りの文言は `catdoc-verify` が決める。テストのために本番のコードへ判定を足さない。本番のコードを変えるのは、テストで本当の不具合が見つかったときだけ(先に落ちるテストを書く)。
- PBT は再現できること。種(seed)は環境変数 `FC_SEED` で与えられ、与えなければ決まった既定値を使い、失敗したときは種と経路を表示する。CI では既定値で走る。
- `bun run ci` は今と同じく lint、型検査、テストを走らせ、E2E とミューテーションは含めない。出力に、テストの意図しないログ(`SyntaxError: JSON Parse error ...`、接続の成功のログなど)を出さない。
- E2E は、`npm pack` で作った tarball を一時ディレクトリに入れ、入れた `catdoc` と `catdoc-mcp` を動かす。リポジトリの `src/` を直接は呼ばない。
- ミューテーションの対象は `src/infrastructure/verifier/**`、`src/application/cli/validate.ts`、`src/application/api/server.ts`(validate の経路)、`src/presentation/mcp/tools/validate.ts`、`src/infrastructure/parsers/YamlParser.ts`(identity と compositions のスキーマ)。測った点数をもとに break の閾値を決める(目安は 80% 以上)。
- 字下げは2文字の空白、文字列は二重引用符、文末にセミコロン(今のコードに合わせる)。
- push、PR、`npm publish` は、ユーザーに確かめてから。

## Tasks

### Task 1: テストの出力をきれいにする

**Files:** Modify: 余分な行を出しているテスト(`tests/integration/api.test.ts` など)、必要ならそのテストが使う fixture。

- [ ] **Step 1:** `bun test 2>&1` の出力から、テストの結果でない行を洗い出し、どのテストが出しているかを突き止める(`SyntaxError: JSON Parse error: Unexpected identifier "not"`、`Turso connected successfully ...`、`Turso connection closed` など)。
- [ ] **Step 2:** テストの側で直す。わざと壊れた入力を送るテストなら、そのログを捕まえて中身を確かめる(`console.error` を差し替えて、期待した誤りが出たことを assert し、元に戻す)。本番のログの文言は変えない。
- [ ] **Step 3:** `bun run ci 2>&1` に、テストの結果以外の行が残らないことを確かめる。
- [ ] **Step 4:** commit `test: テストの出力から余分なログをなくす`。

### Task 2: 性質のテスト(fast-check)

**Files:** Create: `tests/support/arbitraries.ts`(生成器)、`tests/infrastructure/verifier/input.property.test.ts`、`tests/infrastructure/verifier/catdocVerify.property.test.ts`、`tests/application/cli/formatReport.property.test.ts`、`tests/infrastructure/verifier/locate.property.test.ts`。Modify: `package.json`(devDependencies に `fast-check`、scripts に `test:pbt`)。

- [ ] **Step 1:** `fast-check` を devDependencies に足す。`tests/support/arbitraries.ts` に、プロジェクトの設定(`CategoryConfig` の形で、カテゴリ、対象、射、`identity`、`compositions`、関手、自然変換)を作る生成器を置く。日本語の ID と `∘`、`→`、`η` を含む文字も出るようにする。正しい圏だけでなく、壊れた参照も出るようにする。
- [ ] **Step 2:** 種の扱いを1か所にまとめる(`FC_SEED`、既定値、失敗したときの表示)。
- [ ] **Step 3:** (a) 生成した設定を YAML に書き出し、`YamlParser.parseContent` で読み、`toVerifierInput` で作った JSON を `JSON.parse` すると、生成した設定から期待される入力の形(対象は `{id}` だけ、射は `{id,name,source,target,identity}`、`compositions`、関手と自然変換の欄)と一致する。
- [ ] **Step 4:** (b) 生成した設定で `runVerifier` を呼ぶと、結果が約束の形(`categories`、`functors`、`naturalTransformations`、`valid` だけ。項目は `{errors,id,name,valid,warnings}`、`warnings` は空)で、項目は入力と同じ数と順で並び、最上位の `valid` はすべての項目の `valid` の論理積、項目の `valid` は `errors` が空のとき。実行ファイルを呼ぶので、回数は控えめにする(例: 50 回)。
- [ ] **Step 5:** (c) 任意の `VerificationReport`(生成器で作る)に対して `formatReport` は例外を出さず、すべての項目の ID がちょうど1回、すべての誤りの文言がそのまま1回ずつ現れ、最後の行は `report.valid` に応じた形になる。
- [ ] **Step 6:** (d) 任意の環境変数、platform、arch、一時ディレクトリの root の組で、`locateVerifier` が決めた順(`CATDOC_VERIFY_PATH`、`native/`、vendor のビルド、誤り)に従う。
- [ ] **Step 7:** `bun test` が通ることを確かめる。PBT がテストの全体の時間を大きく伸ばさないこと(目安: 合わせて 10 秒以内)。
- [ ] **Step 8:** commit `test: fast-check で性質のテストを足す`。

### Task 3: E2E(npm パッケージと MCP の stdio)

**Files:** Create: `e2e/package.e2e.test.ts`(または同じ働きのファイル)、必要なら `e2e/support/*.ts`。Modify: `package.json`(scripts に `test:e2e`)、`.github/workflows/ci.yml`(`package` の job で E2E を走らせる)、`bunfig.toml` か scripts(`bun run ci` の `bun test` が `e2e/` を拾わないように)。

- [ ] **Step 1:** E2E の前準備: `npm pack` で tarball を作り、一時ディレクトリに `package.json` を置いて `bun add <tarball>` で入れる。入れた `node_modules/.bin/catdoc` と `catdoc-mcp` を使う。テストの最後に一時ディレクトリを消す。
- [ ] **Step 2:** CLI: 入れた `catdoc init` のあと `catdoc validate` が終了コード 0 で `✓ All` の行を出す。壊れたプロジェクト(恒等射が欠ける)で終了コード 1 と、`catdoc-verify` の文言そのまま(`Object '<id>' lacks an identity morphism (id: <id> → <id>)`)。`--json` が `VerificationReport` の JSON。`--version` が `package.json` の版。
- [ ] **Step 3:** MCP: 入れた `catdoc-mcp` を MCP SDK の `Client` と `StdioClientTransport` で起動し、`catdoc_validate`(`VerificationReport`)と `catdoc_validate_category`(`VerificationEntry`)を呼んで形を確かめる。壊れたプロジェクトで誤りの文言そのまま。見つからない ID で今と同じ誤り(`isError`)。MCP サーバーがプロジェクトの場所をどう受け取るかは `src/mcp.ts` を読んで合わせる。
- [ ] **Step 4:** `bun run ci` が E2E を走らせないことを確かめる。`bun run test:e2e` を手元(macOS arm64)で走らせて通ることを確かめる。
- [ ] **Step 5:** CI の `package` の job(ubuntu-24.04、linux x64)で、両方の実行ファイルを入れた tarball に対して E2E を走らせる。手元で Linux の道を確かめられるなら Docker で確かめる(できなければ、そう書く)。
- [ ] **Step 6:** commit `test: npm パッケージと MCP の stdio を通す E2E を足す`。

### Task 4: ミューテーションテスト(Stryker)

**Files:** Create: `stryker.config.json`(または `.mjs`)。Modify: `package.json`(devDependencies、scripts に `test:mutation`)、`.gitignore`(`reports/`、`.stryker-tmp/`)、テスト(生き残った変異を殺すため)、`.github/workflows/mutation.yml`(新規)。

- [ ] **Step 1:** `@stryker-mutator/core` を入れる。Bun 向けの runner がなければ command runner で `bun test <対象に関わるテスト>` を呼ぶ。sandbox に `vendor/catdoc-verified` の大きなビルド物(`.lake` など)を写さないようにし、実行ファイルは `CATDOC_VERIFY_PATH` で sandbox の外のものを使う。`version.test.ts` のように sandbox で意味のないテストは、変異の実行から外す。
- [ ] **Step 2:** 対象のファイル(Global Constraints)を mutate にして測る。点数、Killed、Survived、NoCoverage、Timeout、かかった時間を記録する。
- [ ] **Step 3:** 意味のある生き残り(`Survived`、`NoCoverage`)ごとに、それを殺す最小の入力と観測できる違いを考え、テストを足す。同じ変異が本当に同じ振る舞いになるもの(等価な変異)は、理由を書いて残す。
- [ ] **Step 4:** 点数が目安の 80% 以上になるまで繰り返し、測った点数をもとに `thresholds.break` を決める(測った値より少し下)。
- [ ] **Step 5:** `bun run test:mutation` を足す。CI の job は、かかる時間を測って決める。1回が数分で済むなら pull_request でも走らせ、長いなら `workflow_dispatch` と週1回の `schedule` にする。どちらにしたかと、かかった時間を README に書く。
- [ ] **Step 6:** commit `test: Stryker でミューテーションテストを足す`。

### Task 5: README の「テストの種類」

**Files:** Modify: `README.md`。

- [ ] **Step 1:** 「テストの種類」の節を足す。単体、PBT(`FC_SEED`)、ミューテーション(対象、閾値、直近の点数、CI での走らせ方)、E2E(何を確かめるか、`bun run test:e2e`、CI のどこで走るか)と、それぞれのコマンド。
- [ ] **Step 2:** `bun run ci` が通ることを確かめる。
- [ ] **Step 3:** commit `docs: テストの種類を README に書く`。
