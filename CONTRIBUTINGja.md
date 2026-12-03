他の言語で読む：[English](CONTRIBUTING.md), [فارسی](CONTRIBUTINGfa.md), [العربية](CONTRIBUTINGar.md), [Azərbaycan dili](CONTRIBUTINGaz.md), [беларуская](CONTRIBUTINGbe.md), [български](CONTRIBUTINGbg.md), [简体中文](CONTRIBUTINGcn.md), [繁體中文](CONTRIBUTINGtw.md), [Dansk](CONTRIBUTINGda.md), [Deutsch](CONTRIBUTINGde.md), [Español](CONTRIBUTINGes.md), [Français](CONTRIBUTINGfr.md), [Italiano](CONTRIBUTINGit.md), [Ελληνικά](CONTRIBUTINGgr.md), [Magyar](CONTRIBUTINGhu.md), [Bahasa Indonesia](CONTRIBUTINGid.md), [日本語](CONTRIBUTINGja.md), [한국어](CONTRIBUTINGkr.md), [Nederlands](CONTRIBUTINGnl.md), [Polski](CONTRIBUTINGpl.md), [Português do Brasil](CONTRIBUTINGpt_BR.md), [русский](CONTRIBUTINGru.md), [Svenska](CONTRIBUTINGsv.md), [Türkçe](CONTRIBUTINGtr.md), [українська](CONTRIBUTINGuk.md), [Tiếng Việt](CONTRIBUTINGvi.md), [Slovenščina](CONTRIBUTINGsl.md), [Slovenčina](CONTRIBUTINGsk.md)

# Return YouTube Dislike コントリビューションガイドへようこそ

本プロジェクトへの貢献にお時間を割いていただきありがとうございます！皆さまの変更は、拡張機能の次のバージョン（または[ウェブサイト](https://www.returnyoutubedislike.com/)）に反映されます。

## はじめに

Node.jsは[`.nvmrc`](.nvmrc)に記載されたバージョンを、npmは[`package.json`](package.json)の `packageManager` フィールドに記載されたバージョンを使用してください。変更内容は、同じファイル内の設定を使ってPrettierでフォーマットしてください。

リポジトリのルートから、ロックファイルに記録されている依存関係をインストールします。

```sh
npm ci
```

開発時は、ウォッチャーを起動します。ソースファイルを保存すると拡張機能がリビルドされます。

```sh
npm run dev
```

1回限りの本番ビルドを行う場合は、次のコマンドを実行します。

```sh
npm run build
```

どちらのコマンドも、ブラウザごとのバンドルファイルを `Extensions/combined/dist/` 配下の `chrome`、`firefox`、`safari` フォルダに出力します。

Chromeビルドを試すには、`chrome://extensions` を開き、**デベロッパー モード**を有効にして**パッケージ化されていない拡張機能を読み込む**をクリックし、`Extensions/combined/dist/chrome` を選択してください。リビルド後にコンテンツスクリプトの変更を反映させるには、その画面で拡張機能を再読み込みし、YouTubeのタブを更新してください。

リポジトリのルートからユニットテストを実行します。

```sh
npm test
```

Chrome拡張機能の開発が初めての方や、さらにサポートが必要な場合は、[こちらのYouTubeチュートリアル](https://www.youtube.com/watch?v=mdOj6HYE3_0)をご覧ください。

### Issueについて

#### 新しいIssueを作成する

拡張機能に問題がある場合は、すでに報告されていないか事前に検索して確認してください。未報告であればIssueを作成してください。Issueフォームの使用を強く推奨しますが、必須ではありません。

#### Issueを解決する

解決できそうなIssueを見つけた場合は、遠慮せず修正のPRを作成してください。その際、修正対象のIssueを必ず明記してください。

### 機能リクエスト

#### 新しい機能リクエストを作成する

拡張機能に関するアイデアがある場合は、お気軽に機能リクエストを作成してください。ただし、すでに提案されていないか事前に検索して確認してください。機能リクエストフォームの使用を強く推奨しますが、必須ではありません。

#### 機能リクエストを実装する

実装できそうな機能を見つけた場合は、遠慮せずPRを作成してください。その際、実装対象の機能リクエストを必ず明記してください。

### 受け付けているPR

- Issueの修正
- 機能の実装
- 誤字の修正や、より適切で分かりやすい表現への改善
- ウェブサイトへの貢献
