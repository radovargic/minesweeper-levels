/* Mínolovka bez hádania / Minesweeper without guessing — používateľské rozhranie. */
(function () {
  'use strict';

  // Verzia aplikácie: pri vydaní zvýš spolu s ?v= v index.html a VERSION v sw.js.
  const APP_VERSION = 'v7', APP_DATE = '2026-12-28';

  const E = MinesEngineFactory();
  const $ = (id) => document.getElementById(id);

  // ================================================================ texty (EN / SK)
  const skPl = (n, one, few, many) => n === 1 ? one : (n >= 2 && n <= 4 ? few : many);
  const enPl = (n, one, many) => n === 1 ? one : many;

  // ikona Zdieľať v iOS (štvorec so šípkou hore)
  const SHARE_ICO = '<svg class="share-ico" viewBox="0 0 20 24" aria-hidden="true"><path d="M10 2v13M5.5 6.5 10 2l4.5 4.5M6.5 10H4v12h12V10h-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const T = {
    en: {
      docTitle: 'Minesweeper — No Guessing',
      title1: 'Minesweeper', title2: 'without guessing',
      subtitle: 'Every map can be solved by pure logic from the first click — and the generator looks for the hardest one.',
      settings: 'Settings', board: 'Board', width: 'Width', height: 'Height', mines: 'Mines', logic: 'Logic',
      pBeginner: 'Beginner 9×9, 10 mines', pIntermediate: 'Intermediate 16×16, 40 mines',
      pExpert: 'Expert 30×16, 99 mines', pCustom: 'Custom…',
      lv1: 'Level 1 – single numbers', lv2: 'Level 2 – pairs', lv3: 'Level 3 – triples',
      lv4: 'Level 4 – groups of four', lv5: 'Level 5 – groups of five', lv6: 'Level 6 – all arrangements',
      newGame: 'New game', newGameTitle: 'New game (N)',
      undo: 'Undo', undoTitle: 'Take back the last move (Z / Ctrl+Z)',
      hint: 'Hint', hintTitle: 'Hint (H)',
      minesLeft: 'Mines left', time: 'Time',
      genTitle: 'Generating a logically solvable map…', playNow: 'Play now', cancel: 'Cancel',
      statsTitle: 'Map difficulty', boardLabel: 'Game board',
      installSafari: `<b>Install as an app:</b> tap <b>⋯</b> next to the address → <b>Share</b> → <b>Add to Home Screen</b>.
        <span class="install-sub">Older iOS: the Share icon ${SHARE_ICO} in the bottom bar → Add to Home Screen.</span>`,
      installOther: `<b>Install as an app:</b> tap Share ${SHARE_ICO} in the address bar → <b>Add to Home Screen</b>.`,
      installClose: 'Close', verApp: 'app', verWeb: 'web',
      help: `<h2>Controls</h2><ul>
        <li><b>Touch:</b> <b>tap</b> – flag, <b>long press</b> – open a cell.</li>
        <li><b>Mouse:</b> <b>left click</b> – open a cell, <b>right click</b> or <b>Space</b> over a cell – flag.</li>
        <li>Tap or click on an open number – open its neighbours if the flag count matches.</li>
        <li><b>Undo</b> (<b>Z</b>) – take back the last move, even the one that hit a mine.</li>
        <li><b>H</b> – hint: shows one cell that is logically certain and why. <b>N</b> – new game.</li></ul>
        <h2>Logic levels</h2>
        <p>The level is the smallest number of revealed numbers you have to consider <i>together</i> to be sure about a cell.
        A map of level <i>N</i> can be solved from the first click using groups of at most <i>N</i> numbers, and at least one step needs exactly <i>N</i>.</p><ul>
        <li><b>Level 1</b> – single numbers are enough (missing mines are 0, or equal the number of hidden neighbours).</li>
        <li><b>Level 2</b> – also pairs of numbers (subsets and overlaps of their hidden neighbours).</li>
        <li><b>Level 3, 4, 5</b> – also groups of three, four or five neighbouring numbers: in every mine arrangement that fits the group, the cell has the same value.</li>
        <li><b>Level 6</b> – also checking every mine arrangement along the whole border, including the total number of remaining mines.</li></ul>`,
      stStart: 'Click any cell — the map is generated so that it can be solved from there without guessing.',
      stPlaying: 'Game on. The whole map can be solved by logic — no guessing needed.',
      stLost: 'Boom! That cell could not be deduced as safe. Press Undo (Z) to take the move back, or Hint (H) to see a safe cell.',
      stWon: (p) => `You won in ${p.t} s` +
        (p.hints ? `, hints: ${p.hints}` : ', no hints') + (p.undos ? `, undos: ${p.undos}` : '') + '! 🎉',
      errNomap: 'Could not find a map solvable without guessing. Try fewer mines.',
      errToomany: 'Too many mines for this board.',
      errInternal: 'Generator error: ',
      progFirst: (p) => `Looking for the first map solvable without guessing… (attempts: ${p.iter})`,
      progBest: (p) => `Hardest so far: score ${p.best}, needs level ${p.lvl}` + (p.lvl < p.target ? ` (looking for level ${p.target}…)` : ''),
      progIter: (p) => `Candidates examined: ${p.iter}`,
      statsNone: 'The map has not been generated yet.',
      stats: (p) => `This map needs <b>level ${p.lvl}</b>` +
        (p.lvl < p.target ? ` (a map needing level ${p.target} was not found in time)` : '') +
        ` · difficulty score <b>${p.score}</b> (first solvable map: ${p.first}, ${p.iter} candidates examined)<br>` +
        `Solver steps by level: ${p.steps.map((n, i) => `L${i + 1}: ${n}×`).join(' · ')}<br>` +
        `Cells opened for free (zeros): ${p.free} of ${p.safe} (start ${p.start})`,
      hintNone: 'No hint could be found.',
      levelNames: ['', 'single number', 'pair of numbers', 'three numbers', 'four numbers', 'five numbers', 'all arrangements'],
      levelLabel: (l, name) => `Level ${l}: ${name}`,
      hintText(h) {
        const d = h.data, m = (n) => n + ' ' + enPl(n, 'mine', 'mines'), c = (n) => n + ' ' + enPl(n, 'cell', 'cells');
        const what = h.mine ? 'is a mine' : 'is safe';
        let t = '';
        if (d.kind === 'l1') {
          t = !h.mine
            ? `The highlighted ${d.n} already has ${m(d.known)} around it (flagged or logically certain) — exactly its value. Its other hidden neighbours are safe.`
            : `The highlighted ${d.n} still needs ${m(d.need)} and has exactly ${d.unk} hidden ${enPl(d.unk, 'neighbour', 'neighbours')}, so ${d.unk === 1 ? 'it is a mine' : 'they are all mines'}.`;
        } else if (d.kind === 'l2') {
          const shared = `The blue ${d.nX} and the orange ${d.nY} share ${d.inter} hidden ${enPl(d.inter, 'neighbour', 'neighbours')}. `;
          t = shared + (!h.mine
            ? `The orange number still needs ${m(d.rY)} but has only ${c(d.yOnly)} outside the shared ones, so the shared cells hold at least ${m(d.lo)}. That covers everything the blue number needs (${d.rX}), so its other ${c(d.xOnly)} ${d.xOnly === 1 ? 'is' : 'are'} safe.`
            : `The shared cells can hold at most ${m(d.hi)}` + (d.hi === d.rY ? ` (the orange number needs only ${d.rY})` : '') +
              `. The blue number still needs ${d.rX}, so its remaining ${c(d.xOnly)} outside the shared area must be mines.`);
        } else if (d.kind === 'kset') {
          t = `Consider the ${['', '', '', 'three', 'four', 'five'][d.k]} highlighted numbers together: in every mine arrangement consistent with them, this cell ${what}. No smaller group of numbers is enough here.`;
        } else if (d.kind === 'enum' || d.kind === 'global') {
          t = 'No group of up to five numbers is enough here. Checking every mine arrangement consistent with the highlighted numbers' +
            (d.kind === 'global' ? ` and with the total of ${m(d.Mr)} remaining` : '') + `, this cell ${what} in all of them.`;
        } else if (d.kind === 'interior') {
          t = `Mine counting: ${m(d.Mr)} remain and every possible arrangement along the border ` +
            (h.mine ? `leaves exactly ${m(d.U)} for the other hidden cells, so they are all mines.`
                    : 'uses them all, so the cells away from the border are safe.');
        }
        if (h.wrongFlag) t += ' (You have a flag on it by mistake.)';
        return `Cell (row ${h.row}, column ${h.col}) ${what}. ` + t;
      },
      num: (x) => x.toFixed(1),
    },

    sk: {
      docTitle: 'Mínolovka bez hádania',
      title1: 'Mínolovka', title2: 'bez hádania',
      subtitle: 'Každá mapa je od prvého kliknutia riešiteľná čisto logicky — a generátor hľadá tú najťažšiu.',
      settings: 'Nastavenia', board: 'Plocha', width: 'Šírka', height: 'Výška', mines: 'Míny', logic: 'Logika',
      pBeginner: 'Začiatočník 9×9, 10 mín', pIntermediate: 'Pokročilý 16×16, 40 mín',
      pExpert: 'Expert 30×16, 99 mín', pCustom: 'Vlastná…',
      lv1: 'Úroveň 1 – jednotlivé čísla', lv2: 'Úroveň 2 – dvojice', lv3: 'Úroveň 3 – trojice',
      lv4: 'Úroveň 4 – štvorice', lv5: 'Úroveň 5 – pätice', lv6: 'Úroveň 6 – všetky rozloženia',
      newGame: 'Nová hra', newGameTitle: 'Nová hra (N)',
      undo: 'Späť', undoTitle: 'Vrátiť posledný ťah (Z / Ctrl+Z)',
      hint: 'Nápoveda', hintTitle: 'Nápoveda (H)',
      minesLeft: 'Zostávajúce míny', time: 'Čas',
      genTitle: 'Generujem logicky riešiteľnú mapu…', playNow: 'Hrať hneď', cancel: 'Zrušiť',
      statsTitle: 'Náročnosť mapy', boardLabel: 'Hracia plocha',
      installSafari: `<b>Nainštaluj si hru ako aplikáciu:</b> ťukni na <b>⋯</b> vedľa adresy → <b>Zdieľať</b> → <b>Pridať na plochu</b>.
        <span class="install-sub">Starší iOS: ikona Zdieľať ${SHARE_ICO} v dolnej lište → Pridať na plochu.</span>`,
      installOther: `<b>Nainštaluj si hru ako aplikáciu:</b> ťukni na Zdieľať ${SHARE_ICO} v adresnom riadku → <b>Pridať na plochu</b>.`,
      installClose: 'Zavrieť', verApp: 'aplikácia', verWeb: 'web',
      help: `<h2>Ovládanie</h2><ul>
        <li><b>Dotyk:</b> <b>krátke ťuknutie</b> – vlajka, <b>dlhé podržanie</b> – odkryť políčko.</li>
        <li><b>Myš:</b> <b>ľavý klik</b> – odkryť políčko, <b>pravý klik</b> alebo <b>medzerník</b> nad políčkom – vlajka.</li>
        <li>Ťuknutie alebo klik na odkryté číslo – odkryť okolie, ak sedí počet vlajok.</li>
        <li><b>Späť</b> (<b>Z</b>) – vráti posledný ťah, aj ten, ktorým ste trafili mínu.</li>
        <li><b>H</b> – nápoveda: ukáže jedno logicky isté políčko a prečo. <b>N</b> – nová hra.</li></ul>
        <h2>Úrovne logiky</h2>
        <p>Úroveň je najmenší počet odkrytých čísel, ktoré treba zobrať do úvahy <i>naraz</i>, aby bolo políčko isté.
        Mapa úrovne <i>N</i> sa dá od prvého kliknutia vyriešiť skupinami najviac <i>N</i> čísel a aspoň jeden krok potrebuje práve <i>N</i>.</p><ul>
        <li><b>Úroveň 1</b> – stačia jednotlivé čísla (chýbajúce míny = 0, alebo = počet neodkrytých susedov).</li>
        <li><b>Úroveň 2</b> – navyše dvojice čísel (podmnožiny a prekryvy ich neodkrytých susedov).</li>
        <li><b>Úroveň 3, 4, 5</b> – navyše skupiny troch, štyroch alebo piatich susedných čísel: v každom rozložení mín, ktoré sedí so skupinou, má políčko rovnakú hodnotu.</li>
        <li><b>Úroveň 6</b> – navyše rozbor všetkých rozložení mín na celej hranici vrátane celkového počtu zostávajúcich mín.</li></ul>`,
      stStart: 'Kliknite na ľubovoľné políčko — mapa sa vygeneruje tak, aby sa odtiaľ dala vyriešiť bez hádania.',
      stPlaying: 'Hra beží. Celá mapa sa dá vyriešiť logikou — žiadne hádanie.',
      stLost: 'Bum! Toto políčko sa nedalo logicky odvodiť ako bezpečné. Tlačidlom Späť (Z) ťah vrátite, Nápoveda (H) ukáže isté políčko.',
      stWon: (p) => `Vyhrali ste za ${p.t} s` +
        (p.hints ? `, nápovedy: ${p.hints}` : ' bez nápovedy') + (p.undos ? `, vrátené ťahy: ${p.undos}` : '') + '! 🎉',
      errNomap: 'Logicky riešiteľnú mapu sa nepodarilo nájsť. Skúste menej mín.',
      errToomany: 'Príliš veľa mín pre túto plochu.',
      errInternal: 'Chyba generátora: ',
      progFirst: (p) => `Hľadám prvú mapu riešiteľnú bez hádania… (pokusov: ${p.iter})`,
      progBest: (p) => `Najťažšia zatiaľ: skóre ${p.best}, potrebuje úroveň ${p.lvl}` + (p.lvl < p.target ? ` (hľadám úroveň ${p.target}…)` : ''),
      progIter: (p) => `Preskúmaných kandidátov: ${p.iter}`,
      statsNone: 'Mapa ešte nie je vygenerovaná.',
      stats: (p) => `Táto mapa potrebuje <b>úroveň ${p.lvl}</b>` +
        (p.lvl < p.target ? ` (mapu s úrovňou ${p.target} sa nepodarilo včas nájsť)` : '') +
        ` · skóre náročnosti <b>${p.score}</b> (prvá riešiteľná mapa: ${p.first}, preskúmaných ${p.iter} kandidátov)<br>` +
        `Kroky riešiča podľa úrovní: ${p.steps.map((n, i) => `Ú${i + 1}: ${n}×`).join(' · ')}<br>` +
        `Políčka otvorené zadarmo (nuly): ${p.free} z ${p.safe} (štart ${p.start})`,
      hintNone: 'Nápovedu sa nepodarilo nájsť.',
      levelNames: ['', 'jedno číslo', 'dvojica čísel', 'trojica čísel', 'štvorica čísel', 'pätica čísel', 'všetky rozloženia'],
      levelLabel: (l, name) => `Úroveň ${l}: ${name}`,
      hintText(h) {
        const d = h.data;
        const minW = (k) => k + ' ' + skPl(k, 'mína', 'míny', 'mín');
        const minAcc = (k) => k + ' ' + skPl(k, 'mínu', 'míny', 'mín');
        const pol = (k) => k + ' ' + skPl(k, 'políčko', 'políčka', 'políčok');
        const what = h.mine ? 'je mína' : 'je bezpečné';
        let t = '';
        if (d.kind === 'l1') {
          t = !h.mine
            ? `Zvýraznené číslo ${d.n} už má v okolí ${minAcc(d.known)} (označené alebo jednoznačne odvodené), teda presne toľko, koľko ukazuje. Jeho ostatné neodkryté susedné políčka sú bezpečné.`
            : `Zvýraznenému číslu ${d.n} chýba ešte ${minW(d.need)} a má presne ${d.unk} ${d.unk === 1 ? 'neodkryté susedné políčko' : 'neodkrytých susedov'}, ${d.unk === 1 ? 'takže je to mína.' : 'takže všetky sú míny.'}`;
        } else if (d.kind === 'l2') {
          const shared = `Modré číslo ${d.nX} a oranžové číslo ${d.nY} majú ${pol(d.inter)} spoločných neodkrytých susedov. `;
          t = shared + (!h.mine
            ? `Oranžové číslo potrebuje ešte ${minAcc(d.rY)}, ale mimo spoločných políčok má len ${pol(d.yOnly)}, preto je v spoločných políčkach aspoň ${minW(d.lo)}. To pokrýva všetko, čo potrebuje modré číslo (${d.rX}), takže jeho ostatné políčka (${d.xOnly}) sú bezpečné.`
            : `V spoločných políčkach môže byť najviac ${minW(d.hi)}` + (d.hi === d.rY ? ` (oranžové číslo potrebuje už len ${d.rY})` : '') +
              `. Modré číslo potrebuje ešte ${d.rX}, preto jeho zvyšné ${pol(d.xOnly)} mimo spoločných musia byť míny.`);
        } else if (d.kind === 'kset') {
          t = `Zoberte do úvahy ${['', '', '', 'tri', 'štyri', 'päť'][d.k]} zvýraznené čísla naraz: v každom rozložení mín, ktoré je s nimi v súlade, toto políčko ${what}. Menšia skupina čísel tu nestačí.`;
        } else if (d.kind === 'enum' || d.kind === 'global') {
          t = 'Žiadna skupina najviac piatich čísel tu nestačí. Rozbor všetkých rozložení mín, ktoré sú v súlade so zvýraznenými číslami' +
            (d.kind === 'global' ? ` a zároveň s celkovým počtom zostávajúcich mín (${d.Mr})` : '') + `, ukazuje, že toto políčko ${what} v každom z nich.`;
        } else if (d.kind === 'interior') {
          t = `Počítanie mín: zostáva ${minW(d.Mr)} a všetky možné rozloženia na hranici ` +
            (h.mine ? `nechávajú na ostatné neodkryté políčka práve ${minW(d.U)}, takže všetky sú míny.`
                    : 'ich spotrebujú celé, takže políčka mimo hranice sú bezpečné.');
        }
        if (h.wrongFlag) t += ' (Na tomto políčku máte vlajku omylom.)';
        return `Políčko (riadok ${h.row}, stĺpec ${h.col}) ${what}. ` + t;
      },
      num: (x) => x.toFixed(1).replace('.', ','),
    },
  };

  let lang = 'en';
  const L = () => T[lang];

  function applyLanguage() {
    const t = L();
    document.documentElement.lang = lang;
    document.title = t.docTitle;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t[el.dataset.i18n]; });
    document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t[el.dataset.i18nHtml]; });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t[el.dataset.i18nTitle]; });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t[el.dataset.i18nAria]); });
    $('board').setAttribute('aria-label', t.boardLabel);
    document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    renderStatus();
    renderStats();
    renderHintText();
    renderInstallTip();
    $('appVersion').textContent = `${APP_VERSION} · ${APP_DATE} · ${IS_STANDALONE ? t.verApp : t.verWeb}`;
    if (S.lastProgress) updateProgress(S.lastProgress);
  }

  // ================================================================ návod na inštaláciu (iPhone / iPad)
  // Safari na iOS nemá tlačidlo „Inštalovať“, preto sa ukáže krátky návod,
  // kým hra nebeží ako aplikácia z plochy a kým ho hráč nezavrie.
  const UA = navigator.userAgent;
  // iPadOS sa hlási ako Mac; odlíši ho dotyková obrazovka (Mac žiadnu nemá).
  const IS_IOS = !/Android/.test(UA) &&
    (/iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1));
  const IS_STANDALONE = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const IOS_OTHER_BROWSER = /CriOS|FxiOS|EdgiOS/.test(UA);
  let installForced = false;

  function installTipWanted() {
    if (installForced) return true;
    let dismissed = false;
    try { dismissed = localStorage.getItem('mlb-install-dismissed') === '1'; } catch (e) { /* ignore */ }
    return IS_IOS && !IS_STANDALONE && !dismissed;
  }

  function renderInstallTip() {
    const box = $('installTip');
    box.hidden = !installTipWanted();
    if (!box.hidden) $('installText').innerHTML = L()[IOS_OTHER_BROWSER ? 'installOther' : 'installSafari'];
  }

  function setLanguage(l) {
    lang = T[l] ? l : 'en';
    try { localStorage.setItem('mlb-lang', lang); } catch (e) { /* ignore */ }
    applyLanguage();
  }

  // ================================================================ stav hry
  const PRESETS = {
    beginner: { W: 9, H: 9, M: 10 },
    intermediate: { W: 16, H: 16, M: 40 },
    expert: { W: 30, H: 16, M: 99 },
  };
  // úroveň logiky → čas hľadania najťažšej mapy (ms); úroveň 5 je zriedkavá, preto dlhšie
  const LEVEL_TIME = [0, 1000, 1500, 2500, 3000, 6000, 4000];
  const LOGIC = {};
  for (let L = 1; L <= 6; L++) LOGIC[L] = { maxLevel: L, optimize: true, timeMs: LEVEL_TIME[L] };

  const S = {
    W: 30, H: 16, M: 99, logic: '2',
    phase: 'idle',          // idle | generating | playing | won | lost
    mines: null, counts: null, open: null, flag: null,
    nOpen: 0, nFlags: 0, start: -1, seed: 0, boom: -1,
    t0: 0, timer: 0, elapsed: 0, hints: 0, undos: 0,
    cells: [], hover: -1, hintMarks: [], history: [],
    status: null, genResult: null, lastHint: null, lastProgress: null,
  };

  // ================================================================ generovanie (Web Worker z Blobu)
  let worker = null, workerFailed = false, syncGen = null;

  function getWorker() {
    if (worker || workerFailed) return worker;
    try {
      const src = 'const E = (' + MinesEngineFactory.toString() + ')();\nE.workerMain(self);\n';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = (e) => onGenMessage(e.data);
      worker.onerror = () => {
        // napr. prehliadač nepovolí Worker pri file:// — generujeme v hlavnom vlákne
        workerFailed = true; worker = null;
        if (S.phase === 'generating') { S.phase = 'idle'; startGeneration(S.start); }
      };
    } catch (err) {
      workerFailed = true; worker = null;
    }
    return worker;
  }

  function startGeneration(start) {
    const lg = LOGIC[S.logic];
    S.seed = (Math.random() * 2 ** 32) >>> 0;
    const params = { W: S.W, H: S.H, M: S.M, start, seed: S.seed, ...lg };
    S.phase = 'generating'; S.start = start;
    showOverlay(true);
    updateProgress({ elapsed: 0, timeMs: lg.timeMs, iter: 0, hasBest: false });
    const w = getWorker();
    if (w) w.postMessage({ type: 'generate', params });
    else {
      // náhradné riešenie bez Workera: generovanie po kúskoch v hlavnom vlákne
      try { syncGen = new E.Generator(params); } catch (err) { onGenMessage({ type: 'done', status: { done: true, error: err.message } }); return; }
      const my = syncGen;
      const tick = () => {
        if (syncGen !== my) return;
        let st;
        try { st = my.step(40); } catch (err) { st = { done: true, error: 'internal: ' + (err.message || err) }; }
        onGenMessage({ type: st.done ? 'done' : 'progress', status: st });
        if (!st.done) setTimeout(tick, 0);
      };
      setTimeout(tick, 0);
    }
  }

  function onGenMessage(m) {
    if (S.phase !== 'generating') return;
    const st = m.status;
    if (m.type === 'progress') { updateProgress(st); return; }
    syncGen = null;
    S.lastProgress = null;
    showOverlay(false);
    if (st.error || !st.mines) {
      S.phase = 'idle';
      const e = st.error || 'nomap';
      setStatus(e === 'nomap' ? { key: 'errNomap' } : e === 'toomany' ? { key: 'errToomany' }
        : { key: 'errInternal', extra: e.replace(/^internal: /, '') }, 'lose');
      return;
    }
    S.mines = Uint8Array.from(st.mines);
    S.counts = E.computeCounts(E.geom(S.W, S.H), S.mines);
    S.genResult = st;
    S.phase = 'playing';
    renderStats();
    openArea(S.start);
    startTimer();
    setStatus({ key: 'stPlaying' });
    checkWin();
  }

  function finishGeneration() {
    if (worker) worker.postMessage({ type: 'finish' });
    else if (syncGen) syncGen.forceFinish = true;
  }
  function cancelGeneration() {
    if (worker) worker.postMessage({ type: 'cancel' });
    syncGen = null;
    showOverlay(false);
    newGame();
  }

  function updateProgress(st) {
    S.lastProgress = st;
    const t = L();
    const frac = st.timeMs > 0 ? Math.min(1, st.elapsed / st.timeMs) : (st.hasBest ? 1 : 0.15);
    $('progBar').style.width = (100 * frac).toFixed(1) + '%';
    const lines = [];
    if (!st.hasBest) lines.push(t.progFirst({ iter: st.iter || 0 }));
    else {
      lines.push(t.progBest({ best: t.num(st.bestScore), lvl: st.stats.maxLevel, target: st.target }));
      lines.push(t.progIter({ iter: st.iter }));
    }
    $('progText').innerHTML = lines.join('<br>');
  }

  function showOverlay(on) { $('overlay').hidden = !on; }

  function renderStats() {
    const t = L(), st = S.genResult;
    if (!st) { $('statsText').textContent = t.statsNone; return; }
    const s = st.stats;
    $('statsText').innerHTML = t.stats({
      lvl: s.maxLevel, target: st.target, score: t.num(st.bestScore), first: t.num(st.firstScore), iter: st.iter,
      steps: [s.n1, s.n2, s.n3, s.n4, s.n5, s.n6],
      free: s.startOpen + s.flood, safe: S.W * S.H - S.M, start: s.startOpen,
    });
  }

  // ================================================================ hra
  function newGame() {
    readSettings();
    if (worker && S.phase === 'generating') worker.postMessage({ type: 'cancel' });
    syncGen = null;
    stopTimer();
    const N = S.W * S.H;
    Object.assign(S, {
      phase: 'idle', mines: null, counts: null, open: new Uint8Array(N), flag: new Uint8Array(N),
      nOpen: 0, nFlags: 0, start: -1, boom: -1, elapsed: 0, hints: 0, undos: 0, hover: -1,
      history: [], genResult: null, lastProgress: null,
    });
    clearHint();
    showOverlay(false);
    buildBoard();
    updateCounters();
    updateUndo();
    $('face').textContent = '🙂';
    renderStats();
    setStatus({ key: 'stStart' });
  }

  function readSettings() {
    const p = $('preset').value;
    if (p === 'custom') {
      const W = clamp(+$('cw').value || 30, 5, 60), H = clamp(+$('ch').value || 16, 5, 40);
      const M = clamp(+$('cm').value || 1, 1, W * H - 9);
      $('cw').value = W; $('ch').value = H; $('cm').value = M;
      Object.assign(S, { W, H, M });
    } else Object.assign(S, PRESETS[p]);
    S.logic = $('logic').value;
    try { localStorage.setItem('mlb-settings', JSON.stringify({ p, W: S.W, H: S.H, M: S.M, logic: S.logic })); } catch (e) { /* ignore */ }
  }

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('mlb-settings') || 'null');
      if (!s && Math.min(screen.width, screen.height) < 600) $('preset').value = 'beginner';   // telefón: väčšie políčka
      if (s) {
        if (s.p) $('preset').value = s.p;
        if (LOGIC[s.logic]) $('logic').value = s.logic;
        if (s.p === 'custom') { $('cw').value = s.W; $('ch').value = s.H; $('cm').value = s.M; }
      }
      lang = localStorage.getItem('mlb-lang') || 'en';
      if (!T[lang]) lang = 'en';
    } catch (e) { /* ignore */ }
    $('customBox').hidden = $('preset').value !== 'custom';
  }

  const clamp = (x, a, b) => Math.max(a, Math.min(b, Math.round(x)));

  function buildBoard() {
    const b = $('board');
    b.innerHTML = '';
    fitCellSize();
    b.style.setProperty('--cols', S.W);
    document.querySelector('.bar').style.setProperty('--cols', S.W);
    const frag = document.createDocumentFragment();
    S.cells = [];
    for (let i = 0; i < S.W * S.H; i++) {
      const d = document.createElement('div');
      d.className = 'cell';
      d.dataset.i = i;
      frag.appendChild(d);
      S.cells.push(d);
    }
    b.appendChild(frag);
  }

  function fitCellSize() {
    const avail = Math.min(window.innerWidth, 1100) - 60;
    const size = Math.max(16, Math.min(32, Math.floor(avail / S.W)));
    document.documentElement.style.setProperty('--cell', size + 'px');
  }

  function neighbors(i) {
    const g = E.geom(S.W, S.H), r = [];
    for (let p = g.ns[i]; p < g.ns[i + 1]; p++) r.push(g.nl[p]);
    return r;
  }

  function renderCell(i) {
    const d = S.cells[i];
    let cls = 'cell', txt = '';
    const ended = S.phase === 'lost';
    if (S.open[i]) {
      const n = S.counts[i];
      cls += ' open';
      if (n) { cls += ' n' + n; txt = String(n); }
    } else if (ended && S.mines[i] && !S.flag[i]) {
      cls += ' open mine' + (i === S.boom ? ' boom' : '');
    } else if (ended && S.flag[i] && !S.mines[i]) {
      cls += ' open wrong';
    } else if (S.flag[i]) cls += ' flag';
    d.className = cls;
    d.textContent = txt;
  }
  function renderAll() { for (let i = 0; i < S.cells.length; i++) renderCell(i); }

  // ---------------------------------------------------------------- história ťahov (Späť)
  function snapshot() {
    S.history.push({ open: S.open.slice(), flag: S.flag.slice(), nOpen: S.nOpen, nFlags: S.nFlags });
    if (S.history.length > 1000) S.history.shift();
  }

  function undo() {
    if (!S.history.length || (S.phase !== 'playing' && S.phase !== 'lost')) return;
    const h = S.history.pop();
    const wasLost = S.phase === 'lost';
    S.open = h.open; S.flag = h.flag; S.nOpen = h.nOpen; S.nFlags = h.nFlags;
    S.phase = 'playing'; S.boom = -1; S.undos++;
    renderAll();
    clearHint();
    if (wasLost) { resumeTimer(); $('face').textContent = '🙂'; }
    setStatus({ key: 'stPlaying' });
    updateCounters();
    updateUndo();
  }

  function updateUndo() {
    $('undoBtn').disabled = !S.history.length || (S.phase !== 'playing' && S.phase !== 'lost');
  }

  // ---------------------------------------------------------------- ťahy
  // Odkryje políčko (a oblasť núl). Vráti false, ak to bola mína.
  function openArea(i) {
    if (S.open[i] || S.flag[i]) return true;
    if (S.mines[i]) return false;
    const stack = [i];
    S.open[i] = 1; S.nOpen++; renderCell(i);
    while (stack.length) {
      const x = stack.pop();
      if (S.counts[x] !== 0) continue;
      for (const y of neighbors(x)) {
        if (S.open[y]) continue;
        if (S.flag[y]) { S.flag[y] = 0; S.nFlags--; }
        S.open[y] = 1; S.nOpen++; renderCell(y);
        stack.push(y);
      }
    }
    return true;
  }

  function doOpen(i) {
    if (S.open[i] || S.flag[i]) return;
    snapshot();
    if (!openArea(i)) lose(i);
    afterMove();
  }

  function doChord(i) {
    const nb = neighbors(i);
    if (nb.filter(j => S.flag[j]).length !== S.counts[i]) return;
    const targets = nb.filter(j => !S.open[j] && !S.flag[j]);
    if (!targets.length) return;
    snapshot();
    let hit = -1;
    for (const j of targets) if (!openArea(j) && hit < 0) hit = j;
    if (hit >= 0) lose(hit);
    afterMove();
  }

  function doFlag(i) {
    if (S.phase !== 'playing' || S.open[i]) return;
    snapshot();
    S.flag[i] ^= 1;
    S.nFlags += S.flag[i] ? 1 : -1;
    renderCell(i);
    afterMove();
  }

  function afterMove() {
    clearHint();
    checkWin();
    updateCounters();
    updateUndo();
  }

  function leftClick(i) {
    if (S.phase === 'idle') { startGeneration(i); return; }
    if (S.phase !== 'playing') return;
    if (S.open[i]) { if (S.counts[i] > 0) doChord(i); }
    else if (!S.flag[i]) doOpen(i);
  }

  function checkWin() {
    if (S.phase !== 'playing') return;
    if (S.nOpen === S.W * S.H - S.M) {
      S.phase = 'won';
      stopTimer();
      for (let i = 0; i < S.mines.length; i++) if (S.mines[i] && !S.flag[i]) { S.flag[i] = 1; S.nFlags++; renderCell(i); }
      $('face').textContent = '😎';
      updateCounters();
      updateUndo();
      setStatus({ key: 'stWon', params: { elapsed: S.elapsed, hints: S.hints, undos: S.undos } }, 'win');
    }
  }

  function lose(i) {
    S.phase = 'lost';
    S.boom = i;
    stopTimer();
    renderAll();
    $('face').textContent = '😵';
    setStatus({ key: 'stLost' }, 'lose');
  }

  // ================================================================ nápoveda
  function showHint() {
    if (S.phase !== 'playing') return;
    clearHint();
    let h = null;
    try { h = E.hint(S.W, S.H, S.M, S.open, S.counts.map((c, i) => S.open[i] ? c : 0), S.flag); }
    catch (err) { h = null; }
    S.lastHint = h || 'none';
    $('hintBox').hidden = false;
    if (h) {
      S.hints++;
      const mark = (i, cls) => { S.cells[i].classList.add(...cls.split(' ')); S.hintMarks.push([i, cls]); };
      for (const i of h.srcA) mark(i, 'hint-src');
      for (const i of h.srcB) mark(i, 'hint-src-b');
      mark(h.cell, h.mine ? 'hint-target hint-mine' : 'hint-target');
    }
    renderHintText();
  }

  function renderHintText() {
    const h = S.lastHint, box = $('hintBox'), t = L();
    if (!h || box.hidden) return;
    if (h === 'none') { box.textContent = t.hintNone; return; }
    box.innerHTML = '<span class="lvl">' + escapeHtml(t.levelLabel(h.level, t.levelNames[h.level])) + '</span>' + escapeHtml(t.hintText(h));
  }

  function clearHint() {
    for (const [i, cls] of S.hintMarks) if (S.cells[i]) S.cells[i].classList.remove(...cls.split(' '));
    S.hintMarks = [];
    S.lastHint = null;
    $('hintBox').hidden = true;
  }

  const escapeHtml = (s) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // ================================================================ čas, počítadlá, stav
  function startTimer() { S.elapsed = 0; resumeTimer(); }
  function resumeTimer() {
    clearInterval(S.timer);
    S.t0 = performance.now() - S.elapsed;
    S.timer = setInterval(() => { S.elapsed = performance.now() - S.t0; updateCounters(); }, 250);
  }
  function stopTimer() {
    if (S.timer) { S.elapsed = performance.now() - S.t0; clearInterval(S.timer); S.timer = 0; }
  }
  function updateCounters() {
    const left = S.M - S.nFlags;
    $('minesLeft').textContent = (left < 0 ? '-' : '') + String(Math.abs(left)).padStart(3, '0');
    $('time').textContent = String(Math.min(999, Math.floor(S.elapsed / 1000))).padStart(3, '0');
  }

  function setStatus(msg, cls) { S.status = { ...msg, cls: cls || '' }; renderStatus(); }
  function renderStatus() {
    const m = S.status, el = $('status'), t = L();
    if (!m) return;
    let text = t[m.key];
    if (m.key === 'stWon') text = t.stWon({ t: t.num(m.params.elapsed / 1000), hints: m.params.hints, undos: m.params.undos });
    else if (m.extra) text += m.extra;
    el.textContent = text;
    el.className = 'status' + (m.cls ? ' ' + m.cls : '');
  }

  // ================================================================ vstup
  const board = $('board');
  const cellOf = (e) => { const t = e.target.closest('.cell'); return t ? +t.dataset.i : -1; };
  let longTimer = 0, longFired = false, lastPointer = 'mouse';
  // Dotyk: krátke ťuknutie = vlajka, dlhé podržanie = odkrytie. Myš: ľavý klik = odkrytie, pravý = vlajka.

  board.addEventListener('pointerdown', (e) => {
    lastPointer = e.pointerType;
    longFired = false;
    if (e.pointerType !== 'mouse') {
      const i = cellOf(e);
      clearTimeout(longTimer);
      if (i >= 0) longTimer = setTimeout(() => {
        longFired = true;
        if (S.phase === 'playing' && !S.open[i] && !S.flag[i] && navigator.vibrate) navigator.vibrate(25);
        leftClick(i);
      }, 420);
    }
  });
  const cancelLong = () => clearTimeout(longTimer);
  board.addEventListener('pointerup', cancelLong);
  board.addEventListener('pointercancel', cancelLong);
  board.addEventListener('pointerleave', cancelLong);
  board.addEventListener('click', (e) => {
    if (longFired) { longFired = false; return; }
    const i = cellOf(e);
    if (i < 0) return;
    if (lastPointer !== 'mouse' && S.phase === 'playing' && !S.open[i]) doFlag(i);
    else leftClick(i);
  });
  board.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (lastPointer !== 'mouse') return;   // dotyk rieši dlhé podržanie
    const i = cellOf(e);
    if (i >= 0) doFlag(i);
  });
  board.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    const i = cellOf(e);
    if (i >= 0 && S.phase === 'playing' && S.open[i]) doChord(i);
  });
  board.addEventListener('mouseover', (e) => { S.hover = cellOf(e); });
  board.addEventListener('mouseleave', () => { S.hover = -1; });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea')) return;
    if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ' && S.hover >= 0) { e.preventDefault(); doFlag(S.hover); }
    else if (e.key === 'h' || e.key === 'H') showHint();
    else if (e.key === 'n' || e.key === 'N') newGame();
    else if (e.key === 'z' || e.key === 'Z') undo();
  });

  $('preset').addEventListener('change', () => { $('customBox').hidden = $('preset').value !== 'custom'; newGame(); });
  for (const id of ['cw', 'ch', 'cm']) $(id).addEventListener('change', newGame);
  $('logic').addEventListener('change', newGame);
  $('newGame').addEventListener('click', newGame);
  $('undoBtn').addEventListener('click', undo);
  $('hintBtn').addEventListener('click', showHint);
  $('playNow').addEventListener('click', finishGeneration);
  $('cancelGen').addEventListener('click', cancelGeneration);
  $('installClose').addEventListener('click', () => {
    installForced = false;
    try { localStorage.setItem('mlb-install-dismissed', '1'); } catch (e) { /* ignore */ }
    renderInstallTip();
  });
  document.querySelectorAll('.lang-btn').forEach(b => b.addEventListener('click', () => setLanguage(b.dataset.lang)));
  window.addEventListener('resize', () => { fitCellSize(); });

  loadSettings();
  newGame();
  applyLanguage();

  // na ladenie / testy z konzoly
  window.__mlb = { S, E, undo, setLanguage, showInstallTip: () => { installForced = true; renderInstallTip(); } };
})();
