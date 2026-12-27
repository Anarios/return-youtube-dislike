他の言語で読む：[English](FAQ.md), [فارسی](FAQfa.md), [беларуская](FAQbe.md), [русский](FAQru.md), [Français](FAQfr.md), [Italiano](FAQit.md), [Nederlands](FAQnl.md), [Türkçe](FAQtr.md), [українська](FAQuk.md), [Polski](FAQpl.md), [Deutsch](FAQde.md), [Português do Brasil](FAQpt_BR.md), [العربية](FAQar.md), [Bahasa Indonesia](FAQid.md), [中文](FAQcn.md), [български](FAQbg.md), [Tiếng Việt](FAQvi.md), [Slovenščina](FAQsl.md), [Slovenčina](FAQsk.md), [日本語](FAQja.md)


# よくある質問

## GitHubやDiscordで質問する前に、こちらをご確認ください。

<br>

### **1. この拡張機能はどこからデータを取得していますか？**

GoogleのAPIとスクレイピングされたデータの組み合わせです。

GoogleがAPIでの低評価数の提供を終了した後も利用できるよう、取得可能なすべてのデータを当方のデータベース（DB）に保存しています。

<br>

### **2. 動画の低評価数が更新されません**

現在、動画の低評価数はキャッシュされており、それほど頻繁には更新されません。2～3日に1回程度の更新となります。

理想的とは言えませんが、現状はそのような仕様になっています。更新頻度を高められるよう改善を進めています。

<br>

### **3. どのような仕組みですか？**

拡張機能が視聴中の動画IDを読み取り、APIを通じて低評価数（および視聴回数や高評価数などの項目）を取得します。その動画が当方のAPIで初めて取得される場合は、YouTube APIを使ってデータを取得し、キャッシュ（約2～3日間保持）およびアーカイブの目的でデータベースに保存したうえで結果を返します。その後、拡張機能が画面上に低評価数を表示します。

<br>

### **4. YouTube APIが低評価数を返さなくなった後はどうなりますか？**

バックエンドでは、アーカイブされた低評価統計データと、拡張機能ユーザーのデータから統計的に推計された値の組み合わせに切り替わります。低評価数がアーカイブされていない動画や、アーカイブデータが古くなっている動画については、視聴回数と高評価数の比率に基づく推定値も併用します。

<br>

### **5. 低評価数はどのように計算されていますか？**

RYDはユーザーの投票をもとに低評価数を推計しています。

- API終了後にアップロードされた動画の場合：

  $$ \textup{RYD Dislike Count} = \left( \frac{\textup{RYD Users Dislike Count}}{\textup{RYD Users Like Count}} \right) \times \textup{Public Like Count} $$

- RYDのデータベースに実際の高評価数と低評価数（投稿者からの提供またはアーカイブ由来）が保存されている場合は、ユーザーの投票数とアーカイブ値の両方をもとに低評価数を計算します。アーカイブ値は時間が経過するにつれて、最終的な数値への影響が小さくなります。

<br>

---

動画での解説はこちら

[![Return YouTube Dislikeの解説動画](https://yt-embed.herokuapp.com/embed?v=GSmmtv-0yYQ)](https://www.youtube.com/watch?v=GSmmtv-0yYQ)

---

<br>

## セキュリティ・プライバシーについて懸念がある場合

詳しくは[こちらのページ](SECURITY-FAQja.md)をご覧ください。