トラブルシューティングガイド

**目次**

- [拡張機能](#拡張機能)
  - [基本的な確認](#基本的な確認)
  - [APIステータスの確認](#apiステータスの確認)
  - [証明書のインストール](#証明書のインストール)
  - [コンソールでのログ確認](#コンソールでのログ確認)
    - [Chromium系ブラウザの場合](#chromium系ブラウザの場合)
    - [Firefox系ブラウザの場合](#firefox系ブラウザの場合)
  - [競合する拡張機能の確認](#競合する拡張機能の確認)
  - [既知の競合](#既知の競合)
- [iOSアプリ](#iosアプリ)
- [YouTube Vancedアプリ](#youtube-vancedアプリ)
- [Discordサーバーでのお問い合わせ](#discordサーバーでのお問い合わせ)
- [役立つリンク](#役立つリンク)

<br>

## 拡張機能

（WindowsおよびMac向け）

### 基本的な確認

1. 拡張機能の最新バージョンがインストールされていることを確認してください（[こちらをクリックして確認](https://chrome.google.com/webstore/detail/return-youtube-dislike/gebbhagfogifgggkldgodflihgfeippi#:~:text=Report%20abuse-,Version,-2.0.0.3)）。
2. すべてのタブを閉じて、ブラウザを再起動してください。
3. 拡張機能を再インストールしてください。
4. [APIステータスの確認](#apiステータスの確認)
5. [Cloudflareの稼働状況を確認](https://www.cloudflarestatus.com/)
6. [Windows 7をご利用の場合はこちらをお読みください](#証明書のインストール)

<br>

### APIステータスの確認

基本的な確認で解決しなかった場合

[こちらのリンクから応答が返ってくるか確認してください（クリックして開く）](https://returnyoutubedislikeapi.com/votes?videoId=QOFEgexls14)

- 次のような内容が**表示されない**場合は、**API側がダウン**しており、**お使いの環境には問題ありません**。
  `{"id":"QOFEgexls14","dateCreated":"2021-12-28T02:53:20.995329Z","likes":2968,"dislikes":204,"rating":4.725047080979285,"viewCount":29157,"deleted":false}`
- レスポンスに高評価数や低評価数が含まれていない場合は、レート制限に達している可能性があります。共有Wi-Fi環境では、複数人のリクエストが同じIPアドレスの制限回数に合算されることがあります。本サービスにおけるIPアドレスの保存方法については、[セキュリティFAQ](SECURITY-FAQja.md#ipアドレスはどのように保存されますか)をご覧ください。

**「証明書エラー」が表示された場合や、[Windows 7（またはそれ以前）をご利用の場合はこちらをお読みください](#証明書のインストール)**

<br><br>

### 証明書のインストール

**Windows 7（およびそれ以前のバージョン）のみ対象**

かつ[Chromium系ブラウザ][1]のみが対象です

- [Chromium系ブラウザ][1]には独自の証明書マネージャーがありません。
- Windowsの証明書マネージャーを使用します。
- MicrosoftによるWindows 7のサポートは公式に終了しています。

そのため、最新の証明書をインストールする必要があります。

以下のガイドに沿って対応できます：

[「NET::ERR CERT DATE INVALID - この接続ではプライバシーが保護されません」エラーの修正方法 - Windows 7 - 2021（英語動画）](https://youtu.be/JYZLxP2Z8G4)

Googleドライブから証明書をインストールしたくない場合

- 証明書の公式リンクはこちらです：[**x1.i.lencr.org**](http://x1.i.lencr.org/)
- この証明書をダウンロードする前に、**すべてのタブを閉じる必要があります**。

**正規の証明書の拇印（サムプリント）は `cabd2a79a1076a31f21d253635cb039d4329a5e8` です**

**正しい証明書がインストールされたことを確認するため、拇印（サムプリント）が一致するかどうかを確認することをおすすめします。**確認手順については、こちらのガイドをご参照ください：[証明書の拇印（サムプリント）を確認する方法（英語）](https://knowledge.digicert.com/solution/SO9840.html)

<br>

### コンソールでのログ確認

#### [Chromium系ブラウザの場合][1]

1. デベロッパーツールで、[`console`パネル（コンソール）](https://developer.chrome.com/docs/devtools/open/#console)を開きます。
   - Windowsの場合は `Ctrl` + `Shift` + `J` を同時に押します
   - Macの場合は `Cmd` + `Option` + `J` を同時に押します
2. 新しく表示された画面で、`フィルタ`（`filter`）ボックスを探します。
3. `Return` と入力します。
4. [APIステータスの確認](#apiステータスの確認)を参照し、同様のレスポンスが得られているか確認します。
5. 赤色のエラーが表示されている場合は、[お問い合わせ先][4]をご確認のうえ[Discordサーバー][3]にてご報告ください。

<!-- If ever needed
   - Androidの場合はこちらの記事をご参照ください：[Android端末のリモートデバッグ（英語）](https://developer.chrome.com/docs/devtools/remote-debugging/) -->

<br>

#### [Firefox系ブラウザの場合][2]

1. ブラウザコンソールを開きます
   - 標準的なキーボード配列の場合は `Ctrl` + `Shift` + `K` を同時に押します
   - Macのキーボード配列の場合は `Cmd` + `Option` + `K` を同時に押します
   - Androidの場合はこちらの記事をご参照ください：[Android版Firefox（36未満）のリモートデバッグ（英語）](https://developer.mozilla.org/en-US/docs/Tools/Remote_Debugging/Firefox_for_Android)
2. 新しく表示されたウィンドウで、`出力をフィルター`（`Filter Output`）ボックスを探します。
3. `Return` と入力します。
4. 赤色のエラーが表示されている場合は、[お問い合わせ先][4]をご確認のうえ[Discordサーバー][3]にてご報告ください。

<br>

### 競合する拡張機能の確認

広告ブロッカーやスクリプトブロッカーなどのプライバシー・セキュリティ重視の拡張機能、あるいはYouTubeカスタマイズ用プラグインの一部が、本拡張機能の正常な動作を妨げる場合があります。  
他のすべての拡張機能を一度無効にして、本拡張機能が動作するかテストしてみてください。  
それで動作する場合は、RYDの正常な動作を妨げている拡張機能を特定し、干渉しないように設定を変更してください。

<br>

### 既知の競合

> ### scriptSafe
>
> **解決方法：** `returnyoutubedislikeapi.com` を手動で信頼済み（Trust）に設定してください
>
> ![returnyoutubedislikeapi.comを手動で信頼済みに設定する例](https://cdn.discordapp.com/attachments/821116437720334397/929814357708247060/unknown.png)

<br>

> ### uMatrix
>
> **解決方法：** `returnyoutubedislikeapi.com` へのXHRを手動で許可してください
>
> uMatrixのダッシュボードで **マイルール（My rules）** を開き、次のルールを追加して永続保存してください：
>
> ```text
> youtube.com returnyoutubedislikeapi.com xhr allow
> ```
>
> これにより、YouTubeからRYD APIへのXHRおよびFetchリクエストが許可されます。逆方向のルールは不要です。
>
> YouTubeの動画を再読み込みし、低評価数が表示されるか確認してください。表示されない場合は、uMatrixのロガーを開いて動画を再読み込みし、
> `returnyoutubedislikeapi.com` へのリクエストがブロックされていないか確認してください。ロガーに表示される送信元スコープも確認してください：
> `www.youtube.com` 向けのより限定的なルールなどがあると、`youtube.com` のルールが上書きされる場合があります。

<br>

<br>

## iOSアプリ

近日公開予定です。もうしばらくお待ちください。

<br>

<br>

## YouTube Vancedアプリ

近日公開予定です。もうしばらくお待ちください。

<br>

<br>

## Discordサーバーでのお問い合わせ

**上記の方法でいずれも解決せず、問題が解消しない場合のみご利用ください。**

[Discordサーバーリンク：https://discord.gg/mYnESY4Md5][3]

0. まだ参加していない場合は、Discordサーバーに参加してください
1. #Bugs-and-problems チャンネルに移動してください
2. そのチャンネルで、以下の内容を詳しく説明してください：
   - 発生している問題
   - 試したことと、うまくいかなかった内容
   - トラブルシューティング手順の実行結果

<!-- {
  "update_frequency" : "low"
} -->

<br>

<br>

## 役立つリンク

[Chromium系ブラウザの一覧][1]

[Firefox系ブラウザの一覧][2]

[Return-YouTube-Dislike Discordサーバー][3]

<!-- links -->

[1]: https://en.wikipedia.org/wiki/Chromium_(web_browser)#Browsers_based_on_Chromium
[2]: https://en.wikipedia.org/wiki/Category:Web_browsers_based_on_Firefox
[3]: https://discord.gg/mYnESY4Md5
[4]: #discordサーバーでのお問い合わせ