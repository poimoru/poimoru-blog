# 公開と復旧

## URLのルール

- 新規記事のURLは `/articles/アプリ名-テーマ`。識別子には英小文字、数字、単語をつなぐハイフンを使う。年、回数、`v2` は公開URLに入れない。
- 日付更新・タイトル変更・カテゴリ変更ではURLは変えない。紹介と検証は目的が異なるため別URLとする。既存のURLは統一目的だけで変えない。
- 移転が必要なときは旧URLと新URLを対応表にし、Workersの `_redirects` に旧URLから新URLへの恒久転送を追加する。ファイルを追加する場合は `.assetsignore` も確認する。内部リンク、canonical、OGP、サイトマップを同時に更新し、公開後に転送が1回で最終ページへ到達することを検証する。無関係なページをトップへ転送しない。

## 編集とプレビュー

1. 管理対象記事の本文は `content/articles/*.body.html`、ページのタイトル・説明・画像の代替テキストは `content/articles/pages.json`。公開URL、一覧タイトル、分類、一覧の更新日と画像は `assets/stories.js`。共通の外枠やCSSは個別本文にコピーしない。
2. `ruby scripts/build-articles.rb --preview` で `previews/`、`ruby scripts/build-articles.rb` で配信用HTMLを生成する。どちらも同じ外枠を使い、プレビューは検索対象外かつCloudflareの配信対象外。公開済みの既存記事を順次移し、未承認の下書きを公開版に上書きしない。
3. `node scripts/build-categories.cjs` でトップの新着・カテゴリと `sitemap.xml` を生成する。次に生成チェックと `ruby scripts/check-release.rb` を実行する。
4. `npm ci`、`npx playwright install chromium webkit`、`node scripts/browser-check.cjs` で幅・画像・操作・読み上げラベルを検査する。WebKitのiPhone設定はSafari相当の自動検査で、実機確認は別。共有プレビューでは代表記事の目次、表の横スクロール、文字拡大、リンク、コピーをiPhoneのSafariでも点検する。
5. `ruby scripts/check-external-links.rb` は外部リンクを読み取りのみで検査する。404/410を要修正、403・制限・タイムアウトは人が確認する。共有画像は静的なOGPと画像の実在を検査し、SNS固有の表示キャッシュは公開後に別途確認する。
6. 作業ブランチをGitHubに送り、`main` 宛てのPRを作る。2026-11-29に `main` への直接反映を禁止し、管理者にもPRと `Poimoru site check` を必須にした。意図したデザイン差分だけ承認ラベルを使い、原因不明の差分はラベルで通さない。依存ライブラリ・Actionsの更新PRも同じ検査を通す。自動マージしない。
7. 本人の公開承認と必須チェックを確認してからPRをマージする。Cloudflare Workersは `main` の変更を本番に配信する。公開前に作業ブランチやローカルから直接本番へデプロイしない。

## 本番確認

- デプロイ完了後、その版と同じチェックアウトで `node scripts/check-production.cjs articles/対象.html` を実行する。トップ・カテゴリ・サイトマップ・対象本文・画像・保護ヘッダーを照合する。HTTP 200だけでは完了としない。
- 進捗メーターの公開データは `assets/progress.json` の金額と集計確認日だけ。内部シートのURLや他の値を入れない。集計を更新するときだけ、確認済みの値と日付をこのファイルへ反映する。
- `_headers` のCSPは、ページが読み込める画像・フォント・通信先を制限するブラウザ設定。既存記事のインラインコードは互換性のため許可している。外部素材を新しく使う場合は必要な接続先だけ追加し、ブラウザ検査を通す。

## 壊れた場合の切り戻し

1. **公開版**：利用者への影響が大きい場合、Cloudflare Workersの Deployments で直前の正常バージョンへ戻す。バージョン番号と対象ページを記録し、同じURLを開き、本文と画像を確認する。
2. **GitHub**：Cloudflareだけを戻したまま次の更新を入れない。原因の変更を取り消すPRを作り、通常の必須検査を通す。履歴の強制上書きはしない。
3. **検証データ**：対象の週次XLSXを選び、まず非公開の別ファイルとして確認する。範囲・件数・数式を原本と照合し、既存GASが参照するシートID・タブを維持する。復元先の確定前に本番シートを上書き・置換しない。機密シートを同席のない状態で公開共有しない。

## 参考

- [Cloudflare Workersのロールバック](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- [Cloudflare Workersのセキュリティヘッダー](https://developers.cloudflare.com/workers/static-assets/headers/)
- [PageSpeed Insights](https://pagespeed.web.dev/)
