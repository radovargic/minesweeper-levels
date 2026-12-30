# Mínolovka bez hádania – úrovne podľa počtu čísel

Hrať online: **https://radovargic.github.io/minesweeper-levels/** (úrovne 1–6 podľa počtu čísel).
Pôvodná verzia so štyrmi úrovňami: https://radovargic.github.io/minesweeper-logic/

Statická hra (HTML + CSS + JS, bez buildu a závislostí). Stačí otvoriť `index.html` v prehliadači.
Rozhranie je v angličtine (predvolené) a v slovenčine, prepína sa vpravo hore.
Tlačidlo Undo / Späť (Z) vráti posledný ťah, aj ten, ktorým hráč trafil mínu.

Mapa sa vygeneruje až po prvom kliknutí: okolie prvého políčka je bez mín a od neho existuje čisto logický postup až do konca.
Generátor tvorí kandidátov a vyberá najťažšieho; beží vo Web Workeri, takže UI nezamŕza (bez Workera sa generuje po kúskoch v hlavnom vlákne).

## Aplikácia na iPhone / Android (PWA)

Hra sa dá nainštalovať ako aplikácia na plochu, zadarmo a natrvalo (bez App Store):

1. Na iPhone otvor v **Safari** https://radovargic.github.io/minesweeper-levels/.
2. Ťukni na **⋯** vedľa adresy → **Zdieľať** → **Pridať na plochu** → **Pridať**.
   Na staršom iOS je ikona **Zdieľať** (štvorec so šípkou) priamo v dolnej lište.
   Hra tento návod sama ukáže v pruhu nad nastaveniami (len na iPhone/iPad, kým nie je nainštalovaná; dá sa zavrieť).
3. Spúšťa sa z ikony na celú obrazovku a po prvom otvorení funguje aj **offline**.

Na Androide v Chrome: menu ⋮ → **Inštalovať aplikáciu**.
Na telefóne je predvolená doska Beginner 9×9 (väčšie políčka), krátke ťuknutie na políčko = vlajka, dlhé podržanie = odkrytie.

Aktualizácie: service worker vráti verziu z cache a na pozadí stiahne novú, ktorá sa prejaví pri ďalšom spustení.
Verzia sa zobrazuje vpravo hore pod prepínačom jazyka (napr. `v7 · 2026-12-28 · aplikácia` alebo `· web`).
Pri vydaní zvýš `?v=` v `index.html`, `APP_VERSION`/`APP_DATE` v `app.js` a `VERSION` (a zoznam `ASSETS`) v `sw.js`.

## Aplikácia pre macOS

Natívne okno (Swift + WKWebView) s tou istou aplikáciou, bez internetu, pre macOS 12 a novší (Apple Silicon aj Intel).
Hotové DMG je v [Releases](../../releases/latest); postup pri prvom spustení je v ňom v `PRECITAJ_MA.txt`.
Zostavenie: `macos/build_dmg.sh` (nastavenia v `macos/app.conf`, potrebuje Xcode Command Line Tools).

## Súbory

- `solver.js` – riešič, generátor, nápoveda a kód Workera (jedna funkcia `MinesEngineFactory`, Worker sa z nej vytvorí cez Blob, takže funguje aj pri `file://`).
- `app.js` – rozhranie hry.
- `index.html`, `style.css` – stránka a vzhľad.
- `manifest.webmanifest`, `sw.js`, `icons/` – inštalácia ako aplikácia (PWA) a offline režim; zdroj ikony je `icons/icon.svg`.
- `test.js` – testy: `node test.js [počet_seedov]`.

## Riešič a úrovne

Úroveň = najmenší počet odkrytých čísel, ktoré treba zobrať do úvahy naraz, aby bolo políčko isté.
Riešič vždy použije najnižšiu úroveň, ktorá pomôže:

1. jedno číslo – chýbajúce míny sú 0, alebo sa rovnajú počtu neodkrytých susedov;
2. dvojica čísel – presný rozsah počtu mín v spoločných políčkach (pokrýva podmnožiny aj prekryvy);
3. – 5. súvislá skupina 3, 4 alebo 5 čísel – v každom rozložení mín, ktoré sedí so skupinou, má políčko rovnakú hodnotu (a menšia skupina nestačí);
6. všetky rozloženia mín na celej hranici po komponentoch (dynamické programovanie), vrátane celkového počtu zostávajúcich mín.

Úrovne 3–5 sa hľadajú len pre políčka, ktoré sú isté podľa úplného rozboru: pre každé sa skúšajú súvislé skupiny čísel okolo neho od najmenšej a pre skupinu sa backtrackingom overí, či existuje rozloženie s opačnou hodnotou políčka.

`test.js` porovnáva riešič s hrubou silou na malých plochách: pre každé políčko zistí najmenšiu skupinu čísel, ktorá ho dokáže, a overí, že riešič vráti presne tú úroveň a tie políčka.

## Generátor a náročnosť

1. Náhodné míny mimo štartovej zóny → riešič s najvyššou povolenou úrovňou. Keď uviazne, mína z hranice sa presunie do neznámej oblasti a riešenie sa zopakuje.
2. Optimalizácia (simulované žíhanie): presun jednej míny, mapa sa prijme len ak je stále riešiteľná bez hádania najviac zvolenou úrovňou.
   Cieľ je mapa, ktorá zvolenú úroveň potrebuje aspoň raz (pokuta za každú chýbajúcu úroveň), a medzi nimi čo najťažšia.
3. Skóre = Σ váha(úroveň)·počet krokov danej úrovne − 10·(podiel políčok otvorených zadarmo cez nuly), váhy 0,15 / 1 / 2 / 3,5 / 5 / 7.

Čas hľadania podľa úrovne: 1 / 1,5 / 2,5 / 3 / 6 / 4 s; ak mapa so zvolenou úrovňou ešte nie je nájdená, hľadá sa najviac dvojnásobok.
Tlačidlom „Play now“ / „Hrať hneď“ sa dá generovanie ukončiť skôr a hrať najťažšiu doteraz nájdenú mapu.
