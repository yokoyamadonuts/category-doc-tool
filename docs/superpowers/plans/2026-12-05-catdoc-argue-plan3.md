# catdoc-argue 計画3(様相述語論理の導出の検査) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 支えに AI が様相述語論理の導出を付けると、`catdoc-argue` がその導出を検査する。通った支えは「検査済み」とし、その支えの前提が成り立てば結論も成り立つことを、選んだ体系(K、T、S4、S5)のすべての Kripke モデルについて Lean で証明する。

**Architecture:** 式は locally nameless(束縛変数は番号、項は名前だけ)で持ち、代入で変数が捕獲されないようにする。導出はラベル付き自然演繹の木で、各節が「世界 w で A」か「w から v に到達できる」を結論にする。体系の違いは到達関係の規則(反射律、推移律、対称律)だけに置く。検査器 `checkDerivation` の健全性を、定義域一定の Kripke 意味論に対して構造的帰納法で証明し、支えの「検査済み」の定理につなぐ。

**Tech Stack:** Lean 4 `leanprover/lean4:v4.36.0`(Mathlib なし)、Bun 1.3、TypeScript。

**Spec:** `docs/superpowers/specs/2026-12-05-catdoc-argue-design.md` の「目標3:様相述語論理の導出の検査」。計画1と計画2(`docs/superpowers/plans/2026-12-05-catdoc-argue-plan1.md`、`…-plan2.md`)の上に作る。

**作業場所:** Lean は `catdoc-argue/`(main、`3c8eefe` から)。TS 版は worktree `category-doc-tool-argue/` のブランチ `feature/argument-modal`(main の `42c85cd` から)。worktree には計画とは関係のない未コミットの変更が7ファイルある(ts-verifier のテストが整形されたもの)。それには触らず、コミットにも入れない。

## Global Constraints

- 計画1の Global Constraints はすべてそのまま効く(Lean の版、Mathlib なし、読み込むモジュール、許す公理は `propext`、`Classical.choice`、`Quot.sound`、禁止する構文、呼び出しの約束、キーを辞書順に並べた空白なしの JSON、文言の表を README に置いて `lake test` で突き合わせる)。
- 論理は古典論理。帰謬法の規則(`raa`)の健全性に `Classical.byContradiction` を使ってよい。
- 体系は K、T、S4、S5。既定は S5。量化の定義域は世界によらず一定(Barcan 式が成り立つ)。
- 「推論が妥当でない」とは書かない。検査に通らなかった導出について言うのは「この導出は検査を通らなかった」と、どの段で何が足りないかまで。
- 主張の式が読めないこと、導出が通らないことは、その支えの結果にだけ出す。入力の整い方の誤り(`errors`)にはしない。構造の検査と型の照らし合わせは、導出の結果に関係なくこれまでどおり返す。
- catdoc-argue の main への push は了解済み。TS 版のブランチの push は、この計画の外(ユーザーに聞く)。

## 入力と出力の形(全タスク共通)

**式**(主張の `formula` と導出の節の `formula`)は S 式で書く:

| 書き方 | 意味 |
|---|---|
| `(P a b)`、`P` | 述語 `P` の原子式(引数は名前。引数なしもよい) |
| `bot` | ⊥ |
| `(not A)` | ¬A(内部では `A → ⊥`) |
| `(and A B)`、`(or A B)`、`(imp A B)` | ∧、∨、→ |
| `(forall x A)`、`(exists x A)` | ∀x A、∃x A |
| `(box A)`、`(dia A)` | □A、◇A |

`and`、`or`、`imp`、`not`、`forall`、`exists`、`box`、`dia`、`bot` は予約語。量化子の下では、`x` は束縛変数。それ以外の名前はパラメータ(定数)。式の一致は、束縛変数の名前によらない(α同値)。

**入力に足すもの**:最上位の `"system": "K" | "T" | "S4" | "S5"`(省略で `"S5"`。それ以外は読めない入力)。支えの `"derivation"`(省略できる)。

**導出の木**の節:

```json
{"rule": "boxE", "world": "@", "formula": "G",
 "from": [{"rule": "hyp", "label": "h2", "world": "v", "formula": "(box G)"},
          {"rule": "sym", "rel": ["v", "@"], "from": [{"rule": "hyp", "label": "h1", "rel": ["@", "v"]}]}]}
```

- 結論は、`"world"` と `"formula"`(世界 w で A)か、`"rel": [w, v]`(w から v に到達できる)のどちらか。
- `"from"` は前提の部分木の列(規則ごとの順は下の表)。
- `"label"` は `hyp` の葉の名前。`"discharges"` は、その節で解消する `hyp` の `label` の列。`"fresh"` は、固有変数(`forallI`、`existsE`)か新しい世界(`boxI`、`diaE`)の名前。`"term"` は `forallE`、`existsI` で使う名前。
- `@` は現実の世界。支えの前提と結論の主張の式は、`@` で成り立つものとして読む。
- 木は深さ 1000 まで(計画2の木と同じ)。

**規則**(`Γ` は前提の部分木、`[h: …]` はその節で解消する仮定):

| `rule` | 前提(`from` の順) | 結論 | 条件 |
|---|---|---|---|
| `hyp` | なし | 任意(葉。`label` が要る) | |
| `premise` | なし | `@ : A` | `A` が支えの前提の主張の式のどれかと α同値 |
| `botE` | `w : ⊥` | `v : A` | |
| `andI` | `w : A`、`w : B` | `w : A∧B` | |
| `andE1`、`andE2` | `w : A∧B` | `w : A`、`w : B` | |
| `orI1`、`orI2` | `w : A`、`w : B` | `w : A∨B` | |
| `orE` | `w : A∨B`、`[h1: w:A] u : C`、`[h2: w:B] u : C` | `u : C` | `discharges = [h1, h2]` |
| `impI` | `[h: w:A] w : B` | `w : A→B` | |
| `impE` | `w : A→B`、`w : A` | `w : B` | |
| `raa` | `[h: w:¬A] v : ⊥` | `w : A` | |
| `forallI` | `w : A[a/x]` | `w : ∀x A` | `fresh = a`。`a` は、解消されていない仮定、`premise` の葉、結論に現れない |
| `forallE` | `w : ∀x A` | `w : A[t/x]` | `term = t` |
| `existsI` | `w : A[t/x]` | `w : ∃x A` | `term = t` |
| `existsE` | `w : ∃x A`、`[h: w:A[a/x]] u : C` | `u : C` | `fresh = a`。`a` は `C`、ほかの仮定、`premise` の葉に現れない |
| `boxI` | `[h: R w v] v : A` | `w : □A` | `fresh = v`。`v` は `w`、ほかの仮定、`premise` の葉の世界(`@`)と異なる |
| `boxE` | `w : □A`、`R w v` | `v : A` | |
| `diaI` | `v : A`、`R w v` | `w : ◇A` | |
| `diaE` | `w : ◇A`、`[h1: R w v, h2: v:A] u : C` | `u : C` | `fresh = v`。`v` は `w`、`u`、ほかの仮定の世界、`@` と異なる |
| `refl` | なし | `R w w` | T、S4、S5 |
| `trans` | `R w v`、`R v u` | `R w u` | S4、S5 |
| `sym` | `R w v` | `R v w` | S5 |

**出力に足すもの**(`errors` が空でないときは `null`):

```json
"derivations": [
  {"errors": [], "missingPremises": [], "status": "checked", "support": "s1"},
  {"errors": ["Step 0.1 (sym): rule 'sym' is not available in S4"], "missingPremises": [], "status": "failed", "support": "s2"},
  {"errors": [], "missingPremises": [], "status": "unchecked", "support": "s3"}
]
```

- すべての支えについて、入力の順に並べる。`derivation` のない支えは `unchecked`。
- `missingPremises`:`premise` の葉の式で、支えの前提の主張の式のどれとも一致しないもの(書かれていない前提の候補)。S 式で、入力の綴りのまま。1つでもあれば `failed`。
- 段の位置 `{p}` は、根を `0` とし、`from` の何番目かを `.` でつないだもの(`0.1.0`)。

## Review Focus

1. **固有変数の取り違え**:`forallI` の `fresh` が `premise` の葉や解消されていない仮定に現れていれば、`notFresh` の誤りになる。Task 3 のテストで固定する。
2. **`boxI` で使い回した世界**:`fresh` に、ほかの仮定に出てくる世界を使えば、`notFresh` の誤りになる。Task 3 のテストで固定する。
3. **読めない式**:主張の `formula` が読めなければ、その主張を使う支えだけが `failed` になり、理由が出る。ほかの支え、構造の検査、型の照らし合わせの結果は変わらない。Task 5 のテストと `cases/modal-bad-formula` で固定する。
4. **束縛変数の名前が違う同じ式**:主張が `(forall x (P x))`、`premise` の葉が `(forall y (P y))` でも一致する。Task 1 と Task 5 のテストで固定する。
5. **主張に式がない**:導出の付いた支えの前提か結論の主張に `formula` がなければ、`Claim 'c1' has no formula` で `failed`。Task 5 のテストで固定する。

---

## Part A:catdoc-argue

### Task 1: 式の構文、読み書き、α同値、代入

**Files:**
- Create: `catdoc-argue/CatdocArgue/Modal/Formula.lean`、`catdoc-argue/CatdocArgue/Modal/Parse.lean`
- Test: `catdoc-argue/Test/FormulaTest.lean`

**Interfaces:**
- Produces:

```lean
inductive Formula
  | atom (p : String) (args : List Term) | bot
  | and (a b : Formula) | or (a b : Formula) | imp (a b : Formula)
  | all (hint : String) (a : Formula) | ex (hint : String) (a : Formula)
  | box (a : Formula) | dia (a : Formula)
inductive Term | bvar (i : Nat) | name (n : String)
def Formula.neg (a : Formula) : Formula := .imp a .bot
def Formula.alphaEq : Formula → Formula → Bool          -- hint を無視して比べる
def Formula.instantiate (a : Formula) (n : String) : Formula   -- 束縛変数 0 を名前 n に置き換える
def Formula.names : Formula → List String               -- 現れるパラメータの名前
def Formula.Closed (a : Formula) : Prop                 -- 量化子の外に bvar がない
def parseFormula (s : String) : Except String Formula   -- S 式から。量化子の下の名前を bvar にする
def Formula.render (a : Formula) : String               -- S 式へ。束縛変数は hint を使い、衝突すれば x1, x2 … にする
theorem alphaEq_iff (a b : Formula) : a.alphaEq b = true ↔ a.erase = b.erase   -- erase は hint を消す
```

- [ ] **Step 1: 失敗するテストを書く**

  - `parseFormula "(forall x (P x))"` と `parseFormula "(forall y (P y))"` は `alphaEq` で一致する(Review Focus 4)。
  - `parseFormula "(forall x (P x y))"` の `names = ["y"]`。
  - `(parseFormula "(forall x (exists y (R x y)))").instantiate`(外側の `x` を `a` に)が `parseFormula "(exists y (R a y))"` と一致する。
  - `(parseFormula "(forall x (exists y (R x y)))").instantiate "y"` が、`exists` の下の `y` を捕獲しない(結果の `render` が `(exists y1 (R y y1))` で、`parseFormula "(exists z (R y z))"` と一致)。
  - `parseFormula "(not P)"` が `.imp (.atom "P" []) .bot`。
  - `parseFormula "(and P)"`、`parseFormula "(forall (P x))"`、`parseFormula "(box)"` は `.error`。
  - `render` して `parseFormula` すると、元の式と `alphaEq` で一致する(数個の式で確かめる)。

- [ ] **Step 2: 失敗を確かめる**

  Run: `cd catdoc-argue && lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: 構文と読み書きを書き、`alphaEq_iff` を証明する**

  S 式の字句は、計画2までの木の S 式の扱いがあればそれを使い、なければ `Modal/Parse.lean` に小さく書く(`partial def` は使わず、入力の長さを fuel にする)。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 様相述語論理の式を locally nameless で表し、読み書きと代入を作る`

### Task 2: Kripke 意味論と、意味論の補題

**Files:**
- Create: `catdoc-argue/CatdocArgue/Modal/Semantics.lean`、`catdoc-argue/CatdocArgue/Modal/SemanticsLemmas.lean`
- Test: `catdoc-argue/Test/SemanticsTest.lean`(`example` と `theorem` で確かめる)

**Interfaces:**
- Consumes: Task 1 の `Formula`、`Term`、`instantiate`、`names`。
- Produces:

```lean
inductive System | K | T | S4 | S5
structure Model where
  W : Type
  R : W → W → Prop
  D : Type
  inhabited : Nonempty D
  P : String → W → List D → Prop
def Model.InClass (M : Model) : System → Prop
  -- K:条件なし。T:反射律。S4:反射律と推移律。S5:反射律、推移律、対称律
def Holds (M : Model) (ι : String → M.D) (env : List M.D) (w : M.W) : Formula → Prop
  -- ι はパラメータの解釈、env は束縛変数の値(番号順)。定義域は世界によらず M.D
theorem holds_instantiate : Holds M ι [] w (a.instantiate n) ↔ Holds M ι [ι n] w (a.body)
  -- a = .all _ body / .ex _ body のときの本体について。正確な形は作る側が決めてよい
theorem holds_update_fresh : n ∉ a.names → (Holds M (Function.update ι n d) env w a ↔ Holds M ι env w a)
```
  `Function.update` が `Init` になければ、同じものを `Modal/Semantics.lean` に定義する。

- [ ] **Step 1: 失敗するテストを書く**

  `Test/SemanticsTest.lean` に、小さなモデル(世界2つ、定義域 `Bool`)を作り、`Holds` が `(box P)`、`(dia P)`、`(forall x (P x))` で期待どおりになることを `decide` か手の証明で確かめる `example` を置く。`Model.InClass M .S5` が、反射律、推移律、対称律の3つと同値になることも確かめる。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake build Test.SemanticsTest`
  Expected: 未定義で落ちる。

- [ ] **Step 3: 意味論と2つの補題を書いて証明する**

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 定義域一定の Kripke 意味論と、代入と新しい名前の補題を作る`

### Task 3: 導出の木と検査器

**Files:**
- Create: `catdoc-argue/CatdocArgue/Modal/Derivation.lean`、`catdoc-argue/CatdocArgue/Modal/Check.lean`
- Test: `catdoc-argue/Test/CheckTest.lean`

**Interfaces:**
- Consumes: Task 1 の式、Task 2 の `System`。
- Produces:

```lean
inductive Judgment | holds (w : String) (a : Formula) | rel (w v : String)
inductive Rule | hyp | premise | botE | andI | andE1 | andE2 | orI1 | orI2 | orE | impI | impE | raa
  | forallI | forallE | existsI | existsE | boxI | boxE | diaI | diaE | refl | trans | sym
structure DNode where
  rule : Rule; concl : Judgment; kids : List DNode
  label : Option String; discharges : List String; fresh : Option String; term : Option String
inductive DError
  | ruleNotInSystem (p : String) (r : Rule) (s : System)
  | badShape (p : String) (r : Rule)
  | wrongConclusion (p : String) (r : Rule)
  | notFresh (p : String) (r : Rule) (x : String)
  | unknownDischarge (p : String) (r : Rule) (l : String)
  | missingField (p : String) (r : Rule) (field : String)
  | openAssumption (l : String)
def Rule.allowedIn : Rule → System → Bool       -- refl は T 以上、trans は S4 以上、sym は S5 だけ
structure Checked where open : List (String × Judgment); premises : List Formula; concl : Judgment
  -- open:解消されていない hyp(label, 判断)。premises:premise の葉の式
def checkDerivation (s : System) (d : DNode) : Except (List DError) Checked
```
  誤りは、木を左から深さ優先でたどって最初に見つけた段の誤りだけを返す(その段の下は信用できないため)。`openAssumption` は、根で解消されていない `hyp` があれば、ラベルごとに出す。

  文言(README の表に足す。`{r}` は規則の名前、`{s}` は体系の名前):

| 構成子 | 文言 |
|---|---|
| `ruleNotInSystem p r s` | `Step {p} ({r}): rule '{r}' is not available in {s}` |
| `badShape p r` | `Step {p} ({r}): the premises do not have the form the rule needs` |
| `wrongConclusion p r` | `Step {p} ({r}): the stated conclusion does not follow by this rule` |
| `notFresh p r x` | `Step {p} ({r}): '{x}' must be fresh but occurs elsewhere` |
| `unknownDischarge p r l` | `Step {p} ({r}) discharges '{l}', which is not an assumption above it` |
| `missingField p r f` | `Step {p} ({r}) needs the field '{f}'` |
| `openAssumption l` | `Assumption '{l}' is never discharged` |

- [ ] **Step 1: 失敗するテストを書く**

  `Test/CheckTest.lean` で、手で作った木を検査する:
  - Plantinga の論証の芯:前提 `@ : (dia (box G))`。`diaE`(`fresh = v`、仮定 `h1: R @ v`、`h2: v : (box G)`)の中で、`sym` で `R v @`、`boxE` で `@ : G`。S5 では `.ok`(`open = []`、`premises = [(dia (box G))]`、`concl = holds "@" G`)。S4 では `.error [ruleNotInSystem "0.1.1.1" .sym .S4]`(位置は作る木に合わせる)。
  - `impI` で `h` を解消しない木 → `openAssumption "h"`。
  - `forallI` の `fresh = a` が `premise` の葉 `(P a)` に現れる → `notFresh … "a"`(Review Focus 1)。
  - `boxI` の `fresh = v` が、ほかの仮定 `R @ v` に現れる → `notFresh … "v"`(Review Focus 2)。
  - `andE1` の前提が `∧` でない → `badShape`。`andI` の結論が前提の連言でない → `wrongConclusion`。
  - K で `refl` → `ruleNotInSystem`。T で `refl` → 通る。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: 導出の木と `checkDerivation` を書く**

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: ラベル付き自然演繹の導出を検査する`

### Task 4: 検査器の健全性

**Files:**
- Create: `catdoc-argue/CatdocArgue/Modal/Soundness.lean`
- Modify: `catdoc-argue/scripts/Axioms.lean`

**Interfaces:**
- Consumes: Task 2 の `Model`、`InClass`、`Holds` と補題、Task 3 の `checkDerivation`、`Checked`。
- Produces:

```lean
def HoldsJ (M : Model) (ι : String → M.D) (ρ : String → M.W) : Judgment → Prop
  -- holds w a ↦ Holds M ι [] (ρ w) a、rel w v ↦ M.R (ρ w) (ρ v)
theorem checkDerivation_sound (h : checkDerivation s d = .ok c) :
  ∀ (M : Model), M.InClass s → ∀ (ι : String → M.D) (ρ : String → M.W),
    (∀ p ∈ c.premises, Holds M ι [] (ρ "@") p) →
    (∀ j ∈ c.open.map (·.2), HoldsJ M ι ρ j) →
    HoldsJ M ι ρ c.concl
```
  証明は `d` の構造的帰納法。固有変数の規則(`forallI`、`existsE`)では `holds_update_fresh` と `holds_instantiate` を、新しい世界の規則(`boxI`、`diaE`)では `ρ` を新しい世界のところだけ変えても他の判断が変わらないことを使う。`raa` は `Classical.byContradiction`。
  主張を弱めないこと。証明に要る仮定が足りなければ、検査器の側の条件(固有変数の条件など)を強めて対処し、変えた条件を README に書く。

- [ ] **Step 1: 定理を書き、証明する**

  `scripts/Axioms.lean` に `checkDerivation_sound`、`alphaEq_iff`、`holds_instantiate`、`holds_update_fresh` を足す。

- [ ] **Step 2: 公理と禁止する構文の検査を流す**

  Run: `lake build && scripts/check-axioms.sh && scripts/check-forbidden.sh`
  Expected: どちらも OK。`checkDerivation_sound` が `propext`、`Classical.choice`、`Quot.sound` だけに依存する。

- [ ] **Step 3: Commit**

  `feat: 導出の検査器が Kripke 意味論に対して健全であることを証明する`

### Task 5: 支えの導出の結果と報告

**Files:**
- Modify: `catdoc-argue/CatdocArgue/Data.lean`(`Argument.system`、`Support.derivation`)、`Decode.lean`、`Report.lean`、`Encode.lean`、`Error.lean`(文言)、`README.md`(入力と出力の形、規則の表、文言の表、定理の表)、`scripts/Axioms.lean`
- Create: `catdoc-argue/CatdocArgue/Modal/Support.lean`
- Test: `catdoc-argue/Test/SupportDerivationTest.lean`、`catdoc-argue/cases/modal-plantinga-s5/`、`catdoc-argue/cases/modal-plantinga-s4/`、`catdoc-argue/cases/modal-missing-premise/`、`catdoc-argue/cases/modal-bad-formula/`、`catdoc-argue/cases/modal-alpha/`

**Interfaces:**
- Consumes: Task 3 の `checkDerivation`、Task 4 の `checkDerivation_sound`、Task 1 の `parseFormula`、`alphaEq`。
- Produces:

```lean
inductive DStatus | checked | failed | unchecked
inductive SError
  | step (e : DError)
  | claimWithoutFormula (c : String)
  | formulaUnreadable (c reason : String)
  | wrongFinalConclusion (got expected : String)   -- render した式
  | premiseNotInSupport (p f : String)              -- 段の位置と、premise の葉の式(入力の綴り)
structure DerivationResult where support : String; status : DStatus; errors : List SError; missingPremises : List String
def derivationResult (a : Argument) (s : Support) : DerivationResult
theorem support_checked_sound (h : (derivationResult a s).status = .checked)
    (hp : ∀ p ∈ s.premises, ∃ f, a.formulaOf p = some f)
    (hc : ∃ g, a.formulaOf s.conclusion = some g) :
  ∀ (M : Model), M.InClass a.system → ∀ (ι : String → M.D) (w : M.W),
    (∀ p ∈ s.premises, ∀ f, a.formulaOf p = some f → Holds M ι [] w f) →
    ∀ g, a.formulaOf s.conclusion = some g → Holds M ι [] w g
-- Report に `derivations : Option (List DerivationResult)` を足す。errors ≠ [] なら none
```
  `a.formulaOf c` は、主張 `c` の `formula` を `parseFormula` したもの(読めなければ `none`)。
  `checked` になるのは:前提と結論の主張がすべて読める式を持つ、`checkDerivation` が `.ok c`、`c.open = []`、`c.concl` が `@` での結論の主張の式と α同値、`c.premises` の式がすべて前提の主張の式のどれかと α同値(一致しないものは `missingPremises`)。
  `support_checked_sound` は「検査済みの支えは、前提が成り立つどの世界でも結論が成り立つ」で、設計資料の目標3の定理そのもの。`checkDerivation_sound` から、`ρ` を「`@` を `w` に送る」ものに取って導く。

  文言(README の表に足す):

| 構成子 | 文言 |
|---|---|
| `claimWithoutFormula c` | `Claim '{c}' has no formula` |
| `formulaUnreadable c r` | `Cannot read the formula of claim '{c}': {r}` |
| `wrongFinalConclusion g e` | `The derivation ends at '{g}', expected '{e}'` |

  `step e` の文言は Task 3 の表のとおり。`premiseNotInSupport p f` の文言は `Step {p} (premise): '{f}' is not a premise of this support` で、`missingPremises` に入る式ごとに1つ出す。

- [ ] **Step 1: 失敗するテストを書く**

  - `Test/SupportDerivationTest.lean`:Plantinga の見本(主張 `c1 : (dia (box G))` が前提、`c2 : G` が結論、支え `s1` に Task 3 の木)。`system` 省略(S5)で `status = .checked`。`system = S4` で `.failed`、誤りが `Step … (sym): rule 'sym' is not available in S4`。
  - 前提の主張に `formula` がない → `.failed`、`[claimWithoutFormula "c1"]`(Review Focus 5)。
  - 前提の主張の式が `(dia (box G)` → `.failed`、`formulaUnreadable`。同じ入力の構造の検査の結果は、式を直した入力と同じ(Review Focus 3)。
  - `premise` の葉に `(imp G H)` を使う木 → `missingPremises = ["(imp G H)"]`、`.failed`。
  - 主張が `(forall x (P x))`、`premise` の葉が `(forall y (P y))` → `.checked` になりうる木で通る(Review Focus 4)。
  - 導出のない支え → `.unchecked`、誤りなし。
  `cases/` に5つの組を足す。`modal-plantinga-s5` と `modal-plantinga-s4` は、設計資料の「できたことの確かめ方」の目標3(S5 では通り、S4 では対称律の要る段で通らない)。`NOTES.md` に、論証の中身(「神が必然的に存在することは可能である、ゆえに神は存在する」)と、S5 の対称律が要る理由を2〜3行で書く。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: データ、読み込み、支えの結果、報告、書き出しを書き、定理を証明する**

  `scripts/Axioms.lean` に `support_checked_sound` を足し、`check-axioms.sh` の `min` を合わせる。README の定理の表に、`checkDerivation_sound` と `support_checked_sound` が言っていることを書く。

- [ ] **Step 4: 全部の検査を流す**

  Run: `lake build && lake test && scripts/check-axioms.sh && scripts/check-forbidden.sh && scripts/build-exe.sh && bun clients/bun/run-cases.ts build/bin/catdoc-argue cases`
  Expected: `0 failed`、公理と禁止する構文の検査が OK、`bun: N/N passed`。

- [ ] **Step 5: Commit と push**

  `feat: 支えの様相述語論理の導出を検査し、検査済みの支えの健全性を証明する` でコミットし、`git push origin main`。GitHub の CI の3つの job が通ることを `gh run watch` で確かめる。

---

## Part B:TS 版

### Task 6: 導出の結果を CLI と MCP から返す

**Files:**
- Modify: `vendor/catdoc-argue`(submodule を Task 5 の commit に上げる)
- Modify: `src/infrastructure/argue/types.ts`、`src/application/cli/argue.ts`、`src/presentation/mcp/tools/argue.ts`、`README.md`
- Test: `tests/infrastructure/argue/runArgue.test.ts`、`tests/application/cli/argue.test.ts`

**Interfaces:**
- Produces:

```ts
export type DerivationResult = { support: string; status: "checked" | "failed" | "unchecked";
  errors: string[]; missingPremises: string[] };
// ArgueReport に `derivations: DerivationResult[] | null` を足す
```
  CLI:`formatArgueReport` は、`derivations` に `unchecked` 以外のものがあれば、最後に見出し `導出の検査` の節を足し、支えごとに `検査済み`、`通らなかった`(誤りと書かれていない前提の候補つき)を書く。`unchecked` の支えは数だけ書く。
  MCP:`catdoc_argue_check` の説明文に、`system`、`derivation` の書き方(式の S 式、節の欄、規則の一覧)と、「検査済み」の意味(選んだ体系のすべての Kripke モデルで、前提が成り立てば結論が成り立つ)を足す。

- [ ] **Step 1: submodule を上げてビルドする**

  Run: `git -C vendor/catdoc-argue fetch && git -C vendor/catdoc-argue checkout <Task 5 の commit> && bun run build:argue`
  Expected: `tests/infrastructure/argue/version.test.ts` が通る。

- [ ] **Step 2: 失敗するテストを書く**

  - `runArgue.test.ts`:`vendor/catdoc-argue/cases/modal-plantinga-s4/input.json` を渡した結果が、その `expected.json` と `toEqual`。
  - `argue.test.ts`:`modal-plantinga-s4` の報告を `formatArgueReport` に渡すと、`導出の検査` の節に `通らなかった` と `sym` を含む行が出る。

- [ ] **Step 3: 失敗を確かめる**

  Run: `bun test tests/infrastructure/argue tests/application/cli/argue.test.ts`
  Expected: `derivations` の表示がなくて落ちる。

- [ ] **Step 4: 型、表示、MCP の説明文、README を書く**

- [ ] **Step 5: 全体を確かめる**

  Run: `bun run ci`
  Expected: pass。

- [ ] **Step 6: Commit**

  `feat: 様相述語論理の導出の検査結果を CLI と MCP から返す`(未コミットの7ファイルは入れない)

  このブランチの push は、ユーザーに聞いてから行う。
