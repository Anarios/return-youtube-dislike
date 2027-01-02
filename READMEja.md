[![Chrome Web Store](https://img.shields.io/chrome-web-store/stars/gebbhagfogifgggkldgodflihgfeippi?label=Chrome%20Rating&style=flat&logo=google)](https://chromewebstore.google.com/detail/return-youtube-dislike/gebbhagfogifgggkldgodflihgfeippi)
[![Chrome Web Store Users](https://img.shields.io/chrome-web-store/users/gebbhagfogifgggkldgodflihgfeippi?label=Chrome%20Users&style=flat&logo=google)](https://chromewebstore.google.com/detail/return-youtube-dislike/gebbhagfogifgggkldgodflihgfeippi)
[![Mozilla rating](https://img.shields.io/amo/stars/return-youtube-dislikes?label=Firefox%20Rating&style=flat&logo=firefox)](https://addons.mozilla.org/en-US/firefox/addon/return-youtube-dislikes/)
[![Mozilla downloads](https://img.shields.io/amo/users/return-youtube-dislikes?label=Firefox%20Users&style=flat&logo=firefox)](https://addons.mozilla.org/en-US/firefox/addon/return-youtube-dislikes/)
[![Commit rate](https://img.shields.io/github/commit-activity/m/Anarios/return-youtube-dislike?label=Commits&style=flat)](https://github.com/Anarios/return-youtube-dislike/commits/main)
[![Issues](https://img.shields.io/github/issues/Anarios/return-youtube-dislike?style=flat&label=Issues)](https://github.com/Anarios/return-youtube-dislike/issues)
[![Discord](https://img.shields.io/discord/909435648170160229?label=Discord&style=flat&logo=discord)](https://discord.gg/UMxyMmCgfF)
[![License](https://img.shields.io/badge/License-GPLv3-blue.svg?style=flat)](https://github.com/Anarios/return-youtube-dislike/blob/main/LICENSE)

他の言語で読む：[English](README.md), [فارسی](READMEfa.md), [العربية](READMEar.md), [Azərbaycan dili](READMEaz.md), [беларуская](READMEbe.md), [български](READMEbg.md), [繁體中文](READMEtw.md), [简体中文](READMEcn.md), [Danish](READMEda.md), [Deutsch](READMEde.md), [Español](READMEes.md), [Français](READMEfr.md), [Italiano](READMEit.md), [Ελληνικά](READMEgr.md), [Magyar](READMEhu.md), [Bahasa Indonesia](READMEid.md), [日本語](READMEja.md), [한국어](READMEkr.md), [Nederlands](READMEnl.md), [Polski](READMEpl.md), [Português do Brasil](READMEpt_BR.md), [русский](READMEru.md), [Svenska](READMEsv.md), [Türkçe](READMEtr.md), [українська](READMEuk.md), [Tiếng Việt](READMEvi.md), [Slovenščina](READMEsl.md), [Slovenčina](READMEsk.md)

# Return YouTube Dislike

<p align="center">
    <b>Return YouTube Dislikeは、YouTubeの低評価数を再び表示するオープンソースの拡張機能です。</b><br>
    ChromeおよびFirefox向けのWeb拡張機能として利用できます。<br>
    また、その他のブラウザ向けにもJSユーザースクリプトとして提供しています。<br><br>
    <img width="400px" src="https://user-images.githubusercontent.com/18729296/141743755-2be73297-250e-4cd1-ac93-8978c5a39d10.png"/>
</p>

## これまでの経緯

2021年11月10日、GoogleはYouTubeの低評価数を非表示にすることを[発表しました](https://blog.youtube/news-and-events/update-to-youtube/)。

さらに2021年12月13日、YouTube APIから `dislike` フィールドが[削除され](https://support.google.com/youtube/thread/134791097/update-to-youtube-dislike-counts)、動画を視聴する前にコンテンツの質を判断する手段が失われました。

## 仕組み

YouTube APIから低評価の統計データが削除されたことに伴い、当プロジェクトのバックエンドでは、スクレイピングされた低評価データと、拡張機能ユーザーのデータから統計的に推計された値を組み合わせて使用する仕組みに切り替えました。

[FAQ](https://github.com/Anarios/return-youtube-dislike/blob/main/Docs/FAQja.md)

## 低評価が重要な理由

詳細は公式サイトをご覧ください：[returnyoutubedislike.com](https://www.returnyoutubedislike.com/)

## APIドキュメント

このオープンAPIの第三者による利用は、以下の制限のもとで許可されています：

- **帰属表示**：[returnyoutubedislike.com](https://returnyoutubedislike.com/)へのリンクを記載し、本プロジェクトからの情報であることを明確に表示してください。
- **レート制限**：クライアントごとに1分あたり100回、1日あたり10,000回のレート制限が設けられています。制限に達すると、アプリケーション側でリクエストを控える必要があることを示すステータスコード _429_ が返されます。

APIには以下のベースURLからアクセスできます：
https://returnyoutubedislikeapi.com

利用可能なエンドポイントの一覧はこちらでご覧いただけます：
https://returnyoutubedislikeapi.com/swagger/index.html

### 投票データの取得

指定したYouTube動画IDの投票データを取得する例：
`/votes?videoId=kxOuG8jMIgI`

```json
{
  "id": "kxOuG8jMIgI",
  "dateCreated": "2022-04-09T21:44:20.5103Z",
  "likes": 31885,
  "rawDislikes": 31946,
  "rawLikes": 457,
  "archivedLikes": 30131,
  "archivedDislikes": 547831,
  "dislikes": 579721,
  "rating": 1.2085329444119253,
  "viewCount": 3762293,
  "deleted": false
}
```

`archivedLikes` と `archivedDislikes` は、2022年初めにYouTubeから記録された最後の高評価数と低評価数です。記録がない場合は、どちらのフィールドも含まれません。

存在しないYouTube IDの場合は、ステータスコード _404_（"Not Found"）が返されます。  
形式が正しくないYouTube IDの場合は、ステータスコード _400_（"Bad Request"）が返されます。

<!---
## APIドキュメント

すべてのドキュメントは公式サイトでご覧いただけます。
[https://returnyoutubedislike.com/docs/](https://returnyoutubedislike.com/docs/) -->

## プロジェクトへの貢献

[コントリビューションガイド](https://github.com/Anarios/return-youtube-dislike/blob/main/CONTRIBUTINGja.md)をご覧ください。

## プロジェクトを支援！

以下のリンクからのご寄付で、このプロジェクトを支援いただけます：

[寄付](https://returnyoutubedislike.com/donate)

## スポンサー

[スポンサーになってリポジトリとウェブサイトに掲載されましょう](https://www.patreon.com/join/returnyoutubedislike/checkout?rid=8008601)
