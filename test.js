// Testy enginu: node test.js [počet_seedov]
// 1) Úrovne dedukcie: na malých plochách porovná riešič s hrubou silou.
//    Pre každé políčko hrubou silou zistí najmenší počet čísel, ktoré ho spolu dokážu,
//    a overí, že riešič vráti presne políčka s najmenšou úrovňou (1–5), inak úplný rozbor (6).
// 2) Generátor: Expert mapy pre každú úroveň — riešič ich dohrá bez hádania a mapa
//    potrebuje práve zvolenú úroveň.
'use strict';
const E = require('./solver.js');
const { View, buildConstraints, deduce, findL1, findL2, Deds, UNK, OPEN } = E._internal;

function assert(c, msg) { if (!c) { console.error('ZLYHANIE: ' + msg); process.exitCode = 1; throw new Error(msg); } }

// Všetky podmnožiny {0..m-1} veľkosti k.
function* subsets(m, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i < m; i++) { acc.push(i); yield* subsets(m, k, i + 1, acc); acc.pop(); }
}

// Hrubou silou: ktoré políčka sú určené obmedzeniami skupiny S (bez globálneho počtu)?
function determinedBy(cons, S) {
  const cells = [...new Set(S.flatMap(j => cons[j].cells))];
  const pos = new Map(cells.map((c, i) => [c, i]));
  const canM = new Uint8Array(cells.length), canS = new Uint8Array(cells.length);
  for (let mask = 0; mask < (1 << cells.length); mask++) {
    let ok = true;
    for (const j of S) {
      let s = 0; for (const c of cons[j].cells) s += (mask >> pos.get(c)) & 1;
      if (s !== cons[j].r) { ok = false; break; }
    }
    if (!ok) continue;
    for (let i = 0; i < cells.length; i++) { if ((mask >> i) & 1) canM[i] = 1; else canS[i] = 1; }
  }
  const res = new Map();
  cells.forEach((c, i) => { if (!(canM[i] && canS[i])) res.set(c, !!canM[i]); });
  return res;
}

function levelTest(trials) {
  const rng = E.mulberry32(4242);
  const hist = [0, 0, 0, 0, 0, 0, 0];
  let done = 0;
  for (let t = 0; t < trials; t++) {
    const W = 4 + Math.floor(rng() * 3), H = 4 + Math.floor(rng() * 2), g = E.geom(W, H), N = g.N;
    const M = 2 + Math.floor(rng() * (N / 4));
    const mines = new Uint8Array(N);
    for (let k = 0; k < M;) { const i = Math.floor(rng() * N); if (!mines[i]) { mines[i] = 1; k++; } }
    const counts = E.computeCounts(g, mines);
    const v = new View(g, M);
    for (let i = 0; i < N; i++) if (!mines[i] && rng() < 0.5) { v.st[i] = OPEN; v.num[i] = counts[i]; v.nOpen++; }
    const unk = []; for (let i = 0; i < N; i++) if (v.st[i] === UNK) unk.push(i);
    if (unk.length > 16) continue;
    const cons = buildConstraints(v);
    if (cons.length > 12) continue;
    // väčšinu stavov riešiteľných 1–2 číslami preskočíme, aby sa testovali hlavne vyššie úrovne
    if (rng() < 0.97 && (findL1(cons, new Deds()).list.length || findL2(v, cons, true, new Deds()).list.length)) continue;

    // najmenšia skupina čísel pre každé políčko (do veľkosti 5)
    const minK = new Map(), valOf = new Map();
    for (let k = 1; k <= Math.min(5, cons.length); k++)
      for (const S of subsets(cons.length, k))
        for (const [c, mine] of determinedBy(cons, S)) if (!minK.has(c)) { minK.set(c, k); valOf.set(c, mine); }
    // úplný rozbor: lokálne (všetky čísla) a globálne (aj s počtom mín)
    const local = determinedBy(cons, cons.map((_, j) => j));
    const canM = new Uint8Array(N), canS = new Uint8Array(N);
    for (let mask = 0; mask < (1 << unk.length); mask++) {
      let cnt = 0; const cfg = new Uint8Array(N);
      unk.forEach((c, b) => { if ((mask >> b) & 1) { cfg[c] = 1; cnt++; } });
      if (cnt !== M) continue;
      let ok = true;
      for (const C of cons) { let s = 0; for (const c of C.cells) s += cfg[c]; if (s !== C.r) { ok = false; break; } }
      if (!ok) continue;
      for (const c of unk) { if (cfg[c]) canM[c] = 1; else canS[c] = 1; }
    }
    const global = new Map();
    for (const c of unk) if (!(canM[c] && canS[c])) global.set(c, !!canM[c]);

    // očakávaný výsledok
    let expLevel = 0, expect = new Map();
    if (minK.size) {
      expLevel = Math.min(...minK.values());
      for (const [c, k] of minK) if (k === expLevel) expect.set(c, valOf.get(c));
    } else if (local.size) { expLevel = 6; expect = local; }
    else if (global.size) { expLevel = 6; expect = global; }

    const r = deduce(v, cons, 6, false);
    assert(r.level === expLevel, `trial ${t}: úroveň ${r.level}, očakávaná ${expLevel}`);
    const got = new Map(r.list.map(d => [d.cell, d.mine]));
    assert(got.size === expect.size, `trial ${t}: počet dedukcií ${got.size}, očakávaný ${expect.size} (úroveň ${expLevel})`);
    for (const [c, mine] of expect) assert(got.get(c) === mine, `trial ${t}: políčko ${c} chýba alebo má zlú hodnotu`);
    for (const [c, mine] of got) if (global.has(c)) assert(global.get(c) === mine, `trial ${t}: nesprávna dedukcia ${c}`);
    hist[expLevel]++; done++;
  }
  console.log(`Úrovne vs. hrubá sila: ${done} stavov OK; rozdelenie podľa najnižšej úrovne ` +
    `(0 = nič isté): ${hist.map((n, k) => k + ':' + n).join('  ')}`);
}

function genTest(seeds, level, timeMs) {
  const W = 30, H = 16, M = 99, g = E.geom(W, H), rows = [];
  for (let s = 1; s <= seeds; s++) {
    const rng = E.mulberry32(s * 7919);
    const start = Math.floor(rng() * g.N);
    const t0 = Date.now();
    const st = E.generateSync({ W, H, M, start, seed: s, maxLevel: level, optimize: true, timeMs });
    const ms = Date.now() - t0;
    assert(!st.error, 'generátor: ' + st.error);
    const mines = Uint8Array.from(st.mines);
    assert(mines.reduce((a, b) => a + b, 0) === M, 'počet mín');
    const zone = E.startZone(g, start);
    for (let i = 0; i < g.N; i++) assert(!(zone[i] && mines[i]), 'mína v štartovej zóne');
    // nezávislé overenie: riešič dohrá mapu od štartu bez hádania a nepotrebuje vyššiu úroveň
    const res = E.solve(g, mines, E.computeCounts(g, mines), start, M, level, false);
    assert(res.solved, `seed ${s}: mapa nie je riešiteľná na úrovni ${level}`);
    rows.push({ ms, score: st.bestScore, reached: res.stats.maxLevel === level ? 1 : 0, ...res.stats });
  }
  const avg = k => (rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(1);
  console.log(`Úroveň ${level}: ${rows.length} máp riešiteľných | potrebuje úroveň ${level}: ${rows.reduce((a, r) => a + r.reached, 0)}/${rows.length} | ` +
    `čas ${avg('ms')} ms | skóre ${avg('score')} | kroky L1–L6: ${['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map(avg).join(' / ')} | zadarmo ${avg('flood')}+${avg('startOpen')}`);
}

const n = +process.argv[2] || 4;
levelTest(+process.argv[3] || 40000);
const TIMES = [0, 1000, 1500, 2500, 3000, 6000, 4000];
for (let L = 1; L <= 6; L++) genTest(n, L, TIMES[L]);
