# CatDoc - Category Theory Documentation Tool

CatDocは、圏論（Category Theory）の概念を使ってドキュメントを整理・ナビゲートするためのCLIツールです。

## 特徴

- **圏論ベースの構造化**: オブジェクト（ドキュメント）、射（関係）、カテゴリ、関手、自然変換を使ってドキュメントを整理
- **Markdownインポート**: YAMLフロントマター付きのMarkdownファイルをオブジェクトとしてインポート
- **パス探索**: オブジェクト間の変換パスを探索
- **証明つきの検証**: 圏論の公理（恒等射、合成、結合法則など）を、Lean で正しさを証明した検証器 `catdoc-verify` で検証
- **REST API**: Webダッシュボード用のAPIサーバー
- **グラフ可視化**: カテゴリ構造をノードとエッジで可視化
- **MCPサーバー**: AI assistants（Claude, Cursor等）からの利用をサポート

## 圏論の概念とドキュメント管理の対応関係

CatDocは圏論（Category Theory）の数学的構造をドキュメント管理に応用しています。

| 圏論の概念 | ドキュメント管理での意味 | 具体例 |
|-----------|------------------------|-------|
| **オブジェクト (Object)** | ドキュメント、仕様書、設計書などの個々の成果物 | `requirements.md`, `api-spec.yaml`, `architecture.md` |
| **射 (Morphism)** | ドキュメント間の関係・変換・依存関係 | 「要件→設計」「設計→実装」「仕様→テスト」 |
| **カテゴリ (Category)** | 関連するドキュメントのグループ（ドメイン領域） | 「要件定義」「アーキテクチャ」「テスト」 |
| **関手 (Functor)** | カテゴリ間の構造を保つマッピング | 「要件カテゴリ→テストカテゴリ」の追跡可能性 |
| **自然変換 (Natural Transformation)** | 関手間の一貫した変換規則 | 異なるバージョン間のマッピングの整合性 |

### なぜ圏論を使うのか

1. **構造の明示化**: ドキュメント間の関係を数学的に厳密に定義できる
2. **整合性の検証**: 圏論の公理に基づいて構造の一貫性を自動検証できる
3. **追跡可能性**: 関手を使って異なるドメイン間の対応関係を表現できる
4. **合成可能性**: 射の合成により、間接的な関係（A→B→C）を導出できる

### 実用例：トレーサビリティマトリクス

```
要件カテゴリ           設計カテゴリ           テストカテゴリ
┌─────────┐          ┌─────────┐          ┌─────────┐
│ REQ-001 │─────────▶│ DES-001 │─────────▶│ TST-001 │
│ REQ-002 │─────────▶│ DES-002 │─────────▶│ TST-002 │
│ REQ-003 │─────┬───▶│ DES-003 │─────────▶│ TST-003 │
└─────────┘     │    └─────────┘          └─────────┘
                │         ↓
                │    ┌─────────┐
                └───▶│ DES-004 │
                     └─────────┘

関手 F: 要件→設計    関手 G: 設計→テスト
```

このような追跡関係を圏論的に表現することで：
- 未カバーの要件（射がないオブジェクト）を検出
- 循環依存や孤立したドキュメントを発見
- カテゴリ間のマッピングの完全性を検証

## インストール

```bash
# リポジトリをクローン(検証器 catdoc-verified と catdoc-argue は submodule)
git clone --recurse-submodules https://github.com/your-username/category-doc-tool.git
cd category-doc-tool
# すでにクローンしてあるなら: git submodule update --init

# 検証器 catdoc-verify と、論証の検査器 catdoc-argue をビルド(Lean 4 の elan が要る)
bun run build:verifier
bun run build:argue

# 依存関係をインストール
bun install

# CLIをビルド
bun run build
```

npm から入れる場合(`bunx @mayyya/catdoc-mcp` など)は、実行ファイルがパッケージに入っているので、ビルドは要りません(Bun 1.3 以上)。

## クイックスタート

### 1. プロジェクトの初期化

```bash
catdoc init
```

これにより `.catdoc/` ディレクトリが作成され、以下のファイルが生成されます：
- `category.yaml` - カテゴリ構造の定義
- `config.yaml` - プロジェクト設定
- `docs/example.md` - サンプルドキュメント

### 2. ドキュメントのインポート

```bash
# 単一ファイルをインポート
catdoc import docs/my-document.md

# 複数ファイルをインポート
catdoc import docs/*.md

# ドメインを指定してインポート
catdoc import docs/math/*.md --domain mathematics
```

### 3. カテゴリ構造の検証

```bash
catdoc validate          # 項目ごとに ✓ / ✗ を表示
catdoc validate --json   # 検証器の結果を JSON のまま表示
```

検証の規則を決めるのは、証明つきの検証器 `catdoc-verify`(Lean 4 で書いた [catdoc-verified](https://github.com/yokoyamadonuts/catdoc-verified)。`vendor/catdoc-verified/` に submodule として取り込んでいます)です。
カテゴリ、関手、自然変換が圏論の法則を満たすかどうか(恒等射、合成の表、結合律、単位律、関手の保存、自然性など)の判定と、誤りの文言は、すべて `catdoc-verify` が決めます。
検証器が「正しい」と言えばデータは本当に法則を満たし、検証器が出した誤りは本当の法則の破れである、ということは Lean で証明してあります。
CatDoc 側は、YAML を検証器の入力に直して結果を受け取るだけで、判定を足したり、文言を書き換えたり、項目を並べ替えたり落としたりしません。
誤りの一覧(文言の表)は `vendor/catdoc-verified/README.md` の「誤りの文言」を見てください。

#### 恒等射の印と合成の表

検証器は、恒等射と合成を YAML に書いてあるとおりに読みます。補ったり、推測したりはしません。

- 各オブジェクトの恒等射には、射に `identity: true` を書きます(射の `id` は何でもかまいません)。恒等射がないオブジェクトは誤りになります。
- 射の合成は、カテゴリの `compositions` に1行ずつ書きます。`first` を先に、`then` をあとに通ったときの合成が `result` です(`then∘first = result`)。恒等射との合成を除き、合成できる射の組は、すべて表に書く必要があります。書き忘れは `Missing composition` の誤りになります。

```yaml
categories:
  - id: docs
    name: Docs
    objects:
      - { id: req, title: Requirements, domain: docs }
      - { id: design, title: Design, domain: docs }
      - { id: impl, title: Implementation, domain: docs }
    morphisms:
      - { id: id-req, name: id, source: req, target: req, identity: true }
      - { id: id-design, name: id, source: design, target: design, identity: true }
      - { id: id-impl, name: id, source: impl, target: impl, identity: true }
      - { id: req-to-design, name: refines, source: req, target: design }
      - { id: design-to-impl, name: implements, source: design, target: impl }
      - { id: req-to-impl, name: traces, source: req, target: impl }
    compositions:
      - { first: req-to-design, then: design-to-impl, result: req-to-impl }
```

`identity` を書かない古い YAML も読み込めますが、検証では「恒等射がない」誤りになります。`identity` に真偽値以外を書くと、読み込みの誤りです。

#### CLI の出力と終了コード

上の YAML は正しいので、`catdoc validate` は次のように表示し、終了コード 0 で終わります。

```
Categories (1)
  ✓ docs
Functors (0)
Natural transformations (0)

✓ All 1 items are valid
```

上の YAML から `compositions` の2行(`compositions:` とその下の行)を消すと、合成 `design-to-impl∘req-to-design` が表にないので、次のように表示し、終了コード 1 で終わります。

```
Categories (1)
  ✗ docs
      Missing composition: design-to-impl∘req-to-design (req → impl)
Functors (0)
Natural transformations (0)

✗ 1 error in 1 of 1 items
```

`--json` では、`catdoc-verify` の結果をそのまま1行で書きます(下の「検証結果の形」)。

| 終了コード | 意味 |
|-----------|------|
| `0` | すべての項目が valid |
| `1` | どれかの項目に誤りがある |
| `2` | 検証できなかった(使い方の誤り(`--categories` など知らないオプション)、読めない YAML、実行ファイルが見つからない・異常終了・タイムアウトなど)。理由は標準エラー出力に出る |

#### 検証結果の形(`VerificationReport`)

```json
{
  "categories": [
    { "errors": ["Missing composition: ..."], "id": "docs", "name": "Docs", "valid": false, "warnings": [] }
  ],
  "functors": [],
  "naturalTransformations": [],
  "valid": false
}
```

- 項目(カテゴリ、関手、自然変換)は入力の順に並び、`{errors, id, name, valid, warnings}` を持ちます。`errors` が空のとき `valid` は `true` です。`warnings` はいつも空の配列です(警告はなくなりました)。
- 最上位の `valid` は、すべての項目が valid のときだけ `true` です。
- 以前の `isValid`、`summary`、`timestamp`、`categoriesChecked` などはありません。

#### 検証器 `catdoc-verify` の場所と対応する環境

実行ファイルは npm パッケージの `native/` に入っています。対応する環境は **macOS arm64**(`darwin-arm64`)と **Linux x64**(`linux-x64`)だけです。
Linux では glibc 2.36 以上が必要です(musl の環境、Alpine などでは動きません)。ほかの環境(Windows、Linux arm64、macOS x64)では、実行ファイルを自分で用意して `CATDOC_VERIFY_PATH` で指すまで、検証は「`catdoc-verify` is not available for ...」という誤りで止まります。

実行ファイルを探す順:

1. 環境変数 `CATDOC_VERIFY_PATH`
2. パッケージの `native/catdoc-verify-<platform>-<arch>`
3. `vendor/catdoc-verified/build/bin/catdoc-verify`(開発用)

| 変数名 | 説明 | デフォルト |
|-------|------|----------|
| `CATDOC_VERIFY_PATH` | 使う `catdoc-verify` の実行ファイルのパス | (上の順で探す) |
| `CATDOC_VERIFY_TIMEOUT_MS` | 検証器を待つ時間(ミリ秒)。超えると検証の失敗として止める | `10000` |

### 論証の検査(`catdoc argue`)

資料(論文、設計資料、議事録、議論のログなど)の論証を、主張、支え、反論、応答の JSON に起こすと、論理の構造と論証の抜け漏れを返し、支えに付けた様相述語論理の導出を検査します。判定は、Lean 4 で正しさを証明した検査器 [`catdoc-argue`](https://github.com/yokoyamadonuts/catdoc-argue)(submodule `vendor/catdoc-argue`)が行い、CLI と MCP はその結果を変えずに返します。
前提が真かどうかは判定しません。導出の検査に通らなかった支えについても、言うのは「この導出は検査を通らなかった」と、どの段で何が足りないかだけです。

```bash
catdoc argue argument.json          # 項目ごとに表示
catdoc argue argument.json --json   # catdoc-argue の報告を JSON のまま表示
catdoc argue --schemes              # 論証の型(帰謬法、比較による選択など)の一覧を表示(--json で JSON のまま)
```

返すもの(資料に書かれたものだけで計算した結果と、AI の提案を含めた結果を分けて返します):

- 根拠のない主張(資料が論じる側の主張で、前提でも仮定でもなく、どの支えの結論でもないもの)
- 論点先取(支えをたどって自分自身に戻る主張)
- 応答のない反論と、反論の結論だけを攻める応答
- 資料の結論ごとの経路(届くか。届かなければ道をふさいでいる主張。経路が1本なら、すべての経路が通る主張を並べずに1行で書きます)
- 要らない前提(結論に関わる前提のうち、除いても結論に届くもの)と、資料の結論へのすべての経路が通る主張
- どこにも使われない主張(論じる側の前提と中間の主張のうち、どの結論にも、反論と応答が使うどの主張にも関わらないもの)
- 提案を使う別の経路(提案した支えを1つ以上使って結論に届く支えの木)
- 論証の型との照らし合わせ(論証に `schemeMatches` があるとき)
- 導出の検査(支えに `derivation` があるとき。支えごとに、検査済み、通らなかった、導出なしのどれか)

論証の型は、帰謬法、場合分け、反例による反駁、因果の主張、最善の説明への推論、類推、比較による選択(設計資料の ADR の形)の7つです。型は役割(帰謬法なら「仮定」「矛盾」「仮定の否定」)と、役割どうしの射(「仮定から矛盾を導く」など)からなります。
`schemeMatches` で、型の役割を資料の主張に、型の射を資料の支えの木に対応させると(一部だけでよい)、対応が型の条件を満たすかと、型のうち資料に無い役割と射(`missingRoles`、`missingArrows`)を返します。たとえば、評価の基準を書いていない ADR を比較による選択の型に照らし合わせると、役割 `criteria` と射 `evaluate` が欠けていると返ります。言うのは型のどこが欠けているかだけで、資料の主張が正しいかは言いません。

導出の検査では、主張に式(`formula`。`(box (P a))` のような S 式)を書き、支えにラベル付き自然演繹の導出(`derivation`)を付けます。体系は `system` で K、T、S4、S5 から選び、既定は S5 です。量化の定義域は世界によらず一定です。
導出が検査を通った支えは「検査済み」で、選んだ体系のすべての Kripke モデルで、前提が成り立てば結論も成り立ちます(Lean で証明した `support_checked_sound`)。導出が支えに書かれていない前提を使っていれば、その式を書かれていない前提の候補(`missingPremises`)として返します。
たとえば Plantinga の様相的存在論的論証(「神が必然的に存在することは可能である、ゆえに神は存在する」)の導出は、S5 では検査済みになり、S4 では対称律(`sym`)の段で通りません。

入力の形、出力の形、誤りの文言の一覧、証明した定理は、`catdoc-argue` の README にあります。資料に書かれた主張と支えには原文の位置(`origin: {"kind": "document", "location": "§2 ¶3"}`)が、AI が補ったものには理由(`{"kind": "proposed", "reason": "…"}`)が要ります。主張の立場は、資料が論じる側(`"side": "proponent"`)か、反対する側(`"opponent"`)です。議事録の発言者などの名前は `speaker` に書けます(検査には使いません)。

終了コードは、入力の誤り(`errors`)がなければ 0(抜け漏れが見つかっても 0)、入力の誤りがあれば 1、ファイルが読めないか検査そのものができなければ 2 です。

実行ファイルを探す順と対応する環境は `catdoc-verify` と同じです(`CATDOC_ARGUE_PATH`、パッケージの `native/catdoc-argue-<platform>-<arch>`、`vendor/catdoc-argue/build/bin/catdoc-argue` の順)。

| 変数名 | 説明 | デフォルト |
|-------|------|----------|
| `CATDOC_ARGUE_PATH` | 使う `catdoc-argue` の実行ファイルのパス | (上の順で探す) |
| `CATDOC_ARGUE_TIMEOUT_MS` | 検査器を待つ時間(ミリ秒)。超えると検査の失敗として止める | `10000` |

### 4. オブジェクトの一覧表示

```bash
# すべてのオブジェクトを表示
catdoc list objects

# ドメインでフィルタ
catdoc list objects --domain mathematics

# JSON形式で出力
catdoc list objects --format json
```

### 5. オブジェクトの詳細表示

```bash
catdoc show object <object-id>
catdoc show category <category-id>
catdoc show functor <functor-id>
```

### 6. 検索

```bash
# キーワードで検索
catdoc search "category theory"

# ドメインでフィルタして検索
catdoc search "functor" --domain mathematics
```

### 7. パス探索

```bash
# オブジェクト間のパスを探索
catdoc trace <source-id> <target-id>

# カテゴリへのパスを探索
catdoc trace <source-id> <target-category> --category
```

### 8. ダッシュボードの起動

```bash
# デフォルトポート(3000)で起動
catdoc dashboard

# カスタムポートで起動
catdoc dashboard --port 8080
```

## category.yaml の構造

```yaml
categories:
  - id: math
    name: Mathematics
    objects:
      - id: set-theory
        title: Set Theory
        domain: mathematics
        metadata:
          author: John Doe
      - id: group-theory
        title: Group Theory
        domain: mathematics
    morphisms:
      - id: set-to-group
        name: structure
        source: set-theory
        target: group-theory
      - id: id-set-theory
        name: id
        source: set-theory
        target: set-theory
        identity: true
      - id: id-group-theory
        name: id
        source: group-theory
        target: group-theory
        identity: true
    compositions: []   # 合成できる組が増えたら、first / then / result を書く

functors:
  - id: F
    name: Forgetful Functor
    sourceCategory: algebra
    targetCategory: sets
    objectMapping:
      group: underlying-set
    morphismMapping:
      homomorphism: function

naturalTransformations:
  - id: eta
    name: Unit
    sourceFunctor: Id
    targetFunctor: F
    components:
      object-a: morphism-1
```

## ドキュメント形式

CatDocはYAMLフロントマター付きのMarkdownファイルをサポートしています：

```markdown
---
id: my-document
title: My Document Title
domain: my-domain
author: Author Name
tags:
  - tag1
  - tag2
---

# My Document Title

Document content here...

## References

- Related object: @other-object-id
- Related morphism: #morphism-id
```

## API エンドポイント

ダッシュボードサーバーは以下のREST APIを提供します：

| メソッド | エンドポイント | 説明 |
|---------|---------------|------|
| GET | `/api/health` | ヘルスチェック |
| GET | `/api/objects` | オブジェクト一覧 |
| GET | `/api/objects/:id` | オブジェクト詳細 |
| GET | `/api/morphisms` | 射の一覧 |
| GET | `/api/morphisms/:id` | 射の詳細 |
| GET | `/api/categories` | カテゴリ一覧 |
| GET | `/api/categories/:id` | カテゴリ詳細 |
| GET | `/api/functors` | 関手一覧 |
| GET | `/api/functors/:id` | 関手詳細 |
| GET | `/api/natural-transformations` | 自然変換一覧 |
| GET | `/api/graph` | グラフデータ（可視化用） |
| POST | `/api/validate` | 構造の検証(`VerificationReport` を返す) |
| POST | `/api/trace` | パス探索 |

`POST /api/validate` は、検証の結果 `VerificationReport`(上の「検証結果の形」)をステータス 200 で返します。誤りのある項目があっても 200 です(`valid` で見分けます)。検証そのものができなかったとき(実行ファイルがない、異常終了、タイムアウト)は、ステータス 500 で `{"error": "<理由>"}` を返します。

## MCPサーバー

CatDocはModel Context Protocol (MCP)サーバーとして動作し、AI assistants（Claude Desktop, Cursor等）から直接利用できます。

### MCPサーバーの起動

```bash
# CLIから起動
catdoc mcp

# ダッシュボードと同時起動
catdoc mcp --dashboard --port 3000
```

### Claude Desktopでの設定

`~/Library/Application Support/Claude/claude_desktop_config.json` に以下を追加：

```json
{
  "mcpServers": {
    "catdoc": {
      "command": "bunx",
      "args": ["@mayyya/catdoc-mcp"],
      "env": {
        "CATDOC_PROJECT_PATH": "/path/to/your/project"
      }
    }
  }
}
```

### 利用可能なMCPツール

| ツール名 | 説明 |
|---------|------|
| `catdoc_init` | プロジェクト初期化 |
| `catdoc_list_categories` | カテゴリ一覧取得 |
| `catdoc_show_category` | カテゴリ詳細表示 |
| `catdoc_list_objects` | オブジェクト一覧取得 |
| `catdoc_show_object` | オブジェクト詳細表示 |
| `catdoc_import_document` | ドキュメントインポート |
| `catdoc_list_morphisms` | 射一覧取得 |
| `catdoc_show_morphism` | 射詳細表示 |
| `catdoc_validate` | 全体検証。`VerificationReport` を返す。`categoryId` を渡すと、そのカテゴリの項目だけ返す |
| `catdoc_validate_category` | カテゴリの項目(`VerificationEntry`)を返す |
| `catdoc_validate_functor` | 関手の項目を返す |
| `catdoc_validate_natural_transformation` | 自然変換の項目を返す |
| `catdoc_trace` | パス探索 |
| `catdoc_search` | キーワード検索 |
| `catdoc_list_functors` | 関手一覧取得 |
| `catdoc_show_functor` | 関手詳細表示 |
| `catdoc_list_natural_transformations` | 自然変換一覧取得 |
| `catdoc_show_natural_transformation` | 自然変換詳細表示 |
| `catdoc_get_graph` | グラフデータ取得 |
| `catdoc_argue_check` | 論証の構造の検査、論証の型との照らし合わせ、支えの導出の検査。引数 `argument` に論証の JSON を渡すと、`catdoc-argue` の報告をそのまま返す(上の「論証の検査」) |
| `catdoc_argue_schemes` | 論証の型の一覧(引数なし)。`catdoc-argue` の型の一覧をそのまま返す |

`catdoc_argue_check` は、論証が読めないか検査そのものができなければ、その理由を `isError` の結果で返します。入力の形の決まりに反する論証(ID の重複、資料の支えが提案の主張を使うなど)は、報告の `errors` として返ります。

検証の道具は、どれも `catdoc-verify` の結果(またはその1項目 `{errors, id, name, valid, warnings}`)をそのまま JSON で返します。指した ID の項目がなければ「見つからない」誤り、検証そのものができなければ、その理由を `isError` の結果で返します。

### 環境変数

| 変数名 | 説明 | デフォルト |
|-------|------|----------|
| `CATDOC_PROJECT_PATH` | プロジェクトルートパス | カレントディレクトリ |
| `CATDOC_DASHBOARD` | ダッシュボード起動 (`true`/`false`) | `false` |
| `CATDOC_DASHBOARD_PORT` | ダッシュボードポート | `3000` |
| `CATDOC_VERIFY_PATH` | `catdoc-verify` のパス(上の「検証器の場所」) | `native/` か `vendor/` |
| `CATDOC_VERIFY_TIMEOUT_MS` | 検証器を待つ時間(ミリ秒) | `10000` |
| `CATDOC_ARGUE_PATH` | `catdoc-argue` のパス(上の「論証の検査」) | `native/` か `vendor/` |
| `CATDOC_ARGUE_TIMEOUT_MS` | 論証の検査器を待つ時間(ミリ秒) | `10000` |

## プロジェクト構造

```
src/
├── domain/           # ドメイン層
│   ├── entities/     # エンティティ（Object, Morphism, Category等）
│   ├── services/     # ドメインサービス
│   └── interfaces/   # リポジトリインターフェース
├── infrastructure/   # インフラ層
│   ├── database/     # データベース接続（Neo4j, Turso）
│   ├── parsers/      # パーサー（YAML, Markdown）
│   └── verifier/     # catdoc-verify の探索と呼び出し
├── application/      # アプリケーション層
│   ├── cli/          # CLIコマンド
│   └── api/          # REST API
└── index.ts          # エントリポイント
```

## 開発

```bash
# 開発モードで実行
bun run dev

# lint、型チェック、テスト(CI が走らせるのと同じ)
bun run ci

# 検証器のビルド(vendor/catdoc-verified)
bun run build:verifier

# ビルド
bun run build
```

### テストの種類

| 種類 | 何を確かめるか | コマンド | CI |
| --- | --- | --- | --- |
| 単体・結合 | 各部品と、CLI・REST API・MCP を通した検証の結果 | `bun test` | 毎回(`bun run ci` に入っている) |
| PBT | 乱数で作った入力に対して、いつも成り立つはずの性質(下記) | `bun run test:pbt` | 毎回(`bun test` に入っている) |
| ミューテーション | コードをわざと壊しても、テストが落ちるか。検証の経路と、経路探索・追跡の2つを対象にする | `bun run test:mutation`(検証)、`bun run test:mutation:trace`(経路・追跡) | 週に1回と手動(同じ job で続けて走る) |
| E2E | `npm pack` で作ったパッケージを入れ、`catdoc` と `catdoc-mcp` が動くか | `bun run test:e2e` | `package` job(Linux x64) |

`catdoc-verify` と `catdoc-argue` を呼ぶテストが多いため、先に `bun run build:verifier` と `bun run build:argue` が要ります。
`bun run ci` に入るのは lint、型チェック、`bun test` までで、E2E(ファイル名に `.test` が付かない)とミューテーションは入りません。

- **PBT**(fast-check): YAML から検証器への入力への変換、`catdoc-verify` が返す報告の形、`formatReport`、検証器の探索(`locate`)の性質に加えて、経路探索と追跡の性質を確かめます。乱数の種は環境変数 `FC_SEED` で決められ、なければ既定値 20261130 です。失敗すると種と経路が表示され、`FC_SEED=<種> bun run test:pbt` で再現できます。
  経路と追跡のテストは、実装を呼ばずに別の方法で答えを作る「オラクル」(`tests/support/pathOracles.ts`)と結果を比べます。
  - `findPath`(`TraversalService.property.test.ts`): 最短の長さが、素朴な幅優先探索で求めた距離と同じで、返った射が本当に端から端までつながっていること。届かない対では空が返ること。
  - `findAllPaths`(同上): 返る経路の集まりが、深さの上限までの単純経路をすべて数え上げた結果と同じで、重複がなく、短い順に並ぶこと。
  - `findDomainPath`(`findDomainPath.property.test.ts`): 関手の対応を(カテゴリ, 対象)の組で幅優先にたどった結果と、返る経路の集まりと段数が同じであること。自然変換は1段だけの経路になること。
  - `tracePath`(`trace.property.test.ts`): 1つのカテゴリの中で、最短の長さがオラクルの最短距離(幅優先)と、経路の集まりが単純経路の数え上げと同じであること。始点と終点が同じときは、最初の自己ループか空の経路になること。
  - `traceDomainPath`(同上): 関手の対応を順に当てはめて求めた答えと、追跡の結果が同じであること。
  - 生成器(`tests/support/graphArbitraries.ts`)は、閉路、自己ループ、届かない対象、平行な射、存在しない id を指す射を出します。出す割合も確かめていて、閉路は約 37%、平行な射も約 37%、自己ループは約 68%、届く対は約 30% です。
- **ミューテーション**(Stryker): 2つの対象があります。結果は `reports/` の下の HTML に出ます。Node.js 22 以上が要ります。
  - 検証の経路: `src/infrastructure/verifier/`、`validate` のCLI・API・MCP、`YamlParser.ts` のスキーマ(射・合成・カテゴリ)と `parseContent` の変異を作り、テストが落ちるかを見ます。設定は `stryker.config.mjs` で、結果は `reports/mutation/mutation.html` です。直近(2026-11-30)の点数は 96.05%(253 個の変異)で、94% を下回ると失敗します(`thresholds.break`)。1回に8コアの Mac で約 7 分かかります。
  - 経路探索と追跡: `TraversalService.ts`、`cli/trace.ts`、`mcp/tools/trace.ts` が対象です。設定は `stryker.trace.config.mjs`、コマンドは `bun run test:mutation:trace`、結果は `reports/mutation-trace/mutation.html` です。310 個の変異を作ります。PBT を足す前の点数は 57.42% で、PBT と `catdoc_trace` のテスト(`tests/presentation/mcp/trace.test.ts`)を足して 93.23% になりました。残る 21 個は、挙動が変わらない変異です。90% を下回ると失敗します。1回に8コアの Mac で約 6 分かかります。
  CI(`.github/workflows/mutation.yml`)では、月曜 3:00 JST と、Actions の画面から手で走らせるときだけ動きます。同じ job で、検証の経路の次に経路探索と追跡が走ります。検証の経路の点数が閾値を下回っても、経路探索と追跡は走ります。job の時間切れは 45 分です。
- **E2E**(`e2e/package.e2e.ts`): 作った `.tgz`(`CATDOC_E2E_TARBALL`、なければその場で `npm pack`)を一時ディレクトリに `bun add` し、入れた `catdoc` と `catdoc-mcp` を子プロセスとして動かします。リポジトリの `src/` は呼びません。依存を npm から取るため、ネットワークが要ります。
  手元で走らせる前に、`native/catdoc-verify-<platform>-<arch>` と `native/catdoc-argue-<platform>-<arch>`(このマシンの `process.platform`-`process.arch`)が要ります。`native/` は git に入っておらず、`bun run build:verifier` と `bun run build:argue` では埋まりません。ないと、パッケージに検証器が入らず、ほとんどのテストが落ちます(E2E は初めにそう知らせて止まります)。次で用意します(Apple Silicon の Mac の例。Linux x64 なら `darwin-arm64` を `linux-x64` に)。

  ```sh
  bun run build:verifier && bun run build:argue
  mkdir -p /tmp/catdoc-bin
  cp vendor/catdoc-verified/build/bin/catdoc-verify /tmp/catdoc-bin/catdoc-verify-darwin-arm64
  cp vendor/catdoc-argue/build/bin/catdoc-argue /tmp/catdoc-bin/catdoc-argue-darwin-arm64
  bun scripts/pack-native.ts /tmp/catdoc-bin --allow-partial
  ```

### リリース(npm への公開)

公開するパッケージには、`native/` に4つの実行ファイル `catdoc-verify-darwin-arm64`、`catdoc-verify-linux-x64`、`catdoc-argue-darwin-arm64`、`catdoc-argue-linux-x64` が要ります。
欠けたパッケージを公開すると、その環境では検証や論証の検査が「`catdoc-verify` is not available for ...」(または `catdoc-argue`)で止まります。
公開はメンテナが手で行います。CI は公開しません。

1. CI(`.github/workflows/ci.yml`)の `package` job が作った成果物 `npm-package` を、GitHub Actions の実行結果の画面から落とし、中の `.tgz` を取り出します。この `.tgz` は、4つの実行ファイル(`catdoc-verify` と `catdoc-argue` の、それぞれ `darwin-arm64` と `linux-x64`)が入り、モード 755 であることを CI が確かめたものです。
2. `npm publish <取り出した .tgz>` で公開します。

手元のディレクトリから公開する場合は、CI の `native` job の成果物(4つの実行ファイル)を1つのディレクトリに置き、`bun scripts/pack-native.ts <そのディレクトリ>` で `native/` に入れてから `npm publish` します。
`package.json` の `prepublishOnly`(`bun scripts/pack-native.ts --check`)が、`native/` に4つの実行ファイルがモード 755 でなければ、ディレクトリからの `npm publish` を止めます(`.tgz` を渡す公開では `prepublishOnly` は走りません)。

## ライセンス

MIT License
