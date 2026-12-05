# catdoc-argue 計画2(論証の型との照らし合わせ) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AI が「資料のこの部分は帰謬法(や比較による選択など)の形をしている」と対応を書くと、`catdoc-argue` がその対応を検査し、型のうち資料に無い役割と射を返すようにする。

**Architecture:** 論証の型は小さな多圏で、Lean の値として `catdoc-argue` に組み込む。入力の `schemeMatches` は、型の役割を資料の主張に、型の射を資料の支えの木に対応させる。検査器は、対応させた部分が生成元の上で関手の条件を満たすかを確かめ、対応のない役割と射を「欠けている部分」として返す。像を接ぎ合わせても正しい像になること(合成の保存)を証明する。TS 版は、型の一覧と照らし合わせの結果を CLI と MCP から返す。

**Tech Stack:** Lean 4 `leanprover/lean4:v4.36.0`(Mathlib なし)、Bun 1.3、TypeScript、`@modelcontextprotocol/sdk`。

**Spec:** `docs/superpowers/specs/2026-12-05-catdoc-argue-design.md` の「目標2:論証の型との照らし合わせ」。計画1(`docs/superpowers/plans/2026-12-05-catdoc-argue-plan1.md`)の上に作る。

**作業場所:** Lean は `catdoc-argue/`(main、`52d0bf7` から)。TS 版は worktree `category-doc-tool-argue/` のブランチ `feature/argument-schemes`(main の `79e13ea` から)。

## Global Constraints

- 計画1の Global Constraints はすべてそのまま効く(Lean の版、Mathlib なし、読み込むモジュール、許す公理、禁止する構文、呼び出しの約束、キーを辞書順に並べた空白なしの JSON、文言の表を README に置いて `lake test` で突き合わせる、配る実行ファイルの2つの環境)。
- 型はデータとして持つ。型を足しても、証明は書き換えずに通ること(型ごとの定理を作らない。組み込みの型の整い方は `decide` で確かめる)。
- 実行ファイルは標準入力しか読まない。型の一覧をファイルから読み込む作りにはしない。
- 照らし合わせの結果は、資料の主張の正しさや推論の妥当性を言わない。言うのは「型のどこに対応があり、どこが欠けているか」と「対応が型の条件を満たすか」だけ。
- 入力が整っていない(`errors` が空でない)ときは、`schemeMatches` も `null`。
- catdoc-argue の main への push は了解済み(公開リポジトリ)。TS 版のブランチの push は、この計画の外(ユーザーに聞く)。

## 入力と出力の形(全タスク共通)

入力に足すもの(どちらも省略できる):

```json
{
  "schemeMatches": [
    {"id": "m1", "scheme": "reductio",
     "roles":  {"assumption": "c3", "contradiction": "c7", "negation": "c8"},
     "arrows": {"derive": {"from": [{"claim": "c3"}, {"claim": "p2"}], "support": "s4"},
                "conclude": {"from": [{"claim": "c7"}], "support": "s5"}}}
  ]
}
```

- `roles` は型の役割の ID → 主張の ID、`arrows` は型の射の ID → 支えの木。木の形は計画1の出力の木と同じ(葉 `{"claim":…}`、節 `{"from":[…],"support":…}`)。どちらも一部だけでよい。
- 型の一覧だけがほしいときは、入力を `{"request":"schemes"}` にする。このとき、ほかのキーは読まない。`request` がこれ以外の値なら、読めない入力とする。

出力に足すもの:

```json
"schemeMatches": [
  {"errors": [], "id": "m1", "missingArrows": [], "missingRoles": ["assumption"],
   "proposedArrows": [], "scheme": "reductio", "valid": true}
]
```

- `valid` は `errors` が空のとき `true`。欠けている役割や射があっても `valid` は変わらない(欠けているのは誤りではなく、検査の結果である)。
- `proposedArrows`:像の木に AI の提案の支えを使う射。
- 並びは入力の順。`missingRoles` と `missingArrows` は型の定義の順。

`{"request":"schemes"}` の出力:

```json
{"schemes":[{"arrows":[{"conclusion":"contradiction","discharges":[],"id":"derive","label":"仮定から矛盾を導く","premises":["assumption"]}],
             "description":"…","id":"reductio","name":"帰謬法",
             "roles":[{"id":"assumption","label":"否定したい主張を仮定する","role":"supposition"}]}]}
```

役割の `role` は、主張の役割の制約(`"supposition"` など)か `null`。

## 組み込みの型(7つ)

役割の後ろの `[supposition]` は、対応させる主張の役割が仮定でなければならないことを表す。射は「入力の役割 → 出力の役割」、`/ x` は射が役割 `x` を解消すること。

| ID | 名前 | 役割 | 射 |
|---|---|---|---|
| `reductio` | 帰謬法 | `assumption`[supposition]、`contradiction`、`negation` | `derive: assumption → contradiction`、`conclude: contradiction → negation / assumption` |
| `cases` | 場合分け | `disjunction`、`caseA`[supposition]、`caseB`[supposition]、`underA`、`underB`、`conclusion` | `fromA: caseA → underA`、`fromB: caseB → underB`、`join: disjunction, underA, underB → conclusion / caseA, caseB` |
| `counterexample` | 反例による反駁 | `general`、`instance`、`rejection` | `refute: instance → rejection` |
| `causal` | 因果の主張 | `correlation`、`mechanism`、`alternativesExcluded`、`causalClaim` | `infer: correlation, mechanism, alternativesExcluded → causalClaim` |
| `abduction` | 最善の説明への推論 | `observation`、`hypothesis`、`rivals`、`comparison`、`acceptance` | `compare: hypothesis, rivals → comparison`、`accept: observation, comparison → acceptance` |
| `analogy` | 類推 | `source`、`similarity`、`sourceProperty`、`conclusion` | `transfer: similarity, sourceProperty → conclusion` |
| `comparison` | 比較による選択 | `options`、`criteria`、`evaluation`、`decision` | `evaluate: options, criteria → evaluation`、`decide: evaluation → decision` |

各役割と射の `label`(日本語の短い説明)と各型の `description` は、作る側が書く。`description` には、その型が資料のどんな書き方に当たるかを1文で書く(例:`comparison` は「選択肢を基準で比べて1つに決める。設計資料の ADR がこの形」)。

## 像の木の条件(Task 2 で定義する)

型の射 `f : r1, …, rn → r`(解消 `d1, …`)と、役割の対応 `F` について、木 `t` が `f` の正しい像であるとは:

1. 木の根が `F(r)`。
2. 節はすべて、提案も含めた見方(`withProposals`)の支えで、子の根が支えの前提に順に一致する。
3. 葉 `x` は、射の入力 `F(r1), …, F(rn)` のどれかか、役割が前提か仮定の主張。射の入力でない仮定の葉は、開いた仮定になる。
4. 開いた仮定(子の開いた仮定を連結し、節の支えが解消するものを除いたもの)が、根で空。
5. 射の入力 `F(ri)` は、すべて葉に現れる(少なくとも含む。資料の前提を余分に葉にしてもよい)。
6. 射が解消する `F(dj)` は、どれかの節の支えの `discharges` にある。

## Review Focus

1. **型にない役割や射の ID**:`roles` や `arrows` に型にない ID があれば、黙って捨てずに誤りにする。Task 3 のテストで固定する。
2. **知らない型の ID**:その対応だけが誤りになり、同じ入力のほかの対応は検査される。Task 3 のテストと `cases/scheme-unknown` で固定する。
3. **入力が整っていない論証**:`schemeMatches` は `null` になり、照らし合わせの誤りは出ない。Task 3 のテストで固定する。
4. **葉だけの木(恒等射)**:入力と出力の役割を同じ主張に対応させ、木を `{"claim":"c"}` にした射は正しい像として通る。Task 2 のテストで固定する。
5. **同じ型の対応が2つある資料**:帰謬法を2回使う資料で、2つの対応がそれぞれ別に検査される。対応の ID が重複していれば、入力の整い方の誤り(`Match 'm1' is defined more than once`)になる。Task 3 のテストで固定する。

---

## Part A:catdoc-argue

### Task 1: 型のデータ、組み込みの7つ、型の一覧の出力

**Files:**
- Create: `catdoc-argue/CatdocArgue/Scheme.lean`(型のデータと整い方)、`catdoc-argue/CatdocArgue/Schemes/Builtin.lean`(7つの型)
- Modify: `catdoc-argue/CatdocArgue/Decode.lean`(`{"request":"schemes"}`)、`catdoc-argue/CatdocArgue/Encode.lean`(型の一覧)、`catdoc-argue/CatdocArgue/Export.lean`(`argueJson` の分岐)、`catdoc-argue/scripts/Axioms.lean`
- Test: `catdoc-argue/Test/SchemeTest.lean`、`catdoc-argue/cases/schemes-catalog/`

**Interfaces:**
- Produces:

```lean
structure SRole where id : String; label : String; role : Option Role
structure SArrow where id : String; label : String; premises : List String; conclusion : String; discharges : List String
structure Scheme where id : String; name : String; description : String; roles : List SRole; arrows : List SArrow
def Scheme.WellFormed (s : Scheme) : Prop
  -- 役割と射の ID がそれぞれ重複しない。射の入力、出力、解消は役割の ID。解消する役割は制約が supposition。
def Scheme.wellFormed (s : Scheme) : Bool
theorem Scheme.wellFormed_iff (s : Scheme) : s.wellFormed = true ↔ s.WellFormed
def builtinSchemes : List Scheme
theorem builtinSchemes_wellFormed : ∀ s ∈ builtinSchemes, s.WellFormed
theorem builtinSchemes_ids_nodup : (builtinSchemes.map (·.id)).Nodup
def findScheme (id : String) : Option Scheme
inductive Request | check (a : Argument) | schemes
def decodeRequest (s : String) : Except String Request   -- decodeArgument を置き換える
def encodeSchemes (ss : List Scheme) : String
```
  `argueJson` は `decodeRequest` の結果で分け、`.schemes` なら `encodeSchemes builtinSchemes`。`argueJson_eq` と `scripts/Axioms.lean` の `example` を、この形に書き直す。

- [ ] **Step 1: 失敗するテストを書く**

  `Test/SchemeTest.lean`:`builtinSchemes.map (·.id) = ["reductio","cases","counterexample","causal","abduction","analogy","comparison"]`。`(findScheme "comparison").map (·.arrows.map (·.id)) = some ["evaluate","decide"]`。役割の ID が重複した型、射の入力が役割にない型、解消する役割の制約が supposition でない型で、`wellFormed = false`。`decodeRequest "{\"request\":\"schemes\"}" = .ok .schemes`。`decodeRequest "{\"request\":\"x\"}"` が `.error`。
  `cases/schemes-catalog/input.json` は `{"request":"schemes"}`。`expected.json` は、上の「組み込みの型」の表と一致する一覧(label と description は Step 3 で書いた文言)。

- [ ] **Step 2: 失敗を確かめる**

  Run: `cd catdoc-argue && lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: 型のデータ、7つの型、読み書きを書き、定理を証明する**

  `builtinSchemes_wellFormed` と `builtinSchemes_ids_nodup` は `decide` で証明する(`native_decide` は禁止)。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test && scripts/check-axioms.sh`
  Expected: `0 failed`、公理の検査が OK。

- [ ] **Step 5: Commit**

  `feat: 論証の型を7つ組み込み、型の一覧を返せるようにする`

### Task 2: 型の射の像になる木と、像の接ぎ合わせ

**Files:**
- Create: `catdoc-argue/CatdocArgue/Spec/Image.lean`、`catdoc-argue/CatdocArgue/Verify/Image.lean`、`catdoc-argue/CatdocArgue/Proofs/Image.lean`
- Test: `catdoc-argue/Test/ImageTest.lean`

**Interfaces:**
- Consumes: 計画1の `Tree`、`Argument.supportsIn`、`Argument.claimsIn`、`View.withProposals`。
- Produces:

```lean
def Tree.leaves : Tree → List String
def Tree.discharged (a : Argument) : Tree → List String     -- 節の支えの discharges を集めたもの
def ImageOK (a : Argument) (ins : List String) (c : String) (t : Tree) : Prop
  -- 上の「像の木の条件」の 1〜5(ins が射の入力の像、c が出力の像)
inductive ImageError
  | undefinedSupport (s : String) | wrongChildren (s : String) | wrongRoot (got expected : String)
  | badLeaf (c : String) | openSupposition (c : String) | missingInput (c : String)
def imageErrors (a : Argument) (ins : List String) (c : String) (t : Tree) : List ImageError
theorem imageErrors_eq_nil_iff : imageErrors a ins c t = [] ↔ ImageOK a ins c t
def Tree.graft (t : Tree) (x : String) (u : Tree) : Tree   -- 葉 x をすべて u に置き換える
theorem image_graft (h₁ : ImageOK a ins₁ x t₁) (h₂ : ImageOK a ins₂ c t₂) (hx : x ∈ ins₂) :
  ImageOK a (ins₂.erase x ++ ins₁) c (t₂.graft x t₁)
```
  `image_graft` が、型の射を合成したもの(`f` の出力を `g` の入力 `x` につなぐ)の像は、それぞれの像を接ぎ合わせた木で与えられる、つまり対応が合成を保つことを言う。証明の中で前提が足りなければ、主張を弱めずに仮定を足してよい(足した仮定は README の定理の表に書く)。

- [ ] **Step 1: 失敗するテストを書く**

  計画1の `reductio` の見本の論証を使う(前提 `p`、仮定 `a`、`s1 : a,p → bot`、`s2 : bot → notA` が `a` を解消)。
  - `imageErrors a ["a"] "bot" (node "s1" [leaf "a", leaf "p"]) = []`(`p` は余分な前提の葉で、許される)。
  - `imageErrors a ["bot"] "notA" (node "s2" [leaf "bot"]) = []`。
  - `imageErrors a ["p"] "bot" (node "s1" [leaf "a", leaf "p"]) = [openSupposition "a"]`。
  - `imageErrors a ["a"] "notA" (node "s1" [leaf "a", leaf "p"]) = [wrongRoot "bot" "notA"]`。
  - `imageErrors a ["a", "q"] "bot" (node "s1" [leaf "a", leaf "p"]) = [missingInput "q"]`。
  - `imageErrors a ["bot"] "bot" (leaf "bot") = []`(葉だけの木。Review Focus 4)。
  - `imageErrors a ["a"] "bot" (node "s9" [])` が `[undefinedSupport "s9"]`。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: `ImageOK`、`imageErrors`、`Tree.graft` を書き、2つの定理を証明する**

  誤りの並びは、木を左から深さ優先でたどった順。そのあとに `missingInput` を入力の順に並べる。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 型の射の像になる木を定義し、像の接ぎ合わせが像になることを証明する`

### Task 3: 照らし合わせの検査と報告

**Files:**
- Create: `catdoc-argue/CatdocArgue/Spec/Match.lean`、`catdoc-argue/CatdocArgue/Verify/Match.lean`、`catdoc-argue/CatdocArgue/Proofs/Match.lean`
- Modify: `catdoc-argue/CatdocArgue/Data.lean`(`SchemeMatch` と `Argument.matches`)、`Decode.lean`、`Spec/WellFormed.lean` と `Verify/WellFormed.lean` と `Proofs/WellFormed.lean`(対応の ID の重複)、`Error.lean`(文言)、`Report.lean`、`Encode.lean`、`README.md`(文言の表、定理の表、入力と出力の形)、`scripts/Axioms.lean`
- Test: `catdoc-argue/Test/MatchTest.lean`、`catdoc-argue/cases/reductio-implicit-assumption/`、`catdoc-argue/cases/adr-comparison/`、`catdoc-argue/cases/causal-missing-alternatives/`、`catdoc-argue/cases/scheme-unknown/`、`catdoc-argue/cases/scheme-wrong-root/`

**Interfaces:**
- Consumes: Task 1 の `Scheme`、`findScheme`。Task 2 の `ImageOK`、`imageErrors`、`Tree.leaves`、`Tree.discharged`。
- Produces:

```lean
structure SchemeMatch where id : String; scheme : String; roles : List (String × String); arrows : List (String × Tree)
-- Argument に `matches : List SchemeMatch := []` を足す(既定値で、計画1のテストの書き換えを減らす)
inductive MError
  | unknownScheme (m s : String)
  | unknownRole (m s r : String)
  | unknownArrow (m s f : String)
  | roleUndefinedClaim (m r c : String)
  | roleWrongKind (m r c : String) (expected : Role)
  | arrowRoleUnmapped (m f r : String)
  | arrowImage (m f : String) (e : ImageError)
  | arrowMissingDischarge (m f c : String)
def MError.message : MError → String
def MatchLaws (a : Argument) (m : SchemeMatch) : Prop
  -- 型がある。対応させた役割と射は型にある。役割の像の主張があり、役割の制約を満たす。
  -- 対応させた射の入力、出力、解消の役割はすべて対応させてある。
  -- 射の像の木は ImageOK で、射が解消する役割の像は Tree.discharged にある。
def MatchViolates (a : Argument) (m : SchemeMatch) : MError → Prop
def matchErrors (a : Argument) (m : SchemeMatch) : List MError
theorem matchErrors_eq_nil_iff : matchErrors a m = [] ↔ MatchLaws a m
theorem matchErrors_sound : e ∈ matchErrors a m → MatchViolates a m e
def missingRoles (s : Scheme) (m : SchemeMatch) : List String
def missingArrows (s : Scheme) (m : SchemeMatch) : List String
theorem mem_missingRoles_iff : r ∈ missingRoles s m ↔ r ∈ s.roles.map (·.id) ∧ r ∉ m.roles.map (·.1)
theorem mem_missingArrows_iff : f ∈ missingArrows s m ↔ f ∈ s.arrows.map (·.id) ∧ f ∉ m.arrows.map (·.1)
def proposedArrows (a : Argument) (m : SchemeMatch) : List String   -- 像の木が Tree.usesProposal である射
structure MatchResult where id : String; scheme : String; errors : List MError; missingRoles missingArrows proposedArrows : List String
-- Report に `schemeMatches : Option (List MatchResult)` を足す。errors ≠ [] なら none。
```
  知らない型のときは、`missingRoles` と `missingArrows` は空、誤りは `unknownScheme` だけ。
  入力の整い方に `duplicateId "Match" m` を足す(`AError` の構成子は増やさず、`kind` に `"Match"` を足す)。

  文言(README の表に足す):

| 構成子 | 文言 |
|---|---|
| `unknownScheme m s` | `Match '{m}' refers to unknown scheme '{s}'` |
| `unknownRole m s r` | `Match '{m}' maps role '{r}', which scheme '{s}' does not have` |
| `unknownArrow m s f` | `Match '{m}' maps arrow '{f}', which scheme '{s}' does not have` |
| `roleUndefinedClaim m r c` | `Match '{m}' maps role '{r}' to undefined claim '{c}'` |
| `roleWrongKind m r c k` | `Match '{m}' maps role '{r}' to '{c}', which is not a {k}` |
| `arrowRoleUnmapped m f r` | `Match '{m}' maps arrow '{f}' but not its role '{r}'` |
| `arrowImage m f (undefinedSupport s)` | `Arrow '{f}' of match '{m}' uses undefined support '{s}'` |
| `arrowImage m f (wrongChildren s)` | `Arrow '{f}' of match '{m}': the children of support '{s}' do not match its premises` |
| `arrowImage m f (wrongRoot g e)` | `Arrow '{f}' of match '{m}' ends at '{g}', expected '{e}'` |
| `arrowImage m f (badLeaf c)` | `Arrow '{f}' of match '{m}' has leaf '{c}', which is neither an input of the arrow, a premise, nor a supposition` |
| `arrowImage m f (openSupposition c)` | `Arrow '{f}' of match '{m}' leaves supposition '{c}' open` |
| `arrowImage m f (missingInput c)` | `Arrow '{f}' of match '{m}' does not use its input '{c}'` |
| `arrowMissingDischarge m f c` | `Arrow '{f}' of match '{m}' does not discharge '{c}'` |

  `{k}` は役割の名前(`supposition` など、入力の JSON の値と同じ綴り)。

- [ ] **Step 1: 失敗するテストを書く**

  `Test/MatchTest.lean`:
  - 帰謬法の見本で、役割と2つの射を正しく対応させた対応 → `matchErrors = []`、`missingRoles = []`、`missingArrows = []`。
  - 同じ論証で、仮定を明示していない帰謬法(`assumption` を対応させず、`derive` も対応させない)→ `missingRoles = ["assumption"]`、`missingArrows = ["derive"]`、`matchErrors = []`(設計資料の「できたことの確かめ方」の目標2)。
  - `roles` に `"premise9"`(型にない)→ `[unknownRole "m1" "reductio" "premise9"]`(Review Focus 1)。
  - `scheme = "syllogism"` の対応と正しい帰謬法の対応を並べる → 前者は `[unknownScheme …]`、後者は誤りなし(Review Focus 2)。
  - 入力が整っていない論証では `(argue a).schemeMatches = none`(Review Focus 3)。
  - 帰謬法の対応を2つ(`m1`、`m2`)並べた資料で、それぞれ別に結果が出る。`m1` を2回書くと `wellFormedErrors` に `Match 'm1' is defined more than once`(Review Focus 5)。
  - `assumption` を役割が中間の主張に対応させる → `[roleWrongKind "m1" "assumption" "x" .supposition]`。
  - `conclude` の像が `a` を解消しない支えの木 → `arrowMissingDischarge`。
  - 提案の支えを使う像 → `proposedArrows = ["conclude"]`。

  `cases/` に5つの組を足す:
  - `reductio-implicit-assumption`:上の2つ目と同じ内容を JSON で。
  - `adr-comparison`:評価の基準を書いていない ADR。`comparison` の `options`、`evaluation`、`decision` と射 `decide` だけを対応させる → `missingRoles = ["criteria"]`、`missingArrows = ["evaluate"]`、誤りなし。
  - `causal-missing-alternatives`:相関と仕組みだけで因果を言う資料 → `missingRoles = ["alternativesExcluded"]`。
  - `scheme-unknown`、`scheme-wrong-root`:誤りの出力。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: データ、読み込み、検査、報告、書き出しを書き、定理を証明する**

  `scripts/Axioms.lean` に、Task 1〜3 の定理(`Scheme.wellFormed_iff`、`builtinSchemes_wellFormed`、`builtinSchemes_ids_nodup`、`imageErrors_eq_nil_iff`、`image_graft`、`matchErrors_eq_nil_iff`、`matchErrors_sound`、`mem_missingRoles_iff`、`mem_missingArrows_iff`)を足し、`check-axioms.sh` の `min` を合わせる。README の定理の表、入力と出力の形、文言の表を更新する。

- [ ] **Step 4: 全部の検査を流す**

  Run: `lake build && lake test && scripts/check-axioms.sh && scripts/check-forbidden.sh && scripts/build-exe.sh && bun clients/bun/run-cases.ts build/bin/catdoc-argue cases`
  Expected: `0 failed`、公理と禁止する構文の検査が OK、`bun: N/N passed`。

- [ ] **Step 5: Commit と push**

  `feat: 論証の型との照らし合わせを検査し、欠けている役割と射を返す` でコミットし、`git push origin main`。GitHub の CI の3つの job が通ることを `gh run watch` で確かめる。

---

## Part B:TS 版

### Task 4: 型の一覧と照らし合わせの結果を、CLI と MCP から返す

**Files:**
- Modify: `vendor/catdoc-argue`(submodule を Task 3 の commit に上げる)
- Modify: `src/infrastructure/argue/types.ts`、`src/infrastructure/argue/runArgue.ts`、`src/application/cli/argue.ts`、`src/index.ts`、`src/presentation/mcp/tools/argue.ts`、`README.md`
- Test: `tests/infrastructure/argue/runArgue.test.ts`、`tests/application/cli/argue.test.ts`、`tests/presentation/mcp/tools/argue.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts に足す
export type SchemeRole = { id: string; label: string; role: "premise" | "conclusion" | "intermediate" | "supposition" | null };
export type SchemeArrow = { id: string; label: string; premises: string[]; conclusion: string; discharges: string[] };
export type Scheme = { id: string; name: string; description: string; roles: SchemeRole[]; arrows: SchemeArrow[] };
export type SchemeMatchResult = { id: string; scheme: string; valid: boolean; errors: string[];
  missingRoles: string[]; missingArrows: string[]; proposedArrows: string[] };
// ArgueReport に `schemeMatches: SchemeMatchResult[] | null` を足す

// runArgue.ts に足す
export async function listSchemes(options?: RunArgueOptions): Promise<Scheme[]>;   // {"request":"schemes"} を送る

// cli/argue.ts に足す
export function formatSchemes(schemes: Scheme[]): string;
```
  CLI:`catdoc argue --schemes` で型の一覧を書く(`--json` なら `catdoc-argue` の出力そのまま)。`formatArgueReport` は、`schemeMatches` が空でなければ、最後に見出し `論証の型との照らし合わせ` の節を足し、対応ごとに、型の名前、欠けている役割、欠けている射、提案を使う射、誤りを書く。
  MCP:ツール `catdoc_argue_schemes`(引数なし、型の一覧を返す)を足す。`catdoc_argue_check` の説明文に、`schemeMatches` の書き方(役割 → 主張、射 → 支えの木、一部だけでよいこと、先に `catdoc_argue_schemes` で型を見ること)を足す。

- [ ] **Step 1: submodule を上げてビルドする**

  Run: `git -C vendor/catdoc-argue fetch && git -C vendor/catdoc-argue checkout <Task 3 の commit> && bun run build:argue`
  Expected: `vendor/catdoc-argue/build/bin/catdoc-argue` が新しくなり、`tests/infrastructure/argue/version.test.ts` が通る。

- [ ] **Step 2: 失敗するテストを書く**

  - `runArgue.test.ts`:`listSchemes()` の結果の `id` の列が `["reductio","cases","counterexample","causal","abduction","analogy","comparison"]`。`vendor/catdoc-argue/cases/reductio-implicit-assumption/input.json` を `runArgue` に渡した結果が、その `expected.json` を `JSON.parse` したものと `toEqual`。
  - `argue.test.ts`:`formatSchemes` が7つの型の名前を書く。`formatArgueReport` に `reductio-implicit-assumption` の報告を渡すと、`論証の型との照らし合わせ` の節に `assumption` と `derive` が出る。
  - MCP のテスト:`catdoc_argue_schemes` が7つの型を返す。

- [ ] **Step 3: 失敗を確かめる**

  Run: `bun test tests/infrastructure/argue tests/application/cli/argue.test.ts tests/presentation/mcp/tools/argue.test.ts`
  Expected: `listSchemes` などが無くて落ちる。

- [ ] **Step 4: 型、関数、CLI、MCP ツール、README を書く**

- [ ] **Step 5: 全体を確かめる**

  Run: `bun run ci`
  Expected: pass。

- [ ] **Step 6: Commit**

  `feat: 論証の型の一覧と照らし合わせの結果を CLI と MCP から返す`

  このブランチの push は、ユーザーに聞いてから行う。
