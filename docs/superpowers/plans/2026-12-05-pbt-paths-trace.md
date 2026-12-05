# 経路と追跡の性質のテスト 実装計画(TS 版)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 経路の探索(`src/domain/services/TraversalService.ts` の `findPath`、`findAllPaths`、`findDomainPath`)と追跡(`src/application/cli/trace.ts` の `tracePath`、`traceDomainPath`、それを呼ぶ `src/presentation/mcp/tools/trace.ts`)に、fast-check の性質のテストを足す。性質は、テストの中に書いた独立の答え(オラクル)と比べて確かめる。そのあと Stryker で、この3つのファイルの点数を前後で測る。

**Architecture:** 生成器は `tests/support/graphArbitraries.ts`(新規)に置き、種と `assertProperty` は `tests/support/arbitraries.ts` のものを使う。テストは `*.property.test.ts` として置き、`bun test` と `bun run test:pbt` で走る。ミューテーションは別の設定 `stryker.trace.config.mjs` と `bun run test:mutation:trace` で走らせる(command runner は変異ごとに並べたテストをすべて走らせるので、検証器の重いテストと分ける)。

**Tech Stack:** Bun 1.3、TypeScript 5、fast-check 4.11.0、StrykerJS 10.1.1。

**前提:** main(c8938d0)から切ったブランチ `feature/pbt-paths-trace`。

## Global Constraints

- 本番のコードは変えない。下の「今の約束」に合わないように見える振る舞い(「気になる点」)も直さず、今の振る舞いをテストで固定し、報告に回す。テストで本当の不具合(下の約束にも反するもの)が見つかったら、直す前に止めて報告する。
- 性質は、テストの中に書いた独立のオラクル(素朴な BFS、単純な経路の全列挙、写像を順に当てる計算)と比べる。テストする関数そのものや `TraversalService` の別の関数をオラクルに使わない(`findAllPaths` の最短と `findPath` を比べる性質だけは例外で、それは2つの関数の間の約束を確かめるもの)。
- 種は `tests/support/arbitraries.ts` の `assertProperty`(`FC_SEED`、既定値 20261130)で扱う。新しい種の扱いを作らない。
- 生成器は、閉路、自己ループ、届かない対象、平行な射(同じ始点と終点の射が2本以上)を出す。それぞれが出る割合と、到達できる対の割合を、テストで下限と上限つきで確かめる(出力には何も出さない)。
- `bun run ci` の出力をきれいに保つ(テストの結果以外の行を出さない)。PBT を足しても `bun test` 全体が大きく伸びないこと(新しい性質の合計で目安 5 秒以内)。
- 字下げは2文字の空白、文字列は二重引用符、文末にセミコロン。ファイルは 800 行以内。
- push、PR、マージ、`npm publish` はしない。

## 今の約束(コードを読んで書き出したもの。テストはこれを固定する)

**`findPath(source, target, category): Morphism[]`**
- P1. `source === target` なら `[]`。
- P2. `source` か `target` が `category.objects` にないなら `[]`。
- P3. 辺として使うのは `m.source !== m.target` の射だけ(恒等射に限らず、自己ループはすべて使わない)。`m.source` が対象にない射は使われない。
- P4. 届くなら、辺の数が最短の経路を1本返す(同じ長さの経路のどれかは決めない)。届かなければ `[]`。深さの上限はない。

**`findAllPaths(source, target, category, maxDepth = 10): Morphism[][]`**
- A1. P1、P2、P3 と同じ。
- A2. `source` から `target` への単純な経路(同じ対象を2度通らない。`source` も含む)のうち、長さが `maxDepth` 以下のものをすべて返す。平行な射は別の経路になる。数の上限はない。
- A3. 長さの昇順に並ぶ(同じ長さの中の順は決めない)。
- A4. `maxDepth` が 0 以下なら `[]`。

**`findDomainPath(sourceObj, targetCat, categories, functors, natTransforms): TransformationPath[]`**
- D1. 始まりの圏は、`sourceObj` を対象に持つ最初の圏。なければ `[]`。
- D2. 状態は(圏、対象)。関手 `F` は、`F.sourceCategory` が今の圏で、`F.objectMapping` に今の対象があるとき、(`F.targetCategory`、写した先)へ進む。写した先が `F.targetCategory` の対象にあるかは見ない。
- D3. 幅優先で、状態ごとに最初に(最短で)着いたときだけ扱う。`steps` が1以上で `targetCat` の状態に着いたら、その経路を結果に入れ、その先は探らない。`steps` が 10 以上の状態からは進まない。
- D4. 始まりの圏が `targetCat` のときは、まず `{steps: [], resultObject: sourceObj}` を入れ、始まりの状態からも探る。さらに `components` に `sourceObj` を持つ自然変換 `η` ごとに `{steps: [η], resultObject: sourceObj}` を入れる。自然変換の段はこの場合にしか現れない。
- D5. `steps` の長さの昇順に並ぶ(同じ長さの中の順は決めない)。

**`tracePath(source, target, category, {findAll = false, maxDepth = 10})`**
- T1. `source === target` なら、`m.source === source && m.target === source` の最初の射 `m` があれば `found: true`、`paths: [[m]]`、`shortestPathLength: 1`。なければ `found: true`、`paths: [[]]`、`shortestPathLength: 0`。`source` が圏にあるかは見ない。
- T2. それ以外は `findAll` なら `findAllPaths(..., maxDepth)`、でなければ `findPath` の結果を1本の経路にする。経路がなければ `found: false`、`paths: []` で、`shortestPath` と `shortestPathLength` はない。
- T3. あれば `found: true`、`paths` はそのまま、`shortestPath` は最短の経路の最初のもの、`shortestPathLength` はその長さ。

**`traceDomainPath(sourceObject, targetCategory, categories, functors, naturalTransformations)`**
- R1. `sourceObject` を持つ圏がなければ `found: false`、`paths: []`。
- R2. 始まりの圏が `targetCategory` なら、`paths` は `{steps: [], resultObject: sourceObject, targetCategory}` の1本だけ。
- R3. それ以外は `findDomainPath` の結果を写す。各段は `{type: "functor" | "natural_transformation", id, name}`(`fromObject` と `toObject` は付けない)。結果がなければ `found: false`。

**MCP `catdoc_trace`**: `crossCategory` なら `traceDomainPath(sourceId, targetId, ...)`。でなければ `sourceId` を持つ最初の圏で `tracePath`(`findAll` は既定 false、`maxDepth` は既定)。圏が見つからなければ `Object '<id>' not found in any category` の誤り。

## 気になる点(直さず、報告する)

- K1. `findDomainPath` の説明は「関手と自然変換を通る経路」だが、自然変換の段は始まりの圏が目的の圏のときの1段の経路にしか現れない(D4)。しかも `traceDomainPath` はその場合に先に返す(R2)ので、CLI、MCP、REST からは自然変換の段は出てこない。自然変換は `components` を対象の ID だけで引き、どの圏や関手のものかを見ない。
- K2. `MAX_DEPTH` の説明は「無限ループを防ぐ」だが、`findPath` は使わない(訪問済みの集合で止まるので無限ループはしない)。`findAllPaths` には数の上限がなく、密なグラフでは経路の数が指数的に増える。
- K3. 自己ループはすべて恒等射として扱われる(P3、T1)。`tracePath` の `source === target` では、恒等射でない自己ループでも「恒等射」として返す。
- K4. `tracePath` は、`source === target` のとき、その対象が圏になくても `found: true` を返す(T1)。
- K5. `findDomainPath` は、関手が目的の圏にない対象へ写しても、その対象を結果にする(D2)。
- K6. `findDomainPath` は、到達した対象ごとに最短の経路を1本だけ返し、一度目的の圏に入ってから出て戻る経路は探らない(D3)。
- K7. `DomainPathStep` の `fromObject` と `toObject` は型にあるが、どこでも入れていない。

## Tasks

### Task 1: グラフの生成器と、`findPath`・`findAllPaths` の性質

**Files:** Create: `tests/support/graphArbitraries.ts`、`tests/domain/services/TraversalService.property.test.ts`。

- [ ] **Step 1:** `tests/support/graphArbitraries.ts` に、1つの圏(`Category` の entity。`src/domain/entities` の `createCategory`、`createCategoryObject`、`createMorphism` で作る)を作る生成器を置く。対象は 1〜7 個、射は 0〜16 本、射の ID は重ならない。射の始点と終点は対象から選ぶが、ときどき(1 割ほど)対象にない ID も混ぜる。閉路、自己ループ、届かない対象、平行な射が出るようにする。ID には日本語や `∘`、`→` を含むものも混ぜる(`arbitraries.ts` の `text` などを使ってよい)。始点と終点の対も一緒に出す生成器(対象から選ぶ。ときどき同じ対象、ときどき圏にない ID)を置く。
- [ ] **Step 2:** テストの中にオラクルを書く: (i) 辺の集合(P3)の上の素朴な BFS による最短距離(届かなければ `undefined`)、(ii) 単純な経路の全列挙(長さ `maxDepth` 以下、射の ID の列として)。`TraversalService` は呼ばない。
- [ ] **Step 3:** 生成器の偏りを確かめるテスト: 決まった種で 200 個ほど作り、閉路、自己ループ、届かない対象の対、平行な射が、それぞれ全体の 2 割以上のグラフに現れること、`source !== target` の対のうち届く対の割合が 0.2〜0.8 にあることを assert する。測った割合は報告に書く(出力には出さない)。
- [ ] **Step 4:** `findPath` の性質: 結果が空でなければ、正しい経路(各射が `category.morphisms` にあり、P3 の辺で、隣り合う射の終点と始点が一致し、`source` で始まり `target` で終わる)で、同じ対象を2度通らず、長さはオラクルの最短距離と等しい。結果が空になるのは、P1、P2、またはオラクルで届かないとき、そのときだけ。
- [ ] **Step 5:** `findAllPaths` の性質(`maxDepth` は 0〜8 の任意の値と、既定のままの両方): どの結果も正しい単純な経路で長さは `maxDepth` 以下、重複がない(射の ID の列として)、長さの昇順、ID の列の集合はオラクル(ii)の集合と等しい。届いて最短距離が `maxDepth` 以下なら、最初の結果の長さは `findPath` の長さと等しい。
- [ ] **Step 6:** `bun test tests/domain/services` と `bun run ci` が通り、出力がきれいなことを確かめる。
- [ ] **Step 7:** commit `test: findPath と findAllPaths の性質のテストを足す`。

### Task 2: `findDomainPath` の性質

**Files:** Modify: `tests/support/graphArbitraries.ts`。Create: `tests/domain/services/findDomainPath.property.test.ts`。

- [ ] **Step 1:** 生成器に、複数の圏(2〜4 個、対象は合わせて 12 個まで)、関手(0〜6 個。始まりと終わりの圏は既存の圏から選び、ときどき存在しない圏 ID も。`objectMapping` は始まりの圏の対象の一部を、終わりの圏の対象へ、ときどき存在しない ID へ写す。同じ圏の間の関手、同じ圏への関手、圏の間の閉路も出す)、自然変換(0〜3 個。`components` は任意の対象 ID から射 ID)を足す。始まりの対象(どこかの圏の対象、ときどきどこにもない ID)と目的の圏(既存の圏、ときどき存在しない ID)も一緒に出す。対象の ID は圏をまたいで重ならないようにする(D1 の「最初の圏」の曖昧さを避けるため。重なる場合は別の小さな例で確かめる)。
- [ ] **Step 2:** オラクル: 状態(圏、対象)の上の素朴な BFS で、D2、D3 の規則に従って、目的の圏の各状態への最短の段数を求める(目的の圏の状態は通り抜けない。段数 10 まで)。
- [ ] **Step 3:** 性質: (a) 関手だけの結果はどれも、各段の関手の `sourceCategory` が今の圏で、`objectMapping` で今の対象を写していき、最後の圏が目的の圏、途中の圏は目的の圏でなく、`resultObject` はその写像を順に当てた値。(b) 関手だけの結果の `resultObject` は重ならず、その集合と各段数はオラクルと等しい。(c) 結果は `steps` の長さの昇順。(d) 自然変換の段を含む結果は、D4 の場合の1段のものだけで、その数は `components` に始まりの対象を持つ自然変換の数と等しい。(e) 始まりの圏が目的の圏なら、`{steps: [], resultObject: sourceObj}` がちょうど1つある。始まりの対象がどこにもなければ `[]`。
- [ ] **Step 4:** `bun run ci` が通り、出力がきれいなことを確かめる。
- [ ] **Step 5:** commit `test: findDomainPath の性質のテストを足す`。

### Task 3: 追跡の性質

**Files:** Modify: `tests/support/graphArbitraries.ts`(必要なら)。Create: `tests/application/cli/trace.property.test.ts`。

- [ ] **Step 1:** 任意のプロジェクト(Task 2 の生成器を `CategoryConfig` の形で出すか、`CategoryConfig` を作ってから `new YamlParser().toEntities(config)` で entity にする。CLI と MCP はこの変換を通る)を使う。
- [ ] **Step 2:** `tracePath` の性質(`findAll` の有無、`maxDepth` の有無): T1〜T3 のとおり。経路のどの段も、データにある射で、隣り合う段がつながり、`source` から `target` に至る。`found` は `paths` が空でないことと同じ。`shortestPathLength` はオラクルの最短距離(`findAll` で最短距離が `maxDepth` を超えるときは見つからない)。
- [ ] **Step 3:** `traceDomainPath` の性質: R1〜R3 のとおり。どの段も、データにある関手か自然変換の `id` と `name` で、関手の段は `sourceCategory` が今の圏、`objectMapping` に今の対象があり、`resultObject` は写像を順に当てたオラクルの値と等しく、最後の圏は目的の圏。`found` は `paths` が空でないことと同じ。目的の圏の対象のうち、オラクルで届くものはすべて、いずれかの `resultObject` に現れる。
- [ ] **Step 4:** `bun run ci` が通り、出力がきれいなことを確かめる。
- [ ] **Step 5:** commit `test: 追跡の性質のテストを足す`。

### Task 4: ミューテーション(経路と追跡)

**Files:** Create: `stryker.trace.config.mjs`(controller が下書きを置いている。変更前の点数はそれで測った)。Modify: `package.json`(scripts に `test:mutation:trace`)、`.github/workflows/mutation.yml`(同じ job で続けて走らせる)、テスト(生き残った変異を殺すため)。

- [ ] **Step 1:** `stryker.trace.config.mjs` のテストの一覧に、Task 1〜3 の性質のテストを足す。`bun run test:mutation:trace` を足す。
- [ ] **Step 2:** 測る。点数、Killed、Survived、NoCoverage、Timeout、時間を記録する。
- [ ] **Step 3:** 意味のある生き残りごとに、それを殺す最小の入力と観測できる違いを考え、テストを足す(性質か、例のテスト)。等価な変異は理由を書いて残す。本番のコードは変えない。
- [ ] **Step 4:** 測った点数より少し下に `thresholds.break` を決める。`mutation.yml` で、既存の `bun run test:mutation` のあとに `bun run test:mutation:trace` を走らせる。
- [ ] **Step 5:** commit `test: 経路と追跡のミューテーションテストを足す`。

### Task 5: README の「テストの種類」

**Files:** Modify: `README.md`。

- [ ] **Step 1:** 「テストの種類」の節に、経路と追跡の性質(何をオラクルと比べるか、生成器が出すグラフの特徴と、届く対の割合)と、ミューテーションの2つ目の対象(`bun run test:mutation:trace`、点数、閾値、時間)を書き足す。
- [ ] **Step 2:** `bun run ci` が通ることを確かめる。
- [ ] **Step 3:** commit `docs: 経路と追跡のテストを README に書く`。
