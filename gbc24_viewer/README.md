# GBC24 Viewer（ブラウザ版）

GBC24 の入力を、ブラウザで表示するビューアーです。PC 版（Viewer/Source）を、WebHID を使うページに移したものです。

- 公開先：https://kushima8.github.io/gbc24_viewer/
- 対応：PC（Windows・Mac・Linux・Chromebook）の Chrome と Edge（WebHID が使えるブラウザ）
- 小窓（Document Picture-in-Picture）：Chrome・Edge 116 以降。常に手前に出る窓で表示します

## できること

- GBC24 の入力をそのまま表示（PC 版と同じ絵。実際の配置・縦・横）
- PC 版（EXE）と同じ作りの UI：ヘッダー・右クリックメニュー（タッチは長押し、または「⋮」）・キーの吹き出し・タブの設定
- 別名称（セットごと）・キーごとに隠す・レイヤーの名前
- 割り当てで探す（Ctrl+F）・よく押すキーの集計・過去のマッピング
- 早見表の書き出し（PNG／印刷して PDF）
- 小窓（EXE の配信モードに当たる）と、小窓の入力の履歴・グリーンバック
- 色・情報欄の項目・ダイヤルの表示（針・回数・向き）・2 台以上のときの切り替え
- 設定の書き出し・読み込み（PC 版と同じ .gbc24viewer。過去のマッピングと集計も入れられる）・読み込む前に戻す
- 診断情報のコピー（うまく動かないときに知らせる用）
- デモ表示（GBC24 をつながずに見た目を確かめる）

ブラウザでは作れないもの（透過・クリックを通す・トレイ・ホットキー・OBS ブラウザソース）と、ページでは要らないもの（拡大率）は入れていません。

## 公開のしかた（kushima8.github.io）

1. この `gbc24_viewer` フォルダーを、kushima8.github.io リポジトリの一番上に置きます（`gbc24_viewer/index.html` になるように。`index.html`・`gbc24_3d_viewer.html` と同じ所）。
2. push します。Pages の設定は今のままで変えません。
3. 数分で上の URL から開けます。

ビルドの道具は要りません。ファイルを差し替えて push すれば、そのまま更新されます。

## 新しい版を出すとき

- `js/hub.js` の `APP_VERSION` と、`sw.js` の `VERSION` を変えます（`sw.js` の `VERSION` を変えないと、オフライン用に取っておいた古い部品が残ることがあります）。

## 中身

| ファイル | 役目 |
|---|---|
| `index.html`・`style.css` | ページ |
| `js/app.js` | ヘッダー・設定・キーの詳しい情報・小窓 |
| `js/comm.js`・`js/hid.js`・`js/ticker.js` | GBC24 とのやり取り（Raw HID、Usage Page 0xFF60） |
| `js/view.js`・`js/txt.js` | 本体の絵 |
| `js/proto.js`・`js/model.js`・`js/labels.js`・`js/keynames.js`・`js/geom.js` | 取り決め・データ・キーの表示名・配置（PC 版から移植） |
| `js/hub.js` | 設定・別名称（ブラウザの localStorage に保存） |
| `sw.js`・`manifest.webmanifest`・`icons/` | アプリとして入れる・オフラインで開く |
| `fonts/` | Noto Sans JP（よく使う字だけに絞ったもの） |

## ライセンス

- GBC24 Viewer（ブラウザ版）：CC BY-NC-SA 4.0（GBC24 のリポジトリと同じ。全文は `LICENSE.txt`）。PC 版（Viewer/Source）をブラウザ用に移植したものです
- Noto Sans JP：SIL Open Font License 1.1（`fonts/OFL.txt`）。使う字だけに絞り、名前を「GBC24 Noto Sans JP」に変えています（`THIRD-PARTY-NOTICES.txt`）
