// Testy enginu: node test.js [počet seedov]
// 1) Presnosť dedukcií: na malých plochách porovná riešič s hrubou silou (všetky rozloženia mín).
// 2) Generátor: Expert mapy pre viac seedov — riešič ich dohrá bez hádania, čas, náročnosť.
'use strict';
const E = require('./solver.js');
const { View, buildConstraints, findLevel, UNK, OPEN, MINE } = E._internal;

function assert(c, msg) { if (!c) { console.error('ZLYHANIE: ' + msg); process.exitCode = 1; throw new Error(msg); } }

// ---------- 1) hrubá sila na malých plochách
function bruteTest(trials) {
  const rng = E.mulberry32(12345);
  let checked = 0, deds = 0;
  for (let t = 0; t < trials; t++) {
    const W = 4 + Math.floor(rng() * 2), H = 4, g = E.geom(W, H), N = g.N;
    const M = 2 + Math.floor(rng() * 5);
    const mines = new Uint8Array(N);
    let k = 0;
    while (k < M) { const i = Math.floor(rng() * N); if (!mines[i]) { mines[i] = 1; k++; } }
    const counts = E.computeCounts(g, mines);
    const v = new View(g, M);
    for (let i = 0; i < N; i++) if (!mines[i] && rng() < 0.45) { v.st[i] = OPEN; v.num[i] = counts[i]; v.nOpen++; }
    // pravdivé možnosti hrubou silou (s globálnym počtom)
    const unk = []; for (let i = 0; i < N; i++) if (v.st[i] === UNK) unk.push(i);
    const canM = new Uint8Array(N), canS = new Uint8Array(N);
    const canMl = new Uint8Array(N), canSl = new Uint8Array(N); // bez globálneho počtu (len hranica)
    const frontier = new Set(); for (const c of buildConstraints(v)) for (const x of c.cells) frontier.add(x);
    for (let mask = 0; mask < (1 << unk.length); mask++) {
      const cfg = new Uint8Array(N);
      let cnt = 0;
      unk.forEach((c, b) => { if (mask >> b & 1) { cfg[c] = 1; cnt++; } });
      let ok = true;
      for (let i = 0; i < N && ok; i++) if (v.st[i] === OPEN) {
        let s = 0; for (let p = g.ns[i]; p < g.ns[i + 1]; p++) s += cfg[g.nl[p]];
        if (s !== v.num[i]) ok = false;
      }
      if (!ok) continue;
      // lokálne: obmedzenia splnené (počet mín ignorujeme) — len pre hraničné políčka
      for (const c of unk) if (frontier.has(c)) { if (cfg[c]) canMl[c] = 1; else canSl[c] = 1; }
      if (cnt !== M) continue;
      for (const c of unk) { if (cfg[c]) canM[c] = 1; else canS[c] = 1; }
    }
    const cons = buildConstraints(v);
    const seen = new Map();
    for (let lvl = 1; lvl <= 4; lvl++) {
      const ds = findLevel(v, cons, lvl, false);
      for (const d of ds.list) {
        deds++;
        if (d.mine) assert(!canS[d.cell], `úroveň ${lvl}: políčko ${d.cell} označené ako mína, ale môže byť bezpečné (trial ${t})`);
        else assert(!canM[d.cell], `úroveň ${lvl}: políčko ${d.cell} označené ako bezpečné, ale môže byť mína (trial ${t})`);
        seen.set(d.cell, d.mine);
      }
    }
    // úplnosť: úroveň 3 musí nájsť všetko, čo je lokálne isté; úroveň 4 všetko globálne isté
    const l3 = findLevel(v, cons, 3, false).list;
    const l3set = new Set(l3.map(d => d.cell));
    for (const c of frontier) if (!(canMl[c] && canSl[c])) assert(l3set.has(c), `úroveň 3 nenašla lokálne isté políčko ${c} (trial ${t})`);
    if (!l3.length) {
      const l4set = new Set(findLevel(v, cons, 4, false).list.map(d => d.cell));
      for (const c of unk) if (!(canM[c] && canS[c])) assert(l4set.has(c), `úroveň 4 nenašla globálne isté políčko ${c} (trial ${t})`);
    }
    checked++;
  }
  console.log(`Hrubá sila: ${checked} náhodných stavov, ${deds} dedukcií — všetky správne, úroveň 3/4 úplná.`);
}

// ---------- 2) generátor
function genTest(seeds, logic) {
  const W = 30, H = 16, M = 99, g = E.geom(W, H);
  const rows = [];
  for (let s = 1; s <= seeds; s++) {
    const rng = E.mulberry32(s * 7919);
    const start = Math.floor(rng() * g.N);
    const t0 = Date.now();
    const st = E.generateSync({ W, H, M, start, seed: s, ...logic });
    const ms = Date.now() - t0;
    assert(!st.error, 'generátor: ' + st.error);
    const mines = Uint8Array.from(st.mines);
    assert(mines.reduce((a, b) => a + b, 0) === M, 'počet mín');
    const zone = E.startZone(g, start);
    for (let i = 0; i < g.N; i++) assert(!(zone[i] && mines[i]), 'mína v štartovej zóne');
    // nezávislé overenie: riešič dohrá mapu od štartu bez hádania (pri chybe dedukcie by vyhodil výnimku)
    const counts = E.computeCounts(g, mines);
    const res = E.solve(g, mines, counts, start, M, logic.maxLevel, false);
    assert(res.solved, `seed ${s}: mapa nie je riešiteľná bez hádania`);
    rows.push({ seed: s, ms, score: +st.bestScore.toFixed(2), first: +st.firstScore.toFixed(2), iter: st.iter, ...res.stats });
  }
  return rows;
}

function summary(name, rows) {
  const avg = k => (rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(2);
  console.log(`${name}: ${rows.length} máp OK | čas ${avg('ms')} ms | skóre ${avg('score')} (prvá riešiteľná ${avg('first')}) | ` +
    `L1 kolá ${avg('n1')}, L2 ${avg('n2')}, L3 ${avg('n3')}, L4 ${avg('n4')}, štart ${avg('startOpen')}, flood ${avg('flood')} | iterácií ${avg('iter')}`);
}

const n = +process.argv[2] || 10;
bruteTest(3000);
summary('Ľahká (L1, bez optimalizácie)', genTest(n, { maxLevel: 1, optimize: false, timeMs: 0 }));
summary('Náhodná riešiteľná (L1–4, bez optimalizácie)', genTest(n, { maxLevel: 4, optimize: false, timeMs: 0 }));
summary('Stredná (L1–2, 1,5 s)', genTest(Math.min(n, 5), { maxLevel: 2, optimize: true, timeMs: 1500 }));
summary('Ťažká (L1–4, 3 s)', genTest(n, { maxLevel: 4, optimize: true, timeMs: 3000 }));
