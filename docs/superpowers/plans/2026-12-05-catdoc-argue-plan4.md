# catdoc-argue 計画4(雑音を減らす:要らない前提の絞り込みと経路の要約) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 実際の資料3本の試用で、返したものの6割が「正しいが役に立たない」ものだった。その主な原因である「要らない前提」の定義と、「すべての経路が通る主張」と届かない結論の見せ方を直す。

**Architecture:** 新しい関係「関わる」(支えの矢印をたどって結論に行き着く)を Lean で定義する。要らない前提は、結論に関わる前提だけに絞る。結論に関わらない論じる側の主張は、新しい項目「どこにも使われない主張」として返す。結論ごとの経路の要約(届くか、経路が1本か、届かないときに道をふさいでいる主張)を返す。どれも定義と計算が一致することを証明する。TS 版は表示を変える。

**Tech Stack:** Lean 4 `leanprover/lean4:v4.36.0`(Mathlib なし)、Bun 1.3、TypeScript。

**Spec:** 設計資料 `docs/superpowers/specs/2026-12-05-catdoc-argue-design.md` の目標1。直す理由は、試用の記録 `argue-trials-2026-12-05.md`(作業フォルダの直下)の「役に立たなかったもの」と「次に手を入れるところ」の1と2。

**作業場所:** Lean は `catdoc-argue/`(main、`a3488e4` から)。TS 版は worktree `category-doc-tool-argue/` のブランチ `feature/argument-noise`(main の `ad9d754` から)。worktree にある、計画と関係のない未コミットの7ファイルには触らず、コミットにも入れない。試用の入力は、作業フォルダ直下の `argue-trials/{paper,adr,log}/argument.json`。直す前の出力は、同じ場所の `report-before.json`。

## Global Constraints

- 計画1〜3の Global Constraints はすべてそのまま効く(Lean の版、Mathlib なし、許す公理は `propext`、`Classical.choice`、`Quot.sound`、禁止する構文、呼び出しの約束、キーを辞書順に並べた空白なしの JSON、文言の表と定理の表を README に置く)。
- 判定は catdoc-argue が決める。TS 側は表示の形を変えるだけで、項目を足したり省いたりする判断はしない(経路が1本のときに「すべての経路が通る主張」を1行にまとめるのは、catdoc-argue が返す `singleRoute` を見て行う)。
- 定義を変えた項目(`unnecessaryPremises`)は、古い定義を残さない。まだ外の利用者はいない。
- 試用の入力は個人の議論のログを含むので、リポジトリにも `cases/` にも入れない。`cases/` には、同じ形を自分で書いた見本を置く。
- catdoc-argue の main への push は了解済み。TS 版のブランチの push は、この計画の外(ユーザーに聞く)。

## 定義(全タスク共通)

ここでの見方はすべて「資料に書かれたものだけ」(`View.document`)。

| 名前 | 定義 |
|---|---|
| `Relevant a x c`(関わる) | `Relation.ReflTransGen (Edge a .document) x c`。主張 `x` から、資料の支えの前提 → 結論の矢印をたどって `c` に行き着く(`x = c` も含む) |
| `Unnecessary a c p`(要らない前提、新しい定義) | 今の定義の4つの条件に、`Relevant a p c` を足したもの。結論に関わらない前提は、要らない前提として出さない |
| `Unused a x`(どこにも使われない主張) | `x` は資料の主張で、立場が論じる側、役割が前提か中間。役割が結論のどの主張にも関わらない。資料の反論と応答のどれも、前提、攻める先(`target` の主張)、応答の `aim` の主張として `x` を使っていない |
| `OnRoute a x c` | `Relevant a x c` で、ある開いた仮定の列 `Γ` について `Reach a .document x Γ` |
| `SingleRoute a c`(経路が1本) | `Reached a .document c` で、`OnRoute a x c` を満たす役割が中間の主張 `x` がすべて `Chokepoint a c x` |
| `Blocking a c x`(道をふさいでいる主張) | `¬ Reached a .document c`、`Relevant a x c`、`x` は資料の主張で役割が前提でも仮定でもなく、資料のどの支えの結論でもない |

出力の `document` に足すもの(キーは辞書順):

```json
"routes": [{"blockedBy": [], "conclusion": "c9", "reached": true, "singleRoute": false}],
"unusedClaims": ["c5"]
```

- `routes` は、資料の役割が結論の主張ごとに、入力の順。
- `blockedBy` と `unusedClaims` は入力の順。届く結論の `blockedBy` はいつも `[]`、届かない結論の `singleRoute` はいつも `false`。
- `unnecessaryPremises` と `chokepoints` は、キーも形もこれまでどおり(`unnecessaryPremises` の中身だけが新しい定義で減る)。

## Review Focus

1. **反対する側の主張は、どこにも使われない主張に出ない**:反論の前提だけに使われる主張(立場が反対する側)は `unusedClaims` に出ない。Task 1 のテストで固定する。
2. **応答の前提だけに使われる論じる側の主張**も、使われているものとして扱い、`unusedClaims` に出ない。Task 1 のテストで固定する。
3. **帰謬法の中の中間の主張**(開いた仮定のもとでしか届かない主張)も、経路の上にあるものとして扱う。帰謬法だけでできた論証で `singleRoute` が正しく出る。Task 2 のテストで固定する。
4. **結論が2つある資料**:結論ごとに経路の要約が出て、ある結論にしか関わらない前提は、もう一方の結論の要らない前提には出ない。Task 1 と Task 2 のテストで固定する。
5. **届かない原因が、ふさいでいる主張ではないとき**(仮定を解消し忘れた、循環だけで支えている):`blockedBy` は `[]` で、TS の表示は「道をふさいでいる主張はない。仮定の解消か循環を確かめる」と書く。Task 2 と Task 3 のテストで固定する。

---

## Part A:catdoc-argue

### Task 1: 「関わる」と、要らない前提の絞り込み、どこにも使われない主張

**Files:**
- Modify: `catdoc-argue/CatdocArgue/Spec/Findings.lean`、`catdoc-argue/CatdocArgue/Verify/Findings.lean`、`catdoc-argue/CatdocArgue/Proofs/Findings.lean`
- Test: `catdoc-argue/Test/FindingsTest.lean`

**Interfaces:**
- Consumes: 計画1の `Edge`、`Reached`、`reached_iff`、`Argument.dropClaim`、`Argument.HasRole`、`Unnecessary`、`unnecessaryPremises`。
- Produces:

```lean
def Relevant (a : Argument) (x c : String) : Prop := Relation.ReflTransGen (Edge a .document) x c
def relevant (a : Argument) (x c : String) : Bool
theorem relevant_iff : relevant a x c = true ↔ Relevant a x c
-- Unnecessary を上の表の新しい定義に変える。mem_unnecessaryPremises_iff はそのままの名前で証明し直す
def Unused (a : Argument) (x : String) : Prop
def unusedClaims (a : Argument) : List String
theorem mem_unusedClaims_iff : x ∈ unusedClaims a ↔ Unused a x
theorem unusedClaims_nodup : (unusedClaims a).Nodup
```
  `Relation.ReflTransGen` が `Init` になければ、`Spec/Findings.lean` に定義する(`Circular` の `TransGen` と同じ扱い)。`relevant` は、`circular` と同じく訪れた主張の数を上限にした探索で書く。

- [ ] **Step 1: 失敗するテストを書く**

  - 前提 `p1 p2 q`、結論 `c`、支え `s1 : p1,p2 → c`。`q` はどの支えにも使われない。今の定義では `unnecessaryPremises = [("c","q")]`、新しい定義では `[]`、`unusedClaims = ["q"]`。
  - 同じ論証に支え `s2 : p1 → c` を足す → `unnecessaryPremises = [("c","p2")]`(`p2` は関わり、除いても届く)。
  - 結論が2つ(`c` と `d`)、`s1 : p1 → c`、`s2 : p2 → d` → `unnecessaryPremises = []`(Review Focus 4)。
  - 反論 `o1` の前提だけに使われる主張 `x`(立場は反対する側)→ `unusedClaims` に出ない(Review Focus 1)。
  - 応答 `r1` の前提だけに使われる論じる側の主張 `y` → `unusedClaims` に出ない(Review Focus 2)。

- [ ] **Step 2: 失敗を確かめる**

  Run: `cd catdoc-argue && lake test`
  Expected: 新しいテストが FAIL するか、未定義でビルドが落ちる。

- [ ] **Step 3: 定義、計算、証明を書く**

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。ただし `cases/` の組のうち、`unnecessaryPremises` が変わるものは落ちる。それは Task 2 で直すので、ここでは落ちた組の名前を控える。

- [ ] **Step 5: Commit**

  `feat!: 要らない前提を結論に関わる前提に絞り、どこにも使われない主張を返す`

### Task 2: 結論ごとの経路の要約と、報告への組み込み

**Files:**
- Modify: `catdoc-argue/CatdocArgue/Spec/Findings.lean`、`Verify/Findings.lean`、`Proofs/Findings.lean`、`catdoc-argue/CatdocArgue/Report.lean`、`catdoc-argue/CatdocArgue/Encode.lean`、`catdoc-argue/README.md`(出力の形、定理の表)、`catdoc-argue/scripts/Axioms.lean`
- Modify: `catdoc-argue/cases/*/expected.json`(新しい欄が増える組すべて)
- Create: `catdoc-argue/cases/route-single/`、`catdoc-argue/cases/route-blocked/`、`catdoc-argue/cases/unused-claims/`
- Test: `catdoc-argue/Test/FindingsTest.lean`、`catdoc-argue/Test/ReportTest.lean`

**Interfaces:**
- Consumes: Task 1 の `Relevant`、`relevant`、`unusedClaims`。計画1の `Chokepoint`、`chokepoints`、`Reach`、`reachSet`。
- Produces:

```lean
def OnRoute (a : Argument) (x c : String) : Prop
def SingleRoute (a : Argument) (c : String) : Prop
def Blocking (a : Argument) (c x : String) : Prop
structure Route where conclusion : String; reached : Bool; singleRoute : Bool; blockedBy : List String
def routes (a : Argument) : List Route
theorem route_reached_iff : r ∈ routes a → (r.reached = true ↔ Reached a .document r.conclusion)
theorem route_singleRoute_iff : r ∈ routes a → (r.singleRoute = true ↔ SingleRoute a r.conclusion)
theorem route_mem_blockedBy_iff : r ∈ routes a → (x ∈ r.blockedBy ↔ Blocking a r.conclusion x)
theorem routes_conclusions : (routes a).map (·.conclusion) = a.idsWithRole .document .conclusion
-- Report の document の組に routes と unusedClaims を足す
```

- [ ] **Step 1: 失敗するテストを書く**

  - 1本道:前提 `p`、中間 `m1 m2`、結論 `c`、`s1 : p → m1`、`s2 : m1 → m2`、`s3 : m2 → c` → `routes = [{conclusion := "c", reached := true, singleRoute := true, blockedBy := []}]`。
  - 2本道:上に `s4 : p → m2` を足す → `singleRoute = false`。
  - 帰謬法だけの論証(計画1の `reductio` の見本)→ `singleRoute = true`。`bot` は開いた仮定のもとでしか届かないが、経路の上にあるものとして扱う(Review Focus 3)。
  - ふさがれている:中間 `m1` に支えがなく、`s3 : m1 → c` → `reached = false`、`blockedBy = ["m1"]`。
  - 仮定の解消し忘れだけで届かない論証 → `reached = false`、`blockedBy = []`(Review Focus 5)。
  - `ReportTest` の期待の文字列を、`routes` と `unusedClaims` を足した形に直す。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: 経路の要約、報告、書き出しを書き、定理を証明する**

  `scripts/Axioms.lean` に `relevant_iff`、`mem_unusedClaims_iff`、`unusedClaims_nodup`、`route_reached_iff`、`route_singleRoute_iff`、`route_mem_blockedBy_iff`、`routes_conclusions` を足し、`check-axioms.sh` の `min` を合わせる。README の定理の表と出力の形を直す。

- [ ] **Step 4: `cases/` の期待を直し、差分を確かめる**

  新しい3つの組(`route-single`、`route-blocked`、`unused-claims`)は、Step 1 のテストと同じ内容を JSON で書く。既存の組は、実行ファイルの出力で `expected.json` を書き直す。そのあと `git diff cases/` を読み、変わったのが次の2つだけであることを確かめる。

  - `routes` と `unusedClaims` が増えたこと
  - `unnecessaryPremises` から、結論に関わらない前提が消えたこと

  ほかの変化があれば、書き直さずに原因を調べる。

- [ ] **Step 5: 全部の検査と、試用の入力を流す**

  Run: `lake build && lake test && scripts/check-axioms.sh && scripts/check-forbidden.sh && scripts/build-exe.sh && bun clients/bun/run-cases.ts build/bin/catdoc-argue cases`
  Expected: `0 failed`、公理と禁止する構文の検査が OK、`bun: N/N passed`。

  続けて、`argue-trials/{paper,adr,log}/argument.json` と `argue-trials/log/argument-literal.json` を `build/bin/catdoc-argue` に通し、出力を同じ場所の `report-after.json` に保存する。`report-before.json` と比べて、次を `argue-trials/RESULTS-plan4.md` に書く。

  - 資料ごとの `unnecessaryPremises` の件数の前と後。直す前は paper が 46、adr が 46、log が 7。
  - `unusedClaims` に出た主張と、その本文。
  - 結論ごとの `routes`。
  - log の字面どおりの版(`argument-literal.json`)の `blockedBy`。字面どおりの版で結論に届かなくなった原因の主張(前提でなく中間の主張として書いたもの)が、ここに出ることを確かめる。

  件数が減らない、または減りすぎて本当の要らない前提まで消えている、と読める資料があれば、その理由も書く。

- [ ] **Step 6: Commit と push**

  `feat: 結論ごとの経路の要約を返し、経路が1本のときと届かないときを分かるようにする` でコミットし、`git push origin main`。GitHub の CI の3つの job が通ることを `gh run watch` で確かめる。

---

## Part B:TS 版

### Task 3: 経路の要約とどこにも使われない主張の表示

**Files:**
- Modify: `vendor/catdoc-argue`(submodule を Task 2 の commit に上げる)
- Modify: `src/infrastructure/argue/types.ts`、`src/application/cli/argue.ts`、`src/presentation/mcp/tools/argue.ts`、`README.md`
- Test: `tests/infrastructure/argue/runArgue.test.ts`、`tests/application/cli/argue.test.ts`

**Interfaces:**
- Produces:

```ts
export type ArgueRoute = { conclusion: string; reached: boolean; singleRoute: boolean; blockedBy: string[] };
// ArgueReport の document に `routes: ArgueRoute[]` と `unusedClaims: string[]` を足す
```
  CLI の `formatArgueReport`:
  - 見出し `経路` の節を、`根拠のない主張` の前に足す。結論ごとに1行で書く。届くなら `{c}: 届く`、届かないなら `{c}: 届かない`。届かないとき、`blockedBy` が空でなければ `(道をふさいでいる主張: m1, m2)`、空なら `(道をふさいでいる主張はない。仮定の解消か循環を確かめる)` を続ける。
  - `すべての経路が通る主張` の節では、`singleRoute` が `true` の結論について、主張を並べずに `{c}: 経路は1本(中間の主張 {n} 個をすべて通る)` と書く。`n` はその結論の `chokepoints` の数。
  - 見出し `どこにも使われない主張` の節を、`要らない前提` の後ろに足す。
  MCP:`catdoc_argue_check` の説明文に、`routes` と `unusedClaims` の意味と、`unnecessaryPremises` が結論に関わる前提だけになったことを書く。

- [ ] **Step 1: submodule を上げてビルドする**

  Run: `git -C vendor/catdoc-argue fetch && git -C vendor/catdoc-argue checkout <Task 2 の commit> && bun run build:argue`
  Expected: `tests/infrastructure/argue/version.test.ts` が通る。

- [ ] **Step 2: 失敗するテストを書く**

  - `runArgue.test.ts`:`vendor/catdoc-argue/cases/route-blocked/input.json` の結果が、その `expected.json` と `toEqual`。
  - `argue.test.ts`:`route-single` の報告から、`経路は1本(中間の主張 2 個をすべて通る)` を含む行が出て、`m1` と `m2` を並べた行は出ない。`route-blocked` の報告から `道をふさいでいる主張: m1` が出る。仮定の解消し忘れの報告(Task 2 の5つ目のテストと同じ入力を、テストの中で `runArgue` に渡したもの)から `道をふさいでいる主張はない` が出る(Review Focus 5)。`unused-claims` の報告から、`どこにも使われない主張` の節にその主張が出る。

- [ ] **Step 3: 失敗を確かめる**

  Run: `bun test tests/infrastructure/argue tests/application/cli/argue.test.ts`
  Expected: 新しい表示がなくて落ちる。

- [ ] **Step 4: 型、表示、MCP の説明文、README を書く**

- [ ] **Step 5: 全体を確かめる**

  Run: `bun run ci`
  Expected: pass。

- [ ] **Step 6: Commit**

  `feat: 経路の要約とどこにも使われない主張を表示する`(未コミットの7ファイルは入れない)

  このブランチの push は、ユーザーに聞いてから行う。
