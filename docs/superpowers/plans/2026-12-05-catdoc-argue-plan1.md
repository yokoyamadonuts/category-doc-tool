# catdoc-argue 計画1(土台、構造の検査、TS 版の MCP ツール) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 哲学の論文の論証(主張、支え、反論、応答)を JSON で受け取り、構造の抜け漏れを返す Lean 製の実行ファイル `catdoc-argue` を作り、その判定が定義どおりであることを証明し、TS 版の CLI と MCP から呼べるようにする。

**Architecture:** 新しい Lean パッケージ catdoc-argue は、catdoc-verified と同じ作りにする。標準入力の JSON を読み、証明した検査関数を通して、標準出力に1行の JSON を書く。入口は `rfl` の定理で固定し、公理と禁止する構文を CI で調べる。TS 版は catdoc-argue を submodule で取り込み、`catdoc-verify` と同じ方法で子プロセスとして呼ぶ。判定と文言は catdoc-argue が決め、TS 側では変えない。

**Tech Stack:** Lean 4 `leanprover/lean4:v4.36.0`(Mathlib なし、`Init` だけ)、Bun 1.3、TypeScript、`@modelcontextprotocol/sdk`、commander、GitHub Actions。

**Spec:** `docs/superpowers/specs/2026-12-05-catdoc-argue-design.md`(この計画は「作る順」の1を作る。目標2と目標3は別の計画)。

**作業場所:** Lean のパッケージは、TS 版の worktree(`category-doc-tool-argue/`)と同じ親フォルダに `catdoc-argue/` として新しく作る。手本は `category-doc-tool/vendor/catdoc-verified/`(以下 `catdoc-verified/`)。TS 版の変更は worktree `category-doc-tool-argue/`(ブランチ `feature/argument-check`)で行う。

## Global Constraints

- Lean は `leanprover/lean4:v4.36.0`。根のパッケージは Mathlib に依存せず、読み込むモジュールは `Init*` と `CatdocArgue*` だけ(`Main` は加えて `BuildInfo`)。
- 主な定理の公理は `propext`、`Classical.choice`、`Quot.sound` だけ。`sorry`、`admit`、`native_decide`、`decide +native`、`implemented_by`、`extern`、`partial def`、`unsafe`、`axiom`、`debug.skipKernelTC` は使わない。
- 呼び出しの約束は `catdoc-verify` と同じ:標準入力の UTF-8 の JSON を最後まで読み、結果を標準出力に改行なしで書き、受け付けた入力には終了コード 0。読めない入力は `{"error":"<理由>"}`。引数がちょうど `--commit` のときだけ、ビルドした commit を書く。
- 出力の JSON はキーを辞書順に並べ、空白を入れない(`catdoc-verified/CatdocVerified/Json.lean` の `Json.mkObj` と `compress`)。
- 誤りの文言は `CatdocArgue/Error.lean` の `AError.message` が正本。README に表を置き、`lake test` で1行ずつ突き合わせる。
- 「推論が妥当でない」とは書かない。構造の検査の出力に、妥当性についての言葉を入れない。
- 論文に書かれた主張と支え(`origin.kind = "paper"`)は、空でない `location` を必ず持つ。
- 配る実行ファイルは `darwin-arm64` と `linux-x64`(`catdoc-verify` と同じ)。
- GitHub リポジトリは `yokoyamadonuts/catdoc-argue`、公開、MIT。作ることはユーザーが了解済み(2026-12-05)。TS 版のブランチの push と PR は、この計画の外(ユーザーに聞く)。
- コミットは Conventional Commits、説明は日本語(既存の履歴に合わせる)。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。

## 入力と出力の形(全タスク共通)

入力:

```json
{
  "claims": [{"id": "c1", "text": "…", "role": "premise|conclusion|intermediate|supposition",
              "speaker": "author|objector",
              "origin": {"kind": "paper", "location": "§2 ¶3"} | {"kind": "proposed", "reason": "…"},
              "formula": "(任意。計画1では読むだけで使わない)"}],
  "supports": [{"id": "s1", "premises": ["c1", "c2"], "conclusion": "c3", "discharges": ["c9"], "origin": {…}}],
  "objections": [{"id": "o1", "premises": ["c5"], "target": {"kind": "claim|support", "id": "…"},
                  "conceded": false, "origin": {…}}],
  "replies": [{"id": "r1", "premises": ["c6"], "objection": "o1",
               "aim": {"kind": "premise", "claim": "c5"} | {"kind": "link"} | {"kind": "conclusion"},
               "origin": {…}}],
  "limit": 20
}
```

- `discharges` は省略でき、既定は `[]`。`conceded` は省略でき、既定は `false`。`formula` は省略できる。`limit` は省略でき、既定は 20。1 以上 100 以下の整数でなければ読めない入力とする。
- `objections` と `replies` は省略でき、既定は `[]`。`claims` と `supports` は必須。
- 知らないキーは無視する(`catdoc-verify` と同じ)。

出力(読めた入力):

```json
{"errors":[],
 "paper":{"chokepoints":[{"claim":"c4","conclusion":"c9"}],"circular":["c7"],"conclusionOnlyReplies":["r2"],
          "reached":["c9"],"unansweredObjections":["o3"],"ungrounded":["c5"],
          "unnecessaryPremises":[{"conclusion":"c9","premise":"c2"}]},
 "withProposals":{"alternatives":[{"conclusion":"c9","tree":{"from":[{"claim":"c1"}],"support":"s7"}}],
                  "alternativesAtLimit":false,"circular":[],"conclusionOnlyReplies":["r2"],"reached":["c9"],
                  "unansweredObjections":[],"ungrounded":[]}}
```

- `errors` が空でなければ、`paper` と `withProposals` は `null`。
- 木は、葉が `{"claim":"<id>"}`、節が `{"from":[<木>,...],"support":"<id>"}`。
- 各配列の順は入力の順(主張、支え、反論、応答が入力に現れた順)。組の配列は、結論の入力順、次に相手の入力順。`alternatives` は結論の入力順、同じ結論の中では列挙の順。同じ入力にはいつも同じ出力。

## Review Focus

1. **循環と仮定を含む論証**:`a → b → a` の循環と帰謬法の仮定が同時にある論証でも、検査は止まり、`circular` に `a` と `b` が出て、木の列挙は同じ主張を1本の道で2回使わない。Task 4 と Task 6 のテストで固定する。
2. **大きめの論証**:主張 60、支え 80、仮定 8 の論証が、TS の既定のタイムアウト(10秒)よりずっと短い 2 秒以内に終わる。Task 10 のテストで固定する。
3. **日本語の ID と本文**:ID と本文が日本語でも、出力は入力の ID を1文字も変えずに返す。Task 8 の `cases/japanese-ids` で固定する。
4. **論文の支えが提案の主張を使う**:`origin.kind = "paper"` の支えが、AI の提案した主張を前提にしていれば、検査は進めずに誤りにする。Task 2 のテストと Task 8 の `cases/paper-uses-proposal` で固定する。
5. **MCP に壊れた引数が来る**:`catdoc_argue_check` に、オブジェクトでない値や `catdoc-argue` の読めない JSON が来ても、サーバーは落ちずに、理由つきの誤りの結果を返す。Task 12 のテストで固定する。

---

## Part A:catdoc-argue(Lean のパッケージ)

### Task 1: パッケージの骨組み、データの型、入力の読み込み

**Files:**
- Create: `catdoc-argue/lean-toolchain`(`leanprover/lean4:v4.36.0`)、`catdoc-argue/lakefile.lean`、`catdoc-argue/.gitignore`(`.lake/`、`build/`、`BuildInfo.lean`)、`catdoc-argue/LICENSE`(MIT)
- Create: `catdoc-argue/CatdocArgue/Json.lean`(`catdoc-verified/CatdocVerified/Json.lean` を写し、名前空間を `CatdocArgue` にする。冒頭に写した元を書く)
- Create: `catdoc-argue/CatdocArgue/Data.lean`、`catdoc-argue/CatdocArgue/Decode.lean`、`catdoc-argue/CatdocArgue.lean`
- Test: `catdoc-argue/Test/JsonTest.lean`(写し)、`catdoc-argue/Test/DecodeTest.lean`、`catdoc-argue/Test/Main.lean`

**Interfaces:**
- Produces(`CatdocArgue/Data.lean`、名前空間 `CatdocArgue`):

```lean
inductive Role | premise | conclusion | intermediate | supposition
inductive Speaker | author | objector
inductive Origin | paper (location : String) | proposed (reason : String)
inductive Target | claim (id : String) | support (id : String)
inductive Aim | premise (claim : String) | link | conclusion
structure Claim where id : String; text : String; role : Role; speaker : Speaker; origin : Origin; formula : Option String
structure Support where id : String; premises : List String; conclusion : String; discharges : List String; origin : Origin
structure Objection where id : String; premises : List String; target : Target; conceded : Bool; origin : Origin
structure Reply where id : String; premises : List String; objection : String; aim : Aim; origin : Origin
structure Argument where claims : List Claim; supports : List Support; objections : List Objection; replies : List Reply; limit : Nat
def Origin.isPaper : Origin → Bool
```
  すべてに `DecidableEq` と `Repr` を derive する。
- Produces(`CatdocArgue/Decode.lean`):`def decodeArgument (s : String) : Except String Argument`

- [ ] **Step 1: lakefile を書く**

  `catdoc-verified/lakefile.lean` と同じ形で、`package catdocArgue`、`lean_lib CatdocArgue`(既定のターゲット)、`lean_lib BuildInfo`、`lean_lib CatdocArgueTests`(Test の各モジュール)、`lean_exe «catdoc-argue»`(root `Main`)、`@[test_driver] lean_exe «catdoc-argue-test»`(root `Test.Main`)。

- [ ] **Step 2: 失敗するテストを書く**

  `Test/DecodeTest.lean` に `def all : IO (List (String × Bool))` を置き、次の組を確かめる(`Test/Main.lean` は `catdoc-verified/Test/Main.lean` と同じ形で、`runCases` は Task 8 で足す)。
  - 上の「入力」の例(省略できる欄を全部省いたもの)が読め、`discharges = []`、`conceded = false`、`limit = 20` になる。
  - `"role":"axiom"` → `.error` で、理由に `claims[0].role` を含む。
  - `"limit":0`、`"limit":101`、`"limit":1.5` → それぞれ `.error`。`"limit":100` は読める。
  - `"origin":{"kind":"paper"}`(`location` なし)→ `.error`。
  - `"aim":{"kind":"premise"}`(`claim` なし)→ `.error`。

- [ ] **Step 3: 失敗を確かめる**

  Run: `cd catdoc-argue && lake test`
  Expected: `decodeArgument` が未定義でビルドが落ちる。

- [ ] **Step 4: `Data.lean` と `decodeArgument` を書く**

  `catdoc-verified/CatdocVerified/Decode.lean` の書き方(欄ごとに `field` を取り、型が違えば `<path>: expected <type>` の理由を返す)に合わせる。

- [ ] **Step 5: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 6: Commit**

  `git init` してから、`feat: catdoc-argue の骨組みと入力の読み込みを作る` でコミットする。

### Task 2: 入力の整い方の検査(`errors`)とその証明

**Files:**
- Create: `catdoc-argue/CatdocArgue/Error.lean`、`catdoc-argue/CatdocArgue/Spec/WellFormed.lean`、`catdoc-argue/CatdocArgue/Verify/WellFormed.lean`、`catdoc-argue/CatdocArgue/Proofs/WellFormed.lean`
- Test: `catdoc-argue/Test/ErrorTest.lean`、`catdoc-argue/Test/WellFormedTest.lean`

**Interfaces:**
- Consumes: Task 1 の `Argument`。
- Produces:

```lean
inductive AError
  | duplicateId (kind : String) (id : String)        -- kind は "Claim" "Support" "Objection" "Reply"
  | undefinedClaim (owner id : String)
  | undefinedSupport (owner id : String)
  | undefinedObjection (owner id : String)
  | missingLocation (id : String)
  | paperRefersToProposal (owner id : String)
  | noPremises (support : String)
  | dischargesNonSupposition (support claim : String)
  | aimNotObjectionPremise (reply claim : String)
  | tooManySuppositions (n : Nat)
def AError.message : AError → String
def Argument.WellFormed (a : Argument) : Prop
def Argument.Violates (a : Argument) : AError → Prop
def wellFormedErrors (a : Argument) : List AError
theorem wellFormedErrors_eq_nil_iff (a : Argument) : wellFormedErrors a = [] ↔ a.WellFormed
theorem wellFormedErrors_sound (a : Argument) (e : AError) : e ∈ wellFormedErrors a → a.Violates e
theorem violates_not_wellFormed (a : Argument) (e : AError) : a.Violates e → ¬ a.WellFormed
```

  文言(README の表の正本):

| 構成子 | 文言 |
|---|---|
| `duplicateId k i` | `{k} '{i}' is defined more than once` |
| `undefinedClaim o i` | `'{o}' refers to undefined claim '{i}'` |
| `undefinedSupport o i` | `'{o}' refers to undefined support '{i}'` |
| `undefinedObjection o i` | `'{o}' refers to undefined objection '{i}'` |
| `missingLocation i` | `'{i}' comes from the paper but has an empty location` |
| `paperRefersToProposal o i` | `'{o}' comes from the paper but refers to the proposal '{i}'` |
| `noPremises s` | `Support '{s}' has no premises` |
| `dischargesNonSupposition s c` | `Support '{s}' discharges '{c}', which is not a supposition` |
| `aimNotObjectionPremise r c` | `Reply '{r}' aims at '{c}', which is not a premise of its objection` |
| `tooManySuppositions n` | `The argument has {n} suppositions; at most 16 are supported` |

  `WellFormed` は次のすべて:4種の ID がそれぞれ重複しない(種をまたぐ重複は許す)。支え、反論、応答が指す主張、支え、反論がある。論文の要素の `location` が空でない。論文の支え、反論、応答が提案の主張と支えを指さない。支えの前提が空でない。`discharges` の主張は役割が仮定。応答の `aim` が `premise c` なら、`c` はその反論の前提にある。仮定の主張は 16 個以下。

- [ ] **Step 1: 失敗するテストを書く**

  `Test/WellFormedTest.lean`:手で作った `Argument` と期待する文言の列の組を、`catdoc-verified/Test/VerifyTest.lean` と同じ形で並べる。少なくとも次を入れる:正しい論証 → `[]`。主張 `c1` の重複 → `["Claim 'c1' is defined more than once"]`(重複した数だけでなく1回)。論文の支え `s1` が提案の主張 `p1` を前提にする → `["'s1' comes from the paper but refers to the proposal 'p1'"]`(Review Focus 4)。仮定 17 個 → `["The argument has 17 suppositions; at most 16 are supported"]`。
  `Test/ErrorTest.lean`:`catdoc-verified/Test/ErrorTest.lean` と同じく、README の `<!-- messages:begin -->` から `<!-- messages:end -->` までの表を読み、`AError.message` と1行ずつ突き合わせる。すべての構成子が表にあることを `templates_cover` の定理で確かめる。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: `wellFormedErrors` と3つの定理を書く**

  誤りの並びは、重複、参照、`location`、提案の参照、前提なし、`discharges`、`aim`、仮定の数の順。同じ誤りは1回だけ出す。README に文言の表を置く(Task 9 で README を整えるまでは表だけでよい)。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 入力の整い方を検査し、誤りの有無が定義と一致することを証明する`

### Task 3: 「届く」の定義と、届く組の計算

**Files:**
- Create: `catdoc-argue/CatdocArgue/Spec/Reach.lean`、`catdoc-argue/CatdocArgue/Verify/Reach.lean`、`catdoc-argue/CatdocArgue/Proofs/Reach.lean`
- Test: `catdoc-argue/Test/ReachTest.lean`

**Interfaces:**
- Consumes: Task 1 の `Argument`。
- Produces:

```lean
inductive View | paper | withProposals
def Argument.claimsIn (a : Argument) : View → List Claim      -- paper なら origin が paper のものだけ
def Argument.supportsIn (a : Argument) : View → List Support
def Argument.objectionsIn (a : Argument) : View → List Objection
def Argument.repliesIn (a : Argument) : View → List Reply
def norm (xs : List String) : List String                     -- 辞書順に並べ、重複を除く
def Closed (a : Argument) (v : View) (R : String → List String → Prop) : Prop
def Reach (a : Argument) (v : View) (c : String) (Γ : List String) : Prop := ∀ R, Closed a v R → R c Γ
def Reached (a : Argument) (v : View) (c : String) : Prop := Reach a v c []
def reachSet (a : Argument) (v : View) : List (String × List String)
def reached (a : Argument) (v : View) (c : String) : Bool := (c, []) ∈ reachSet a v
theorem mem_reachSet_iff (a : Argument) (v : View) (c : String) (Γ : List String) :
  (c, Γ) ∈ reachSet a v ↔ Reach a v c Γ
theorem reached_iff (a : Argument) (v : View) (c : String) : reached a v c = true ↔ Reached a v c
```

  `Closed a v R` は次の3つ(`Γ` はいつも `norm` した形):
  1. `claimsIn v` の役割が前提の主張 `c` について `R c []`。
  2. `claimsIn v` の役割が仮定の主張 `c` について `R c [c]`。
  3. `supportsIn v` の支え `s` と、`s.premises` と同じ長さの `Γs : List (List String)` について、各 `(p, Γ)` が `R p Γ` なら、`R s.conclusion (norm ((Γs.flatten).filter (· ∉ s.discharges)))`。

  意図:`Reach a v c Γ` は「`c` に、仮定 `Γ` を開いたまま届く」。前提から合成して結論に至り、途中の仮定がすべて解消されていれば `Reached`。

- [ ] **Step 1: 失敗するテストを書く**

  `Test/ReachTest.lean` で `reached` を確かめる:
  - 前提 `p1 p2`、支え `s1 : p1,p2 → c` → `reached c = true`。
  - 帰謬法:前提 `p`、仮定 `a`、支え `s1 : a,p → bot`、支え `s2 : bot → notA`(`discharges = [a]`)→ `reached notA = true`、`reached bot = false`、`(bot, ["a"]) ∈ reachSet`。
  - `discharges` を書き忘れた同じ論証 → `reached notA = false`。
  - 提案の支えだけで届く `c` → `paper` では `false`、`withProposals` では `true`。
  - 循環 `s1 : a → b`、`s2 : b → a`、前提なし → `a` も `b` も `false`。計算が止まること自体もこのテストで確かめる(Review Focus 1)。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: `reachSet` を書き、2つの定理を証明する**

  計算は飽和で行う。規則1と2の組から始め、各支えについて、前提ごとにすでにある組を選ぶすべての選び方を足す。新しい組が出なくなるまで繰り返す。繰り返しの上限(fuel)は `(claimsIn v).length * 2 ^ (仮定の数) + 1` とする。組の数はこれを超えないので、上限までに必ず止まる(仮定は Task 2 で 16 個以下)。
  証明の筋:飽和の結果が `Closed` であること(上限で止まったことから)で `←` を、結果のどの組も任意の `Closed` な `R` に入ること(繰り返しの回数の帰納法)で `→` を示す。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 前提から結論に届くことを定義し、計算が定義と一致することを証明する`

### Task 4: 根拠のない主張、論点先取、応答のない反論、結論だけを攻める応答

**Files:**
- Create: `catdoc-argue/CatdocArgue/Spec/Findings.lean`、`catdoc-argue/CatdocArgue/Verify/Findings.lean`、`catdoc-argue/CatdocArgue/Proofs/Findings.lean`
- Test: `catdoc-argue/Test/FindingsTest.lean`

**Interfaces:**
- Consumes: Task 3 の `View`、`claimsIn`、`supportsIn`、`objectionsIn`、`repliesIn`。
- Produces(4つの関数と、それぞれの `mem_*_iff`):

```lean
def Ungrounded (a : Argument) (v : View) (c : String) : Prop
  -- c は claimsIn v の主張で、話し手が著者、役割が前提でも仮定でもなく、supportsIn v のどの支えの結論でもない
def Edge (a : Argument) (v : View) (p c : String) : Prop    -- ∃ s ∈ supportsIn v, p ∈ s.premises ∧ s.conclusion = c
def Circular (a : Argument) (v : View) (c : String) : Prop := Relation.TransGen (Edge a v) c c
def Unanswered (a : Argument) (v : View) (o : String) : Prop
  -- o は objectionsIn v の反論で、conceded でなく、repliesIn v に objection = o の応答がない
def ConclusionOnly (a : Argument) (v : View) (r : String) : Prop  -- r は repliesIn v の応答で aim = .conclusion
def ungrounded (a : Argument) (v : View) : List String
def circular (a : Argument) (v : View) : List String
def unanswered (a : Argument) (v : View) : List String
def conclusionOnly (a : Argument) (v : View) : List String
theorem mem_ungrounded_iff : c ∈ ungrounded a v ↔ Ungrounded a v c
theorem mem_circular_iff : c ∈ circular a v ↔ (c ∈ (a.claimsIn v).map (·.id) ∧ Circular a v c)
theorem mem_unanswered_iff : o ∈ unanswered a v ↔ Unanswered a v o
theorem mem_conclusionOnly_iff : r ∈ conclusionOnly a v ↔ ConclusionOnly a v r
```
  4つとも、出力は入力の順で、重複がない(`List.Nodup` も定理にする:`ungrounded_nodup` など)。`Relation.TransGen` が `Init` になければ、同じものを `Spec/Findings.lean` に定義する。

- [ ] **Step 1: 失敗するテストを書く**

  1つの論証に、根拠のない主張 `u`(著者、中間)、反論者の主張 `x`(根拠なし。出てはいけない)、仮定 `a`(出てはいけない)、循環 `k1 → k2 → k1`、応答のない反論 `o1`、認めた反論 `o2`(出てはいけない)、結論だけを攻める応答 `r1` を仕込む。期待:`ungrounded = ["u"]`(循環の `k1`、`k2` は互いの結論なので出ない)、`circular = ["k1","k2"]`、`unanswered = ["o1"]`、`conclusionOnly = ["r1"]`。
  提案の応答 `r9 : objection = o1` を足した論証では、`unanswered paper = ["o1"]`、`unanswered withProposals = []`。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: 4つの関数を書き、定理を証明する**

  `circular` は、主張ごとに `Edge` をたどって自分に戻れるかを、訪れた主張の数を上限にした探索で調べる。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 根拠のない主張、論点先取、応答のない反論を返し、定義と一致することを証明する`

### Task 5: 要らない前提と、すべての経路が通る主張

**Files:**
- Modify: `catdoc-argue/CatdocArgue/Spec/Findings.lean`、`catdoc-argue/CatdocArgue/Verify/Findings.lean`、`catdoc-argue/CatdocArgue/Proofs/Findings.lean`
- Test: `catdoc-argue/Test/FindingsTest.lean`

**Interfaces:**
- Consumes: Task 3 の `Reached`、`reached`、`reached_iff`。
- Produces:

```lean
def Argument.dropClaim (a : Argument) (x : String) : Argument
  -- 主張 x を除き、結論が x の支えも除く(前提に x を持つ支えは残るが、x に届かないので使えない)
def Unnecessary (a : Argument) (c p : String) : Prop
  -- c は役割が結論、Reached a .paper c、p は claimsIn .paper の役割が前提の主張、Reached (a.dropClaim p) .paper c
def Chokepoint (a : Argument) (c x : String) : Prop
  -- c は役割が結論、Reached a .paper c、x は claimsIn .paper の役割が中間の主張、¬ Reached (a.dropClaim x) .paper c
def unnecessaryPremises (a : Argument) : List (String × String)   -- (結論, 前提)
def chokepoints (a : Argument) : List (String × String)           -- (結論, 主張)
theorem mem_unnecessaryPremises_iff : (c, p) ∈ unnecessaryPremises a ↔ Unnecessary a c p
theorem mem_chokepoints_iff : (c, x) ∈ chokepoints a ↔ Chokepoint a c x
```

- [ ] **Step 1: 失敗するテストを書く**

  前提 `p1 p2 p3`、中間 `m`、結論 `c`、支え `s1 : p1 → m`、`s2 : m,p2 → c`、`s3 : p3 → p3x`(`p3x` は中間で、`c` に使われない)。期待:`unnecessaryPremises = [("c","p3")]`、`chokepoints = [("c","m")]`。
  別経路 `s4 : p2 → c` を足すと、`unnecessaryPremises = [("c","p1"),("c","p3")]`、`chokepoints = []`。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: 2つの関数を書き、定理を証明する**

  どちらも `reached (a.dropClaim x) .paper c` を候補ごとに呼び、`reached_iff` で定義につなぐ。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 要らない前提と、すべての経路が通る主張を返し、定義と一致することを証明する`

### Task 6: 提案を使う別の経路(木の列挙)

**Files:**
- Create: `catdoc-argue/CatdocArgue/Spec/Tree.lean`、`catdoc-argue/CatdocArgue/Verify/Tree.lean`、`catdoc-argue/CatdocArgue/Proofs/Tree.lean`
- Test: `catdoc-argue/Test/TreeTest.lean`

**Interfaces:**
- Consumes: Task 3 の `View`、`supportsIn`、`claimsIn`、`norm`。
- Produces:

```lean
inductive Tree | leaf (claim : String) | node (support : String) (kids : List Tree)
def Tree.root (a : Argument) : Tree → Option String       -- 葉はその主張、節は支えの結論
def Tree.Valid (a : Argument) (c : String) (t : Tree) : Prop
  -- withProposals の要素だけで、t が c に届く木である:葉は役割が前提か仮定の主張、
  -- 節の子の root が支えの前提と順に一致、開いた仮定が最後にすべて解消されている、
  -- 根から葉への1本の道で同じ主張を2回使わない
def Tree.UsesProposal (a : Argument) : Tree → Prop       -- 提案の支えの節を1つ以上含む
def Alternative (a : Argument) (c : String) (t : Tree) : Prop
  -- c は claimsIn .withProposals の役割が結論の主張 ∧ t.Valid a c ∧ t.UsesProposal a
def alternatives (a : Argument) : List (String × Tree)    -- 長さは a.limit 以下
theorem alternatives_sound : (c, t) ∈ alternatives a → Alternative a c t
theorem alternatives_complete :
  (alternatives a).length < a.limit → Alternative a c t → (c, t) ∈ alternatives a
theorem alternatives_nodup : (alternatives a).Nodup
```

- [ ] **Step 1: 失敗するテストを書く**

  - 論文の支え `s1 : p → c` と、提案の支え `s9 : q → c`(`q` は論文の前提)→ `alternatives = [("c", node "s9" [leaf "q"])]`。`s1` だけの木は出ない。
  - 論文の支えだけでは届かない `c` に、提案 `s9` で届く論証 → その木が出る。
  - 循環 `s2 : c → m`、`s3 : m → c`(提案)と `s9` が同時にある論証で、列挙が止まり、同じ主張を1本の道で2回使う木が出ない(Review Focus 1)。
  - 木が 3 本ある論証に `limit = 2` → 長さ 2。`limit = 20` → 長さ 3。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: `alternatives` を書き、3つの定理を証明する**

  結論ごとに、上から木を作る。主張 `x` を作るとき、道の上にある主張の列を持ち、`x` がその列にあれば作らない。葉(前提か仮定)と、結論が `x` の各支えの節を、入力の順に試す。道の長さは主張の数で抑えられるので、主張の数を fuel にした構造的な再帰で止まる。`limit` 本に達したら、それ以上作らない。

- [ ] **Step 4: 通ることを確かめる**

  Run: `lake build && lake test`
  Expected: `0 failed`。

- [ ] **Step 5: Commit**

  `feat: 提案を使う別の経路を列挙し、健全性と上限までの完全性を証明する`

### Task 7: 報告、書き出し、入口の固定、実行ファイル

**Files:**
- Create: `catdoc-argue/CatdocArgue/Report.lean`、`catdoc-argue/CatdocArgue/Encode.lean`、`catdoc-argue/CatdocArgue/Export.lean`、`catdoc-argue/Main.lean`、`catdoc-argue/scripts/build-exe.sh`
- Test: `catdoc-argue/Test/ReportTest.lean`

**Interfaces:**
- Consumes: Task 2 から Task 6 の関数すべて。
- Produces:

```lean
structure Findings where ungrounded circular unanswered conclusionOnly reached : List String
structure Report where
  errors : List AError
  paper : Option (Findings × List (String × String) × List (String × String))   -- (共通, 要らない前提, 経路が通る主張)
  withProposals : Option (Findings × List (String × Tree) × Bool)                 -- (共通, 別の経路, 上限に達したか)
def argue (a : Argument) : Report       -- errors ≠ [] なら paper と withProposals は none
def encodeReport (r : Report) : String
def encodeError (e : String) : String
def argueJson (s : String) : String     -- decodeArgument → argue → encodeReport。読めなければ encodeError
def run (input : String) : String := argueJson input
def runBytes (b : ByteArray) : String   -- UTF-8 として読めなければ encodeError "stdin is not valid UTF-8"
theorem run_eq_argueJson : run = argueJson := rfl
theorem argueJson_eq : argueJson = fun s => match decodeArgument s with
  | .ok a => encodeReport (argue a) | .error e => encodeError e := rfl
theorem runBytes_eq : runBytes = fun b => match String.fromUTF8? b with
  | some s => argueJson s | none => encodeError "stdin is not valid UTF-8" := rfl
```
  `Findings.reached` は `claimsIn v` の役割が結論の主張のうち、`reached` が `true` のもの。`alternativesAtLimit` は `alternatives` の長さが `limit` に等しいとき `true`。出力の形は上の「入力と出力の形」。

- [ ] **Step 1: 失敗するテストを書く**

  `Test/ReportTest.lean`:上の「出力」の例と同じ構造を持つ論証を `argueJson` に通し、期待の文字列と完全に一致することを確かめる。誤りのある論証では `{"errors":["Claim 'c1' is defined more than once"],"paper":null,"withProposals":null}` になること。

- [ ] **Step 2: 失敗を確かめる**

  Run: `lake test`
  Expected: 未定義でビルドが落ちる。

- [ ] **Step 3: `Report.lean`、`Encode.lean`、`Export.lean`、`Main.lean`、`scripts/build-exe.sh` を書く**

  `Main.lean` と `scripts/build-exe.sh` は `catdoc-verified/` のものを写し、`CatdocVerified` を `CatdocArgue`、`catdoc-verify` を `catdoc-argue` に、環境変数 `CATDOC_COMMIT` はそのまま使う。

- [ ] **Step 4: 通ることと実行ファイルを確かめる**

  Run: `lake build && lake test && scripts/build-exe.sh && echo '{"claims":[],"supports":[]}' | build/bin/catdoc-argue; echo " exit=$?"`
  Expected: `0 failed`。最後の行が `{"errors":[],"paper":{"chokepoints":[],"circular":[],"conclusionOnlyReplies":[],"reached":[],"unansweredObjections":[],"ungrounded":[],"unnecessaryPremises":[]},"withProposals":{"alternatives":[],"alternativesAtLimit":false,"circular":[],"conclusionOnlyReplies":[],"reached":[],"unansweredObjections":[],"ungrounded":[]}} exit=0`。

- [ ] **Step 5: Commit**

  `feat: 報告を JSON に書き出し、標準入力から検査までを rfl で固定する`

### Task 8: 入力と出力の組(`cases/`)と Bun での突き合わせ

**Files:**
- Create: `catdoc-argue/cases/<name>/input.json`、`expected.json`、`NOTES.md`(何を確かめる組か)
- Create: `catdoc-argue/clients/bun/run-cases.ts`(`catdoc-verified/clients/bun/run-cases.ts` を写す)
- Modify: `catdoc-argue/Test/Main.lean`(`runCases "cases"` を足す)

- [ ] **Step 1: 組を書く**

  少なくとも次の組を置く。`expected.json` は手で書き、末尾に改行を入れない。
  - `seeded-gaps`:根拠のない主張、論点先取、応答のない反論、要らない前提を1つずつ仕込んだ見本(設計資料の「できたことの確かめ方」の目標1)。仕込んだものがちょうど出る。
  - `reductio`:Task 3 の帰謬法。
  - `proposal-route`:Task 6 の最初の例。
  - `japanese-ids`:ID と本文が日本語(Review Focus 3)。
  - `paper-uses-proposal`:Review Focus 4。
  - `broken-json`、`invalid-utf8`(0xFF のバイトを含む)、`bad-role`、`limit-out-of-range`:読めない入力。`expected.json` は `{"error":"…"}`。

- [ ] **Step 2: 突き合わせる**

  Run: `lake test && scripts/build-exe.sh && bun clients/bun/run-cases.ts build/bin/catdoc-argue cases`
  Expected: `0 failed` と `bun: N/N passed`。

- [ ] **Step 3: Commit**

  `test: 入力と出力の組を足し、Lean と Bun で突き合わせる`

### Task 9: 整合の保証のスクリプト、CI、README、GitHub への公開

**Files:**
- Create: `catdoc-argue/scripts/Axioms.lean`、`catdoc-argue/scripts/check-axioms.sh`、`catdoc-argue/scripts/CheckForbidden.lean`、`catdoc-argue/scripts/check-forbidden.sh`(`catdoc-verified/scripts/` から写し、bridge の分を除き、名前を置き換える)
- Create: `catdoc-argue/.github/workflows/ci.yml`、`catdoc-argue/README.md`

- [ ] **Step 1: `scripts/Axioms.lean` に定理を並べる**

  次の 17 個に `#print axioms` を書き、`check-axioms.sh` の `min` を 17 にする:`wellFormedErrors_eq_nil_iff`、`wellFormedErrors_sound`、`violates_not_wellFormed`、`mem_reachSet_iff`、`reached_iff`、`mem_ungrounded_iff`、`mem_circular_iff`、`mem_unanswered_iff`、`mem_conclusionOnly_iff`、`mem_unnecessaryPremises_iff`、`mem_chokepoints_iff`、`alternatives_sound`、`alternatives_complete`、`alternatives_nodup`、`run_eq_argueJson`、`argueJson_eq`、`runBytes_eq`。最後の3つの主張は、`catdoc-verified/scripts/Axioms.lean` と同じく `example` でもう一度書く。

- [ ] **Step 2: 検査を流す**

  Run: `lake build && scripts/check-axioms.sh && scripts/check-forbidden.sh`
  Expected: `OK: 17 theorems depend only on: propext Classical.choice Quot.sound` と、禁止する構文の検査の OK。

- [ ] **Step 3: 検査が落ちることを確かめる**

  `CatdocArgue/Verify/Reach.lean` に一時的に `sorry` を書いた定理を足し、`scripts/check-forbidden.sh` が落ちることを確かめてから戻す。`Main.lean` に余分な `IO.println` を一時的に足し、`scripts/check-forbidden.sh` の `Main` の検査が落ちることを確かめてから戻す。

- [ ] **Step 4: CI を書く**

  `catdoc-verified/.github/workflows/ci.yml` から、`lean`(`lake build`、`lake test`、`check-axioms.sh`、`check-forbidden.sh`)、`exe-macos`(build、`--commit` が `$GITHUB_SHA`、Bun で `cases/`)、`exe-linux`(`ubuntu-24.04` で直接 build し、同じく `--commit` と Bun で `cases/`)の3つの job を作る。

- [ ] **Step 5: README を書く**

  catdoc-verified の README と同じ節立てにする:証明した定理の表(Task 2 から Task 7 の定理と、それぞれが言っていること)、実装と証明の整合の保証(6点。6 は TS 版のテスト)、`catdoc-argue` の約束(呼び出し、入力と出力の形、誤りの文言の表)。

- [ ] **Step 6: Commit と公開**

  ```bash
  git add -A && git commit -m "ci: 公理と禁止する構文の検査、CI、README を足す"
  gh repo create yokoyamadonuts/catdoc-argue --public --license mit --source . --push
  ```
  `--license` が既存の LICENSE とぶつかる場合は外す。push 後、GitHub Actions の3つの job が通ることを `gh run watch` で確かめる。

---

## Part B:TS 版(category-doc-tool-argue)

### Task 10: submodule、子プロセスの呼び出し、版の確認

**Files:**
- Modify: `.gitmodules`(`vendor/catdoc-argue`、`https://github.com/yokoyamadonuts/catdoc-argue.git`)、`package.json`(`"build:argue": "cd vendor/catdoc-argue && scripts/build-exe.sh"`)
- Create: `src/infrastructure/native/runNative.ts`
- Modify: `src/infrastructure/verifier/catdocVerify.ts`(`communicate` と出力の読み取りを `runNative.ts` に移し、それを呼ぶ)
- Create: `src/infrastructure/argue/locate.ts`、`src/infrastructure/argue/types.ts`、`src/infrastructure/argue/runArgue.ts`
- Test: `tests/infrastructure/argue/locate.test.ts`、`tests/infrastructure/argue/runArgue.test.ts`、`tests/infrastructure/argue/version.test.ts`

**Interfaces:**
- Produces:

```ts
// src/infrastructure/native/runNative.ts
export type NativeOptions = { name: string; path: string; timeoutMs: number; errorClass: new (m: string) => Error };
export async function runNativeJson(input: Uint8Array, options: NativeOptions): Promise<object>;
  // 子プロセスに input を渡し、stdout の JSON オブジェクトを返す。異常終了、空、JSON でない、
  // {"error":...} はすべて errorClass で投げる。文言は今の catdocVerify.ts の文言の "catdoc-verify" を name に置き換えたもの

// src/infrastructure/argue/types.ts
export type ArgueFindings = { ungrounded: string[]; circular: string[]; unansweredObjections: string[];
                              conclusionOnlyReplies: string[]; reached: string[] };
export type ArgueReport = {
  errors: string[];
  paper: (ArgueFindings & { unnecessaryPremises: { conclusion: string; premise: string }[];
           chokepoints: { conclusion: string; claim: string }[] }) | null;
  withProposals: (ArgueFindings & { alternatives: { conclusion: string; tree: ArgueTree }[];
                   alternativesAtLimit: boolean }) | null;
};
export type ArgueTree = { claim: string } | { support: string; from: ArgueTree[] };
export class ArgueError extends Error {}

// src/infrastructure/argue/locate.ts
export function locateArgue(env?, platform?, arch?, root?): string;
  // $CATDOC_ARGUE_PATH、native/catdoc-argue-<platform>-<arch>、vendor/catdoc-argue/build/bin/catdoc-argue の順

// src/infrastructure/argue/runArgue.ts
export async function runArgue(argument: unknown, options?: { path?: string; timeoutMs?: number }): Promise<ArgueReport>;
  // JSON.stringify(argument) をそのまま渡す。タイムアウトの既定は $CATDOC_ARGUE_TIMEOUT_MS、なければ 10000
```

- [ ] **Step 1: submodule を足してビルドする**

  Run: `git submodule add https://github.com/yokoyamadonuts/catdoc-argue.git vendor/catdoc-argue && bun run build:argue`
  Expected: `vendor/catdoc-argue/build/bin/catdoc-argue` ができる。

- [ ] **Step 2: 失敗するテストを書く**

  - `locate.test.ts`:`tests/infrastructure/verifier/locate.test.ts` と同じ3つの順と、見つからないときの `ArgueError`(文言 `catdoc-argue is not available for <platform>-<arch>. Set CATDOC_ARGUE_PATH to a catdoc-argue executable.`)。
  - `version.test.ts`:`catdoc-argue --commit` が `git -C vendor/catdoc-argue rev-parse HEAD` と同じ。
  - `runArgue.test.ts`:`vendor/catdoc-argue/cases/seeded-gaps/input.json` を `runArgue` に渡した結果が、同じ組の `expected.json` を `JSON.parse` したものと `toEqual`。`"x"` を渡すと `ArgueError` で、文言が `catdoc-argue could not read the input:` で始まる。主張 60、支え 80、仮定 8 の論証をテストの中で作って渡し、2000 ミリ秒以内に返る(Review Focus 2)。

- [ ] **Step 3: 失敗を確かめる**

  Run: `bun test tests/infrastructure/argue`
  Expected: モジュールがなくて落ちる。

- [ ] **Step 4: `runNative.ts` を作り、`catdocVerify.ts` をそれに載せ替え、argue の3ファイルを書く**

- [ ] **Step 5: 新しいテストと、今の verifier のテストが通ることを確かめる**

  Run: `bun test tests/infrastructure && bun run typecheck && bun run lint`
  Expected: すべて pass。`tests/infrastructure/verifier/` のテストは1行も変えずに通る。

- [ ] **Step 6: Commit**

  `feat: catdoc-argue を submodule で取り込み、子プロセスとして呼ぶ`

### Task 11: CLI のコマンド `catdoc argue`

**Files:**
- Create: `src/application/cli/argue.ts`
- Modify: `src/index.ts`(`argue <file>` のコマンドを、`validate` の後ろに足す)
- Test: `tests/application/cli/argue.test.ts`

**Interfaces:**
- Consumes: Task 10 の `runArgue`、`ArgueReport`、`ArgueError`。
- Produces:`export async function argueFile(path: string): Promise<ArgueReport>`、`export function formatArgueReport(report: ArgueReport): string`

  終了コード:`errors` が空なら 0(抜け漏れが見つかっても 0)、`errors` があれば 1、読めない、実行できないなら 2(`validate` と同じ使い分け)。`--json` では `catdoc-argue` の出力をそのまま1行で書く。

- [ ] **Step 1: 失敗するテストを書く**

  `formatArgueReport` に `seeded-gaps` の報告を渡すと、次の見出しの行がこの順で出ることを確かめる:`根拠のない主張`、`論点先取`、`応答のない反論`、`結論だけを攻める応答`、`要らない前提`、`すべての経路が通る主張`、`提案を使う別の経路`。空の項目は `(なし)` と書く。`errors` のある報告では、各誤りを1行ずつ書き、ほかの見出しは出さない。

- [ ] **Step 2: 失敗を確かめる**

  Run: `bun test tests/application/cli/argue.test.ts`
  Expected: モジュールがなくて落ちる。

- [ ] **Step 3: `argue.ts` を書き、`src/index.ts` にコマンドを足す**

- [ ] **Step 4: 通ることと実際の出力を確かめる**

  Run: `bun test tests/application/cli/argue.test.ts && bun run src/index.ts argue vendor/catdoc-argue/cases/seeded-gaps/input.json; echo "exit=$?"`
  Expected: テストが pass し、7つの見出しが出て `exit=0`。

- [ ] **Step 5: Commit**

  `feat: catdoc argue で論証の構造を検査できるようにする`

### Task 12: MCP ツール `catdoc_argue_check`

**Files:**
- Create: `src/presentation/mcp/tools/argue.ts`
- Modify: `src/presentation/mcp/tools/index.ts`(`registerArgueTools` を足す)
- Test: `tests/presentation/mcp/tools/argue.test.ts`

**Interfaces:**
- Consumes: Task 10 の `runArgue`。
- Produces:`export function registerArgueTools(server: McpServer, context: ToolContext): void`。ツール名 `catdoc_argue_check`、引数 `{ argument: z.record(z.unknown()) }`。結果は `createToolResult(report)`、`ArgueError` などは `createErrorResult(message)`。

  ツールの説明文(英語。既存のツールに合わせる)に、次を書く:何をするか(哲学の論文の論証の構造を検査し、根拠のない主張、論点先取、応答のない反論、結論だけを攻める応答、要らない前提、すべての経路が通る主張、提案を使う別の経路を返す)。入力の形(上の「入力」と同じ欄と値)。論文に書かれた要素には `location` が要り、提案には `reason` が要ること。返るのは構造の検査で、推論の妥当性や前提の真偽は見ないこと。

- [ ] **Step 1: 失敗するテストを書く**

  既存の MCP ツールのテストの書き方に合わせる。`seeded-gaps` の入力を渡すと、結果の本文が `expected.json` と同じ内容になる。`argument` に配列や文字列を渡すと、zod が弾くか、誤りの結果が返り、サーバーは次の呼び出しにも答える。`CATDOC_ARGUE_PATH` を存在しないパスにすると、誤りの結果の文言が `failed to start catdoc-argue at` を含む(Review Focus 5)。

- [ ] **Step 2: 失敗を確かめる**

  Run: `bun test tests/presentation/mcp/tools/argue.test.ts`
  Expected: モジュールがなくて落ちる。

- [ ] **Step 3: `argue.ts` を書き、`index.ts` に登録する**

- [ ] **Step 4: 通ることを確かめる**

  Run: `bun test && bun run typecheck && bun run lint`
  Expected: すべて pass。

- [ ] **Step 5: Commit**

  `feat: MCP ツール catdoc_argue_check を足す`

### Task 13: CI、配る実行ファイル、E2E、README

**Files:**
- Modify: `.github/workflows/ci.yml`(`build:verifier` の後ろに `build:argue` と `--commit` の確認。`native` の job で `catdoc-argue-<platform>` も作って upload。`package` の job の確認を4ファイルにする)
- Modify: `.github/workflows/mutation.yml`(`build:argue` を足す)
- Modify: `scripts/pack-native.ts`(`catdoc-verify` と `catdoc-argue` の両方を、それぞれの submodule の commit で確かめる)
- Modify: `e2e/package.e2e.ts`(インストールしたパッケージの `catdoc-mcp` で `catdoc_argue_check` を呼び、`seeded-gaps` の結果が返ることを確かめる)
- Modify: `README.md`(「論証の検査」の節:`catdoc argue`、`catdoc_argue_check`、`CATDOC_ARGUE_PATH`、`CATDOC_ARGUE_TIMEOUT_MS`、`catdoc-argue` の README への案内)

- [ ] **Step 1: `pack-native.ts` を直す**

  `PLATFORMS` はそのまま、実行ファイルの名前の列 `["catdoc-verify", "catdoc-argue"]` と、それぞれの submodule(`vendor/catdoc-verified`、`vendor/catdoc-argue`)の組で回す。どちらか1つでも欠けたら、今と同じく落とす。

- [ ] **Step 2: 手元で確かめる**

  Run: `art="$(mktemp -d)" && cp vendor/catdoc-verified/build/bin/catdoc-verify "$art/catdoc-verify-darwin-arm64" && cp vendor/catdoc-argue/build/bin/catdoc-argue "$art/catdoc-argue-darwin-arm64" && bun scripts/pack-native.ts "$art" --allow-partial`
  Expected: 2つが `native/` に入り、どちらの `--commit` も submodule と一致したと出る。終わったら `native/` を元に戻す(`git status` で `native/` に変更が残らない)。

- [ ] **Step 3: CI と E2E と README を直す**

- [ ] **Step 4: 全体を確かめる**

  Run: `bun run ci`
  Expected: pass。

- [ ] **Step 5: Commit**

  `ci: catdoc-argue をビルドし、パッケージに入れ、E2E で呼ぶ`

  このブランチの push と PR は、ユーザーに聞いてから行う。
