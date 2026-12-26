import { sk } from "vuetify/locale";
// By Radoslav Ďurač
export default {
  ...sk,
  home: {
    name: "Domov",
    title: "Return YouTube Dislike",
    subtitle: "Rozšírenie prehliadača a API, ktoré zobrazujú počet označení „Nepáči sa mi“ na YouTube",
    ukraine: "Podporte Ukrajinu",
    sponsors: "Sponzori",
    becomeSponsor: "Staňte sa naším sponzorom",
  },
  install: {
    name: "Inštalácia",
    title: "Vyberte svoju platformu",
    subtitle: "Dostupné pre Firefox a všetky prehliadače založené na Chromiu",
    title2: "Ďalšie platformy",
    subtitle2: "Ak váš prehliadač ešte nie je podporovaný, vyskúšajte tento UserScript",
    title3: "Implementácie tretích strán",
    subtitle3: "Žiadna zodpovednosť na našej strane, používajte na vlastné nebezpečenstvo",
    firefox: "Firefox",
    chrome: "Chrome",
    edge: "Edge",
    opera: "Opera",
    brave: "Brave",
    userscript: "Používateľský skript",
    tampermonkey: "Tampermonkey",
    androidReVanced: "Android - ReVanced",
    androidMorphe: "Android - Morphe",
    androidTubular: "Android (Tubular – fork NewPipe)",
    iosJailbroken: "iOS (s jailbreakom)",
    iosUYouPlus: "iOS (uYou+)",
  },
  api: {
    name: "API",
    title: "Vitajte v oficiálnej dokumentácii RYD!",
    subtitle: "Na začiatok vyberte sekciu z menu.",
    rights: {
      title: "Práva na použitie",
      subtitle: "Použitie tohto otvoreného API tretími stranami je povolené s nasledujúcimi obmedzeniami:",
      bullet1: "Uvedenie: ",
      bullet1text:
        "Tento projekt by mal byť viditeľne uvedený buď s odkazom na tento repozitár, alebo s odkazom na returnyoutubedislike.com",
      bullet2: "Obmedzenie požiadaviek: ",
      bullet2text:
        "Pre každého klienta API platí obmedzenie na 100 požiadaviek za minútu a 10 000 za deň. Pri prekročení tohto limitu API vráti stavový kód 429, ktorý znamená, že by vaša aplikácia mala obmedziť svoje požiadavky",
    },
    url: {
      title: "Informácie o URL",
      subtitle: "API je dostupné na nasledujúcej základnej URL: ",
    },
    endpoints: {
      title: "Dostupné endpointy",
      subtitle: "Zoznam dostupných endpointov nájdete tu: ",
    },
    fetching: {
      title: "Základný návod na prístup",
      subtitle: "Príklad získania hlasov daného ID YouTube videa: ",
      title2: "Príklad požiadavky: ",
      url: "URL požiadavky: ",
      method: "Spôsob žiadosti: ",
      headers: "Hlavičky: ",
      response: "Odpoveď: ",
      archivedCounts:
        "Posledné počty označení „Páči sa mi“ a „Nepáči sa mi“ zaznamenané z YouTube začiatkom roka 2022. Ak žiadne nie sú, polia v odpovedi chýbajú.",
      error1: 'Neplatné YouTube ID vráti stavový kód 404 "Not Found"',
      error2: 'Nesprávne formátované YouTube ID vráti stavový kód 400 "Bad Request"',
    },
  },
  help: {
    name: "Pomocník",
    title: "Riešenie problémov",
    bullet1: "Uistite sa, že máte nainštalovanú verziu rozšírenia ",
    bullet11: "– aktuálne najnovšiu.",
    bullet2:
      "Skúste odstrániť a znova nainštalovať rozšírenie a potom reštartovať váš prehliadač (všetky aktívne okná, nie len jednu kartu)",
    bullet3: "Uistite sa, že sa otvorí nasledujúci odkaz: ",
    bullet31: "mali by ste vidieť tento text: ",
    bullet4: "Ak nepomôže ani jedna z možností vyššie, nahláste svoj problém do kanála",
    bullet41: "v našom",
    bullet4a: "Povedzte nám, aký máte operačný systém, názov prehliadača a verziu prehliadača",
    bullet4b: "Urobte snímku obrazovky s problémom (napr. stránka YouTube videa) s otvorenou konzolou (stlačte ",
    bullet4b1: ") - ukážkovú snímku nájdete nižšie.",
    bullet4c: "Urobte snímku obrazovky stránky rozšírení vášho prehliadača s nainštalovaným rozšírením.",
    bullet4c1: "Na zobrazenie rozšírení zadajte nasledujúcu adresu do adresného riadka: ",
    firefox: "pre Firefox",
    chrome: "pre Chrome, Edge, Brave, Opera, Vivaldi",
    detected: "Zistené:",
    altExampleScreenshot: "ukážková snímka obrazovky",
  },
  faq: {
    name: "FAQ",
    title: "Často kladené otázky",
    subtitle: "Stále máte otázky? Pripojte sa na náš Discord server!",
    bullet1: "Ako získava rozšírenie svoje dáta?",
    bullet1text:
      "Kombináciou archivovaných dát z obdobia pred oficiálnym zrušením prístupu k počtu označení „Nepáči sa mi“ cez rozhranie API YouTube a extrapolovaného správania používateľov rozšírenia.",
    bullet2: "Prečo sa neaktualizuje počet označení „Nepáči sa mi“?",
    bullet2text:
      "V súčasnosti sa počty označení „Nepáči sa mi“ pri videách ukladajú do vyrovnávacej pamäte a neaktualizujú sa príliš často. Ich aktualizácia sa líši v závislosti od popularity videa, ale môže trvať od niekoľkých hodín do niekoľkých dní.",
    bullet3: "Ako to funguje?",
    bullet3text:
      "Rozšírenie načíta ID videa, ktoré sledujete, a pomocou nášho rozhrania API získa počet označení „Nepáči sa mi“ (a ďalšie údaje, ako sú zobrazenia, označenia „Páči sa mi“ atď.). Rozšírenie potom na stránke zobrazí počet a podiel negatívnych hodnotení. Ak pri videu kliknete na „Páči sa mi“ alebo „Nepáči sa mi“, zaznamená sa to a odošle do databázy, takže sa dá extrapolovať presný počet označení „Nepáči sa mi“.",
    bullet4: "Môžem s vami zdieľať počet označení „Nepáči sa mi“ pri svojich videách?",
    bullet4text:
      "Už čoskoro. Hľadáme spôsob, ako použiť rozhranie OAuth alebo iné rozhranie API iba na čítanie s obmedzeným rozsahom, aby tvorcovia mohli overiteľne zdieľať počty označení „Nepáči sa mi“ pri svojich videách.",
    bullet5: "Aké dáta zbierate a ako sa s nimi zaobchádza?",
    bullet5text:
      'Rozšírenie zhromažďuje iba údaje, ktoré sú nevyhnutne potrebné na jeho správne fungovanie, napríklad IP adresu alebo ID sledovaného videa. Žiadne z vašich údajov nebudú nikdy predané tretím stranám. Ak sa chcete dozvedieť viac o tom, ako sa staráme o zabezpečenie a ochranu osobných údajov, pozrite si naše <a href="https://github.com/Anarios/return-youtube-dislike/blob/main/Docs/SECURITY-FAQsk.md">bezpečnostné FAQ</a>.',
    bullet6: "Ako funguje API/Backend?",
    bullet6text:
      "Backend používa archivované dáta z obdobia, keď rozhranie YouTube ešte vracalo počet označení „Nepáči sa mi“, pozitívne a negatívne hodnotenia používateľov rozšírenia a extrapoláciu. V blízkej budúcnosti umožníme tvorcom obsahu jednoducho a bezpečne odosielať počty označení „Nepáči sa mi“ pri svojich videách a do našej súčasnej databázy pridáme archivované dáta ArchiveTeamu (4,56 miliardy videí). Môžete si tiež pozrieť video na túto tému.",
    bullet7: "Prečo sa namiesto počtu označení „Nepáči sa mi“ zobrazuje 'zakázané majiteľom'?",
    bullet7text:
      "Niekedy sa pri nedávno nahranom videu môže zobraziť 'zakázané majiteľom' (hodnotenie „Nepáči sa mi“ je vypnuté), aj keď ho tvorca nevypol, čo je spôsobené tým, ako zisťujeme, či je toto hodnotenie vypnuté. Malo by to samo zmiznúť počas niekoľkých hodín alebo, dúfajme, tým, že pri videu kliknete na „Páči sa mi“ alebo „Nepáči sa mi“ a obnovíte stránku.",
  },
  donate: {
    name: "Prispieť",
    subtitle: "Môžete podporiť naše úsilie zachovať internet bezplatný akýmkoľvek darom!",
    patreon: "Patreon",
    crypto: "Kryptomena",
  },
  links: {
    name: "Odkazy",
    title: "Odkazy projektu",
    subtitle: "Odkazy na projekt a jeho vývojárov",
    contact: "Kontaktujte ma",
    translators: "Prekladatelia",
    coolProjects: "Super projekty",
    sponsorBlockDescription: "Preskočte reklamy integrované vo videách",
    filmotDescription: "Prehľadávajte YouTube videá pomocou titulkov",
    github: "GitHub",
    discord: "Discord",
  },
  layout: {
    notSupported: "nie je podporovaný.",
    considerUpgrade: "Zvážte aktualizáciu na najnovšiu verziu.",
  },
};
