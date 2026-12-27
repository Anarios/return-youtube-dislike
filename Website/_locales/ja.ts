import { ja } from "vuetify/locale";

export default {
  ...ja,
  home: {
    name: "ホーム",
    title: "Return YouTube Dislike",
    subtitle: "YouTubeの低評価を表示するブラウザ拡張機能・API",
    ukraine: "ウクライナを支援",
    sponsors: "スポンサー",
    becomeSponsor: "スポンサーになる",
  },
  install: {
    name: "インストール",
    title: "プラットフォームを選択",
    subtitle: "FirefoxおよびすべてのChromium系ブラウザに対応",
    title2: "その他のプラットフォーム",
    subtitle2:
      "未対応のブラウザをお使いの場合は、こちらのユーザースクリプトをお試しください",
    title3: "サードパーティ製の実装",
    subtitle3:
      "当プロジェクトでは責任を負いかねますので、自己責任でご利用ください",
    firefox: "Firefox",
    chrome: "Chrome",
    edge: "Edge",
    opera: "Opera",
    brave: "Brave",
    userscript: "ユーザースクリプト",
    tampermonkey: "Tampermonkey",
    androidReVanced: "Android - ReVanced",
    androidMorphe: "Android - Morphe",
    androidTubular: "Android（Tubular - NewPipeのフォーク）",
    iosJailbroken: "iOS（脱獄済み）",
    iosUYouPlus: "iOS（uYou+）",
  },
  api: {
    name: "API",
    title: "RYD公式ドキュメントへようこそ！",
    subtitle: "始めるには、メニューからセクションを選択してください。",
    rights: {
      title: "利用条件",
      subtitle:
        "このオープンAPIの第三者による利用は、以下の制限のもとで許可されています：",
      bullet1: "帰属表示：",
      bullet1text:
        "本プロジェクトの帰属を明確にするため、このリポジトリまたはreturnyoutubedislike.comへのリンクを記載してください。",
      bullet2: "レート制限：",
      bullet2text:
        "クライアントごとに1分あたり100回、1日あたり10,000回のレート制限が設けられています。制限に達すると、アプリケーション側でリクエストを控える必要があることを示すステータスコード429が返されます。",
    },
    url: {
      title: "URL情報",
      subtitle: "APIには以下のベースURLからアクセスできます：",
    },
    endpoints: {
      title: "利用可能なエンドポイント",
      subtitle: "利用可能なエンドポイントの一覧はこちらでご覧いただけます：",
    },
    fetching: {
      title: "データ取得の基本チュートリアル",
      subtitle: "指定したYouTube動画IDの投票データを取得する例：",
      title2: "リクエスト例：",
      url: "リクエストURL：",
      method: "リクエストメソッド：",
      headers: "ヘッダー：",
      response: "レスポンス：",
      archivedCounts:
        "2022年初めにYouTubeから記録した最後の高評価数と低評価数です。記録がない場合、この2つのフィールドは省略されます。",
      error1:
        '無効なYouTube IDの場合は、ステータスコード404（"Not Found"）が返されます。',
      error2:
        '形式が正しくないYouTube IDの場合は、400（"Bad Request"）が返されます。',
    },
  },
  help: {
    name: "ヘルプ",
    title: "トラブルシューティング",
    bullet1: "拡張機能の最新版",
    bullet11: "がインストールされていることを確認してください。",
    bullet2:
      "拡張機能を一度削除して再インストールし、1つのタブだけでなくすべてのウィンドウを閉じた上でブラウザを再起動してみてください。",
    bullet3: "次のリンクが開くことを確認してください：",
    bullet31: "次のようなプレーンテキストが表示されるはずです：",
    bullet4: "上記の方法で解決しない場合は、",
    bullet41: "にて問題をご報告ください。参加先：",
    bullet4a: "お使いのOS、ブラウザ名、ブラウザのバージョンをお知らせください。",
    bullet4b:
      "問題が発生しているページ（YouTubeの動画再生ページなど）で、コンソールを開いた状態（",
    bullet4b1:
      "キーを押す）のスクリーンショットを撮ってください（下のスクリーンショット例を参照）。",
    bullet4c:
      "拡張機能がインストールされた状態の、ブラウザの拡張機能ページのスクリーンショットを撮ってください。",
    bullet4c1: "拡張機能一覧を表示するには、アドレスバーに次を入力してください：",
    firefox: "（Firefoxの場合）",
    chrome: "（Chrome、Edge、Brave、Opera、Vivaldiの場合）",
    detected: "検出された環境：",
    altExampleScreenshot: "スクリーンショット例",
  },
  faq: {
    name: "FAQ",
    title: "よくある質問",
    subtitle: "ほかにも質問がありますか？ぜひDiscordにお気軽にご参加ください！",
    bullet1: "この拡張機能のデータはどこから取得しているのですか？",
    bullet1text:
      "YouTube公式の低評価APIが終了する前に保存されたアーカイブデータと、拡張機能ユーザーの操作に基づく統計的な推計を組み合わせて取得しています。",
    bullet2: "低評価数が更新されないのはなぜですか？",
    bullet2text:
      "現在、動画の低評価数はキャッシュされており、あまり頻繁には更新されません。動画の人気度によって異なりますが、更新には数時間から数日かかる場合があります。",
    bullet3: "どのような仕組みですか？",
    bullet3text:
      "まず、視聴中の動画IDを読み取り、APIを通じて低評価数（および視聴回数や高評価数などの項目）を取得します。次に、ページ上に低評価数と比率を表示します。動画に高評価または低評価を付けると、その操作が記録されてデータベースに送信され、正確な低評価数の推計に使用されます。",
    bullet4: "自分の動画の低評価数を共有できますか？",
    bullet4text:
      "近日対応予定です。クリエイターが自身の動画の低評価数を検証可能な形で共有できるよう、OAuthまたは権限範囲を限定した別の読み取り専用APIの利用を検討しています。",
    bullet5: "どのようなデータを収集し、どのように取り扱っていますか？",
    bullet5text:
      'この拡張機能は、IPアドレスや視聴中の動画IDなど、正常に機能するために必要最小限のデータのみを収集します。データが第三者に販売されることは決してありません。セキュリティとプライバシーの取り扱いについて詳しくは、<a href="https://github.com/Anarios/return-youtube-dislike/blob/main/Docs/SECURITY-FAQ.md">セキュリティFAQ</a>をご覧ください。',
    bullet6: "APIとバックエンドはどのような仕組みですか？",
    bullet6text:
      "バックエンドでは、YouTube APIがまだ低評価数を返していた頃に保存されたアーカイブデータと、拡張機能ユーザーによる高評価・低評価数、そしてそれらに基づく推計を使用しています。近い将来、コンテンツクリエイターが簡単かつ安全に自身の低評価数を送信できるようにするほか、ArchiveTeamによるアーカイブデータ（動画45億6,000万本分）を現在のデータベースに追加する予定です。このテーマに関する動画もご覧いただけます。",
    bullet7: "低評価数の欄に「投稿者により無効」と表示されるのはなぜですか？",
    bullet7text:
      "新しくアップロードされたばかりの動画では、投稿者が評価の表示を有効にしたままにしていても、拡張機能が誤ってこのメッセージを表示する場合があります。通常は数時間以内に解消されます。動画に高評価または低評価を付けてから、ページを再読み込みしてみることもできます。",
  },
  donate: {
    name: "寄付",
    subtitle:
      "インターネットの自由を守るための取り組みを、ご寄付によってご支援いただけます！",
    patreon: "Patreon",
    crypto: "暗号資産",
  },
  links: {
    name: "リンク",
    title: "プロジェクトリンク",
    subtitle: "本プロジェクトおよび開発者へのリンク",
    contact: "お問い合わせ",
    translators: "翻訳者",
    coolProjects: "おすすめのプロジェクト",
    sponsorBlockDescription: "動画内に組み込まれた広告をスキップ",
    filmotDescription: "字幕からYouTube動画を検索",
    github: "GitHub",
    discord: "Discord",
  },
  layout: {
    notSupported: "はサポートされていません。",
    considerUpgrade: "最新バージョンへのアップグレードをご検討ください。",
  },
};
