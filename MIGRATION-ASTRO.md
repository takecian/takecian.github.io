# Astro / GitHub Pages 移行

既存URLのまま GitHub Actions が dist/ を直接公開する。docs/ は作らない。

## 手元での確認

- Node 24.15.0 を使う。履歴付き checkout が必要。既存公開専用ファイルは、公開済みの master の固定コミット 53fb757be6fd694b217e6d462f81240b5d7e8c39 から取り込む。
- npm ci
- npm run build（noindex の試作）
- npm test
- npm run build:release（本番相当）
- ASTRO_PAGES_RELEASE=1 npm test
- npm run preview -- --port 4392（同じMacからだけアクセス可能）

## 初回切り替え

1. master 向けPRを作り、CIのビルドと回帰検証を確認する。PRではデプロイされない。
2. master にマージしたら Settings → Pages → Source を GitHub Actions に変更する。
3. Actions → Astro Pages → Run workflow を master で実行。publish を明示的に選んだ場合だけデプロイする。
4. 公開されたトップ、古い記事、2つのRSS、アプリのサポート・プライバシーポリシーのURLを確認する。
5. 最初は旧HTMLを master のルートに保持する。切り戻しは Pages の Source を Deploy from a branch → master / (root) に戻して行う。旧出力をGitツリーから外す作業は公開確認後の別変更とする。旧Hugoデプロイスクリプトは使わない。

個人ブログ原稿の配置・書式は変更しない。下書き・未来日付はAstro成果物に含めない。リポジトリ自体の公開範囲は変更しない。
予約された既存サイトの公開資産、過去カテゴリ別フィードや旧URL用の重複コピーには公開済みのベースラインを使う。
トップと記事一覧は同じ記事集合からページ分割し、新規記事はメインRSSと記事用RSSに反映される。埋め込みは試作同様に外部リンクとして表示する。

## アクセス解析（GA4・任意）

- このサイト専用のウェブストリームを Analytics で使う。他サイトの ID は共有しない。ウェブストリームの拡張計測はオフにして、追加イベントを設定しない。
- GitHub Actions のリポジトリ変数 `PAGES_GA4_MEASUREMENT_ID` に測定 ID を設定する。空なら無効。手動の master 本番公開だけがこの値をビルドに渡し、PR・プレビューは無効。
- トップとそのページ送り、およびナビゲーションの Posts・Note・Work・About 以下の Astro ページが対象。アプリ用プライバシー・サポートページ、独立した静的ページ、404 は対象外。閲覧者がページ下部で許可するまでは Google タグを読み込まない。
- 公開後はページ下部で許可し、個人サイトの GA4 リアルタイムにページビューが出ることを確認する。確認後は任意でオフに戻す。計測を停止するには変数を削除して再公開する。

## 検索・SNS共有用メタデータ

Astroで生成するページには、title・description・canonical、OGP、Xカードを出力する。
記事のfront matterで `description`（または `summary`）、`image`、`imageAlt` を指定できる。
説明文の指定がなければ本文の段落から140文字以内で生成し、共有画像の指定がなければ `static/images/og-default.png` を使う。
画像はサイトルートからのパス（例：`/images/example.jpg`）またはHTTP(S)の絶対URLを指定する。
共通画像は `static/images/og-default.svg` が編集用ソース。変更時は `rsvg-convert static/images/og-default.svg -o static/images/og-default.png` でPNGも更新する。
