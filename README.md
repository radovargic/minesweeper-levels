# Mínolovka bez hádania

Hrať online: **https://radovargic.github.io/minesweeper-logic/**

Statická hra (HTML + CSS + JS, bez buildu a závislostí). Stačí otvoriť `index.html` v prehliadači.
Rozhranie je v angličtine (predvolené) a v slovenčine, prepína sa vpravo hore.
Tlačidlo Undo / Späť (Z) vráti posledný ťah, aj ten, ktorým hráč trafil mínu.

Mapa sa vygeneruje až po prvom kliknutí: okolie prvého políčka je bez mín a od neho existuje čisto logický postup až do konca.
Generátor tvorí kandidátov a vyberá najťažšieho; beží vo Web Workeri, takže UI nezamŕza (bez Workera sa generuje po kúskoch v hlavnom vlákne).

## Súbory

- `solver.js` – riešič, generátor, nápoveda a kód Workera (jedna funkcia `MinesEngineFactory`, Worker sa z nej vytvorí cez Blob, takže funguje aj pri `file://`).
- `app.js` – rozhranie hry.
- `index.html`, `style.css` – stránka a vzhľad.
- `test.js` – testy: `node test.js [počet_seedov]`.

## Riešič

Úrovne dedukcie (riešič vždy použije najnižšiu, ktorá pomôže):

1. jedno číslo – chýbajúce míny sú 0, alebo sa rovnajú počtu neodkrytých susedov;
2. dvojica čísel – presný rozsah počtu mín v spoločných políčkach (pokrýva podmnožiny aj prekryvy);
3. presný rozbor všetkých rozložení mín na hranici, po komponentoch (dynamické programovanie cez poradie políčok, nie hrubá sila);
4. to isté s ohľadom na celkový počet zostávajúcich mín (aj pre políčka mimo hranice).

`test.js` porovnáva úrovne 1–4 s hrubou silou na tisícoch malých stavov (správnosť aj úplnosť úrovní 3 a 4).

## Generátor a náročnosť

1. Náhodné míny mimo štartovej zóny → riešič. Keď uviazne, mína z hranice sa presunie do neznámej oblasti a riešenie sa zopakuje (po veľa neúspešných opravách nová náhodná mapa).
2. Optimalizácia (simulované žíhanie): presun jednej míny, mapa sa prijme len ak je stále riešiteľná bez hádania na zvolenej úrovni.
3. Skóre = 1·(kroky s dvojicami) + 5·(rozbor možností) + 6·(s počtom mín) + 0,15·(kolá jednoduchého pravidla) − 10·(podiel políčok otvorených zadarmo cez nuly).

Úrovne logiky v hre: Ľahká (len úroveň 1, bez optimalizácie), Stredná (do 2, 1,5 s), Ťažká (do 4, 3,5 s), Extrémna (do 4, 10 s).
Tlačidlom „Play now“ / „Hrať hneď“ sa dá generovanie ukončiť skôr a hrať najťažšiu doteraz nájdenú mapu.
