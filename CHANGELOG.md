# 変更履歴

## 0.2.0

検証を、Lean で正しさを証明した検証器 `catdoc-verify`([catdoc-verified](https://github.com/yokoyamadonuts/catdoc-verified)。`vendor/catdoc-verified/` の submodule)に置き換えた。互換を壊す変更がある。

### 互換を壊す変更

- **検証の結果の形**: `{categories, functors, naturalTransformations, valid}` の `VerificationReport` になった。項目は `{errors, id, name, valid, warnings}`。`warnings` はいつも空。`isValid`、`summary`、`timestamp`、`categoriesChecked` などはなくなった。
- **誤りの文言**: 検証器が決める。接頭辞 `[<id>] ` は付かない。警告(合成の閉包、空のカテゴリなど)はなくなり、合成の抜けは誤りになった。
- **`catdoc validate`**: 項目ごとに ✓ / ✗ を表示する。終了コードは 0(すべて valid)、1(誤りがある)、2(検証できなかった。知らないオプションなど使い方の誤りも含む)。`--json` を足し、効いていなかった `--categories`、`--functors`、`--natural-transformations` は消した。
- **`POST /api/validate`**: `VerificationReport` を 200 で返す。検証ができなければ 500 で `{"error": ...}`。
- **MCP の道具**: `catdoc_validate` は `VerificationReport`(`categoryId` があればその項目)を返す。`catdoc_validate_category`、`catdoc_validate_functor`、`catdoc_validate_natural_transformation` はその項目 `VerificationEntry` を返す。静的な説明文の `validations` はなくなった。
- **恒等射の印と合成の表が要る**: 恒等射には射に `identity: true` を書く。合成は `compositions`(`first`、`then`、`result`)に書く。書かなければ、`missingIdentity` や `Missing composition` の誤りになる。`catdoc init` のひな形と `examples/` は、これに合わせて直した。

### 追加

- 実行ファイル `catdoc-verify` を npm パッケージの `native/` に入れる(macOS arm64 と Linux x64)。ほかの環境では、環境変数 `CATDOC_VERIFY_PATH` で指す。待つ時間は `CATDOC_VERIFY_TIMEOUT_MS`(既定 10000)。
- GitHub Actions の CI(`test`、`native`、`package`)。実行ファイルの `--commit` が submodule の commit と合うことを確かめる。
- `package` job が、両方の実行ファイルを入れた公開用の `.tgz` を成果物 `npm-package` として残す。公開は `npm publish <tgz>` で行う。ディレクトリからの `npm publish` は、`prepublishOnly`(`bun scripts/pack-native.ts --check`)が、`native/` に両方の実行ファイルがモード 755 でなければ止める。
- `package.json` に `engines`(Bun 1.3 以上)。

### 変更

- `catdoc --version` は `package.json` の版を表示する。

## 0.1.0

最初の版。
