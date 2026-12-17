/*
 * Mínolovka bez hádania — logický riešič a generátor.
 *
 * Celý engine je jedna funkcia (MinesEngineFactory), aby sa dal spustiť:
 *   - priamo v prehliadači (<script src="solver.js">),
 *   - vo Web Workeri vytvorenom z Blobu (funguje aj pri otvorení zo súboru file://),
 *   - v Node.js (require('./solver.js')) na testy.
 *
 * Úrovne dedukcie (úroveň = najmenší počet čísel, ktoré treba zobrať do úvahy naraz):
 *   1 — jedno číslo (chýbajúce míny = 0, alebo = počet neodkrytých susedov),
 *   2 — dvojica čísel (podmnožiny a prekryvy ich neodkrytých susedov),
 *   3, 4, 5 — súvislá skupina 3, 4, resp. 5 čísel: v každom rozložení mín, ktoré je v súlade
 *             s týmito číslami, má políčko rovnakú hodnotu (a žiadna menšia skupina nestačí),
 *   6 — všetky rozloženia mín na celej hranici (po komponentoch), vrátane celkového počtu mín.
 */
function MinesEngineFactory() {
  'use strict';

  const UNK = 0, OPEN = 1, MINE = 2;
  const now = (typeof performance !== 'undefined' && performance.now)
    ? () => performance.now() : () => Date.now();

  // ---------------------------------------------------------------- náhoda
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- geometria
  const geomCache = new Map();
  function geom(W, H) {
    const key = W + 'x' + H;
    if (geomCache.has(key)) return geomCache.get(key);
    const N = W * H, ns = new Int32Array(N + 1), list = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      ns[y * W + x] = list.length;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < W && yy >= 0 && yy < H) list.push(yy * W + xx);
      }
    }
    ns[N] = list.length;
    const g = { W, H, N, ns, nl: Int32Array.from(list) };
    geomCache.set(key, g);
    return g;
  }

  function computeCounts(g, mines) {
    const c = new Int8Array(g.N);
    for (let i = 0; i < g.N; i++) {
      if (!mines[i]) continue;
      for (let p = g.ns[i]; p < g.ns[i + 1]; p++) c[g.nl[p]]++;
    }
    return c;
  }

  function startZone(g, start) {
    const z = new Uint8Array(g.N);
    z[start] = 1;
    for (let p = g.ns[start]; p < g.ns[start + 1]; p++) z[g.nl[p]] = 1;
    return z;
  }

  // ---------------------------------------------------------------- pohľad riešiča
  function View(g, M) {
    this.g = g; this.M = M;
    this.st = new Uint8Array(g.N);   // UNK / OPEN / MINE (odvodená mína)
    this.num = new Int8Array(g.N);
    this.nOpen = 0; this.nMine = 0;
  }

  // Obmedzenie = odkryté číslo s aspoň jedným neodkrytým susedom.
  function buildConstraints(v) {
    const g = v.g, cons = [];
    for (let i = 0; i < g.N; i++) {
      if (v.st[i] !== OPEN) continue;
      let r = v.num[i], cells = null;
      for (let p = g.ns[i]; p < g.ns[i + 1]; p++) {
        const j = g.nl[p];
        if (v.st[j] === MINE) r--;
        else if (v.st[j] === UNK) (cells || (cells = [])).push(j);
      }
      if (cells) {
        if (r < 0 || r > cells.length) throw new Error('Nekonzistentný stav pri čísle ' + i);
        cons.push({ src: i, cells, r });
      }
    }
    return cons;
  }

  // Zbierka dedukcií bez duplicít.
  function Deds() { this.list = []; this.seen = new Map(); }
  Deds.prototype.add = function (cell, mine, level, info) {
    const prev = this.seen.get(cell);
    if (prev !== undefined) {
      if (prev !== mine) throw new Error('Protichodné dedukcie pre políčko ' + cell);
      return;
    }
    this.seen.set(cell, mine);
    this.list.push({ cell, mine, level, info });
  };

  // ---------------------------------------------------------------- úroveň 1
  function findL1(cons, out) {
    for (const c of cons) {
      if (c.r === 0) for (const x of c.cells) out.add(x, false, 1, { kind: 'l1', c });
      else if (c.r === c.cells.length) for (const x of c.cells) out.add(x, true, 1, { kind: 'l1', c });
    }
    return out;
  }

  // ---------------------------------------------------------------- úroveň 2
  // Pre dvojicu čísel A, B so spoločnými neodkrytými políčkami I je presný rozsah
  // počtu mín v I: [lo, hi]. Z neho plynie počet mín v A\B a B\A.
  function findL2(v, cons, firstOnly, out) {
    const N = v.g.N, cc = new Array(N);
    for (let ci = 0; ci < cons.length; ci++)
      for (const x of cons[ci].cells) (cc[x] || (cc[x] = [])).push(ci);
    const markA = new Int32Array(N), markB = new Int32Array(N);
    const seen = new Int32Array(cons.length).fill(-1);
    let stampB = 0;
    for (let ai = 0; ai < cons.length; ai++) {
      const A = cons[ai];
      for (const x of A.cells) markA[x] = ai + 1;
      for (const x of A.cells) for (const bi of cc[x]) {
        if (bi === ai || seen[bi] === ai) continue;
        seen[bi] = ai;
        const B = cons[bi];
        stampB++;
        let inter = 0;
        for (const y of B.cells) { markB[y] = stampB; if (markA[y] === ai + 1) inter++; }
        const aOnly = A.cells.length - inter, bOnly = B.cells.length - inter;
        const lo = Math.max(0, A.r - aOnly, B.r - bOnly), hi = Math.min(A.r, B.r, inter);
        if (lo > hi) throw new Error('Nekonzistentná dvojica');
        let found = false;
        if (aOnly > 0) {
          if (A.r - lo === 0 || A.r - hi === aOnly) {
            const mine = A.r - hi === aOnly && A.r - lo !== 0;
            for (const x2 of A.cells) if (markB[x2] !== stampB)
              out.add(x2, mine, 2, { kind: 'l2', A, B, inter, aOnly, bOnly, lo, hi, side: 'A' });
            found = true;
          }
        }
        if (bOnly > 0) {
          if (B.r - lo === 0 || B.r - hi === bOnly) {
            const mine = B.r - hi === bOnly && B.r - lo !== 0;
            for (const y of B.cells) if (markA[y] !== ai + 1)
              out.add(y, mine, 2, { kind: 'l2', A, B, inter, aOnly, bOnly, lo, hi, side: 'B' });
            found = true;
          }
        }
        if (found && firstOnly) return out;
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- úroveň 3 a 4
  const DP_STATE_LIMIT = 400000;

  function sumset(a, b) {
    const r = new Uint8Array(a.length + b.length - 1);
    for (let i = 0; i < a.length; i++) if (a[i])
      for (let j = 0; j < b.length; j++) if (b[j]) r[i + j] = 1;
    return r;
  }

  // Presné vyhodnotenie jedného komponentu hranice dynamickým programovaním
  // cez poradie políčok (stav = čiastočné súčty otvorených obmedzení + počet mín).
  // Výsledok: množina možných počtov mín T a funkcia backward(allowed),
  // ktorá pre každé políčko povie, či môže byť bezpečné / mína.
  function dpComponent(cells, consList) {
    const n = cells.length;
    const loc = new Map();
    cells.forEach((c, i) => loc.set(c, i));
    const cl = consList.map(c => c.cells.map(x => loc.get(x)));
    const adj = Array.from({ length: n }, () => new Set());
    for (const lc of cl) for (const a of lc) for (const b of lc) if (a !== b) adj[a].add(b);
    const deg = adj.map(s => s.size);
    const bfs = (s) => {
      const seen = new Uint8Array(n), ord = [s];
      seen[s] = 1;
      for (let q = 0; q < ord.length; q++) {
        const nb = [...adj[ord[q]]].filter(x => !seen[x]).sort((x, y) => deg[x] - deg[y]);
        for (const x of nb) { seen[x] = 1; ord.push(x); }
      }
      return ord;
    };
    let order = bfs(0);
    order = bfs(order[order.length - 1]);
    const pos = new Int32Array(n);
    order.forEach((c, i) => { pos[c] = i; });

    const m = consList.length;
    const first = new Int32Array(m), last = new Int32Array(m), rr = new Int32Array(m);
    const consAt = Array.from({ length: n }, () => []);
    for (let j = 0; j < m; j++) {
      const ps = cl[j].map(c => pos[c]).sort((a, b) => a - b);
      first[j] = ps[0]; last[j] = ps[ps.length - 1]; rr[j] = consList[j].r;
      for (let t = 0; t < ps.length; t++) consAt[ps[t]].push({ j, rem: ps.length - 1 - t });
    }
    // aktívne obmedzenia na hranici b (medzi políčkom b-1 a b)
    const active = [[]];
    for (let b = 1; b <= n; b++) {
      const a = active[b - 1].filter(j => last[j] >= b);
      for (const { j } of consAt[b - 1]) if (first[j] === b - 1 && last[j] >= b) a.push(j);
      active.push(a);
    }
    const K = n + 1, MAXCODE = Math.pow(2, 52) / K;
    const muls = active.map(a => {
      const mul = []; let p = 1;
      for (const j of a) { mul.push(p); p *= rr[j] + 1; }
      return { mul, p };
    });
    for (const x of muls) if (x.p > MAXCODE) return null;

    const layers = [[0]], trans = [];
    let total = 1;
    const P = new Int32Array(64);
    for (let b = 0; b < n; b++) {
      const prev = active[b], next = active[b + 1];
      const pm = muls[b].mul, nm = muls[b + 1].mul;
      const srcPos = next.map(j => prev.indexOf(j));
      const cellCons = new Set(consAt[b].map(o => o.j));
      const inc = next.map(j => cellCons.has(j) ? 1 : 0);
      const checks = consAt[b].map(o => ({ pi: prev.indexOf(o.j), r: rr[o.j], rem: o.rem }));
      const layer = layers[b], map = new Map(), keys = [], tr = [];
      for (let idx = 0; idx < layer.length; idx++) {
        const key = layer[idx], k = key % K;
        let code = (key - k) / K;
        for (let q = 0; q < prev.length; q++) {
          const rad = rr[prev[q]] + 1;
          P[q] = code % rad; code = (code - P[q]) / rad;
        }
        for (let v = 0; v <= 1; v++) {
          let ok = true;
          for (const ch of checks) {
            const s = (ch.pi >= 0 ? P[ch.pi] : 0) + v;
            if (s > ch.r || s + ch.rem < ch.r) { ok = false; break; }
          }
          if (!ok) continue;
          let nc = 0;
          for (let q = 0; q < next.length; q++)
            nc += ((srcPos[q] >= 0 ? P[srcPos[q]] : 0) + (inc[q] ? v : 0)) * nm[q];
          const nk = nc * K + k + v;
          let ti = map.get(nk);
          if (ti === undefined) { ti = keys.length; map.set(nk, ti); keys.push(nk); }
          tr.push(idx, v, ti);
        }
      }
      if (!keys.length) throw new Error('Komponent nemá konzistentné rozloženie');
      total += keys.length;
      if (total > DP_STATE_LIMIT) return null;
      layers.push(keys); trans.push(tr);
      void pm;
    }
    const T = new Uint8Array(K);
    for (const key of layers[n]) T[key] = 1;   // na konci sú všetky obmedzenia uzavreté → kľúč = k

    function backward(allowed) {
      let good = new Uint8Array(layers[n].length);
      layers[n].forEach((k, i) => { good[i] = allowed[k] ? 1 : 0; });
      const feas = new Uint8Array(2 * n);
      for (let b = n - 1; b >= 0; b--) {
        const tr = trans[b], gp = new Uint8Array(layers[b].length);
        for (let t = 0; t < tr.length; t += 3) {
          if (good[tr[t + 2]]) { gp[tr[t]] = 1; feas[2 * b + tr[t + 1]] = 1; }
        }
        good = gp;
      }
      const res = [];   // pre lokálny index: 0 = iba bezpečné, 1 = iba mína, -1 = oboje
      for (let b = 0; b < n; b++) {
        const s = feas[2 * b], mi = feas[2 * b + 1];
        if (!s && !mi) throw new Error('Políčko bez možnej hodnoty');
        res[order[b]] = s && mi ? -1 : (s ? 0 : 1);
      }
      return res;
    }
    return { T, backward };
  }

  // Rozbor celej hranice (úroveň 6). Vráti dedukcie z jednotlivých komponentov (kind 'enum');
  // ak žiadne nie sú a wantGlobal, tak dedukcie s globálnym počtom mín (kind 'global' / 'interior').
  function findEnum(v, cons, wantGlobal, out) {
    const g = v.g, N = g.N;
    const parent = new Int32Array(N).fill(-1);
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const frontier = [];
    for (const c of cons) for (const x of c.cells) if (parent[x] < 0) { parent[x] = x; frontier.push(x); }
    for (const c of cons) {
      const r0 = find(c.cells[0]);
      for (let t = 1; t < c.cells.length; t++) { const r1 = find(c.cells[t]); if (r1 !== r0) parent[r1] = r0; }
    }
    const compOf = new Map(), comps = [];
    for (const x of frontier) {
      const r = find(x);
      let ci = compOf.get(r);
      if (ci === undefined) { ci = comps.length; compOf.set(r, ci); comps.push({ cells: [], cons: [] }); }
      comps[ci].cells.push(x);
    }
    for (const c of cons) comps[compOf.get(find(c.cells[0]))].cons.push(c);

    let tooComplex = false;
    for (const comp of comps) {
      comp.dp = dpComponent(comp.cells, comp.cons);
      if (!comp.dp) { tooComplex = true; continue; }
      const all = new Uint8Array(comp.cells.length + 1).fill(1);
      const res = comp.dp.backward(all);
      comp.local = res;
      for (let i = 0; i < res.length; i++) if (res[i] >= 0)
        out.add(comp.cells[i], res[i] === 1, 6, { kind: 'enum', comp });
    }
    if (out.list.length || !wantGlobal) return { tooComplex };

    // ----- globálny počet mín
    const Mr = v.M - v.nMine;
    let U = 0;
    const interior = [];
    for (let i = 0; i < N; i++) if (v.st[i] === UNK && parent[i] < 0) { U++; interior.push(i); }
    const lowT = Math.max(0, Mr - U), hiT = Mr;
    const Ts = comps.map(c => c.dp ? c.dp.T : new Uint8Array(c.cells.length + 1).fill(1));
    const pre = [Uint8Array.of(1)];
    for (const T of Ts) pre.push(sumset(pre[pre.length - 1], T));
    const suf = new Array(Ts.length + 1);
    suf[Ts.length] = Uint8Array.of(1);
    for (let c = Ts.length - 1; c >= 0; c--) suf[c] = sumset(Ts[c], suf[c + 1]);

    for (let c = 0; c < comps.length; c++) {
      const comp = comps[c];
      if (!comp.dp) continue;
      const O = sumset(pre[c], suf[c + 1]);
      const cum = new Int32Array(O.length + 1);
      for (let o = 0; o < O.length; o++) cum[o + 1] = cum[o] + O[o];
      const cnt = (a, b) => { a = Math.max(a, 0); b = Math.min(b, O.length - 1); return a > b ? 0 : cum[b + 1] - cum[a]; };
      const T = comp.dp.T, A = new Uint8Array(T.length);
      let same = true, any = false;
      for (let k = 0; k < T.length; k++) {
        A[k] = T[k] && cnt(lowT - k, hiT - k) > 0 ? 1 : 0;
        if (A[k] !== T[k]) same = false;
        if (A[k]) any = true;
      }
      if (!any) throw new Error('Globálny počet mín je nekonzistentný');
      if (same) continue;
      const res = comp.dp.backward(A);
      for (let i = 0; i < res.length; i++) if (res[i] >= 0)
        out.add(comp.cells[i], res[i] === 1, 6, { kind: 'global', comp, Mr });
    }
    if (U > 0 && !tooComplex) {
      const F = pre[pre.length - 1];
      let canMine = false, canSafe = false;
      for (let f = lowT; f <= Math.min(hiT, F.length - 1); f++) {
        if (!F[f]) continue;
        if (Mr - f >= 1) canMine = true;
        if (Mr - f <= U - 1) canSafe = true;
      }
      if (!canMine || !canSafe) for (const x of interior)
        out.add(x, !canSafe, 6, { kind: 'interior', Mr, U });
    }
    return { tooComplex };
  }

  // ---------------------------------------------------------------- úrovne 3–5
  // Existuje rozloženie mín, ktoré spĺňa obmedzenia skupiny S a v ktorom má políčko x hodnotu val?
  const scratch = { stamp: null, idx: null, cur: 0 };
  function feasibleWith(cons, S, x, val, N) {
    if (!scratch.stamp || scratch.stamp.length < N) {
      scratch.stamp = new Int32Array(N); scratch.idx = new Int32Array(N); scratch.cur = 0;
    }
    const stamp = scratch.stamp, idx = scratch.idx, my = ++scratch.cur;
    const cells = [];
    const addCell = (c) => { if (stamp[c] !== my) { stamp[c] = my; idx[c] = cells.length; cells.push(c); } };
    addCell(x);
    for (const ci of S) for (const c of cons[ci].cells) addCell(c);
    const n = cells.length, m = S.length;
    const cc = Array.from({ length: n }, () => []);
    const r = new Int32Array(m), s = new Int32Array(m), u = new Int32Array(m);
    for (let j = 0; j < m; j++) {
      const C = cons[S[j]];
      r[j] = C.r; u[j] = C.cells.length;
      for (const c of C.cells) cc[idx[c]].push(j);
    }
    const val0 = new Int8Array(n).fill(-1);
    val0[0] = val;
    function rec(pos) {
      if (pos === n) return true;
      const list = cc[pos];
      for (let v = 0; v <= 1; v++) {
        if (val0[pos] >= 0 && val0[pos] !== v) continue;
        let ok = true;
        for (const j of list) {
          s[j] += v; u[j]--;
          if (s[j] > r[j] || s[j] + u[j] < r[j]) ok = false;
        }
        if (ok && rec(pos + 1)) return true;
        for (const j of list) { s[j] -= v; u[j]++; }
      }
      return false;
    }
    return rec(0);
  }

  // Pre kandidátov (dedukcie z úplného rozboru) hľadá najmenšiu súvislú skupinu k čísel
  // (3 ≤ k ≤ maxK), ktorá políčko dokáže sama. Vráti dedukcie s najmenším takým k.
  function findKSets(v, cons, candidates, maxK) {
    const N = v.g.N, cellCons = new Array(N);
    for (let ci = 0; ci < cons.length; ci++)
      for (const x of cons[ci].cells) (cellCons[x] || (cellCons[x] = [])).push(ci);
    const nbCache = new Map();
    const nbrs = (ci) => {
      let s = nbCache.get(ci);
      if (!s) {
        s = new Set();
        for (const x of cons[ci].cells) for (const cj of cellCons[x]) if (cj !== ci) s.add(cj);
        nbCache.set(ci, s);
      }
      return s;
    };
    // vrstvy súvislých skupín obsahujúcich niektoré číslo susediace s x
    const layers = candidates.map(d => {
      const seen = new Set(), L = [];
      for (const ci of cellCons[d.cell] || []) { const key = String(ci); if (!seen.has(key)) { seen.add(key); L.push([ci]); } }
      return L;
    });
    for (let k = 2; k <= maxK; k++) {
      // rozšír vrstvy o jedno číslo
      for (let t = 0; t < candidates.length; t++) {
        const next = [], seen = new Set();
        for (const S of layers[t]) {
          const inS = new Set(S);
          const ext = new Set();
          for (const ci of S) for (const cj of nbrs(ci)) if (!inS.has(cj)) ext.add(cj);
          for (const cj of ext) {
            const T2 = S.concat(cj).sort((a, b) => a - b), key = T2.join(',');
            if (!seen.has(key)) { seen.add(key); next.push(T2); }
          }
        }
        layers[t] = next;
      }
      if (k < 3) continue;
      const out = new Deds();
      for (let t = 0; t < candidates.length; t++) {
        const d = candidates[t];
        for (const S of layers[t]) {
          if (!feasibleWith(cons, S, d.cell, d.mine ? 0 : 1, N)) {
            out.add(d.cell, d.mine, k, { kind: 'kset', k, srcs: S.map(ci => cons[ci].src), key: S.join(',') });
            break;
          }
        }
      }
      if (out.list.length) return out.list;
    }
    return [];
  }

  // Dedukcie najnižšej možnej úrovne (najviac maxLevel). firstOnly: pri úrovni 2 len jedna dvojica.
  function deduce(v, cons, maxLevel, firstOnly) {
    let out = findL1(cons, new Deds());
    if (out.list.length) return { level: 1, list: out.list };
    if (maxLevel < 2) return { level: 0, list: [] };
    out = findL2(v, cons, firstOnly, new Deds());
    if (out.list.length) return { level: 2, list: out.list };
    if (maxLevel < 3) return { level: 0, list: [] };
    const all = new Deds();
    const r = findEnum(v, cons, maxLevel >= 6, all);
    const local = all.list.filter(d => d.info.kind === 'enum');
    if (local.length) {
      const ks = findKSets(v, cons, local, Math.min(5, maxLevel));
      if (ks.length) return { level: ks[0].level, list: ks, tooComplex: r.tooComplex };
    }
    if (maxLevel >= 6 && all.list.length) return { level: 6, list: all.list, tooComplex: r.tooComplex };
    return { level: 0, list: [], tooComplex: r.tooComplex };
  }

  // ---------------------------------------------------------------- riešič (hra od štartu)
  // Odkryje políčko (a celú oblasť núl ako v hre); vráti počet odkrytých políčok.
  function openCell(v, i, counts, mines) {
    if (v.st[i] !== UNK) return 0;
    if (mines[i]) throw new Error('Riešič odkryl mínu na ' + i + ' — chyba v dedukcii');
    const g = v.g, stack = [i];
    let opened = 0;
    v.st[i] = OPEN; v.num[i] = counts[i]; v.nOpen++; opened++;
    while (stack.length) {
      const x = stack.pop();
      if (counts[x] !== 0) continue;
      for (let p = g.ns[x]; p < g.ns[x + 1]; p++) {
        const y = g.nl[p];
        if (v.st[y] !== UNK) continue;
        v.st[y] = OPEN; v.num[y] = counts[y]; v.nOpen++; opened++;
        stack.push(y);
      }
    }
    return opened;
  }

  function solve(g, mines, counts, start, M, maxLevel, keepTrace) {
    const v = new View(g, M);
    const stats = { n1: 0, n2: 0, n3: 0, n4: 0, n5: 0, n6: 0, maxLevel: 0, l1cells: 0, startOpen: 0, flood: 0, tooComplex: false };
    const trace = keepTrace ? [] : null;
    stats.startOpen = openCell(v, start, counts, mines);
    const safeTotal = g.N - M;
    while (v.nOpen < safeTotal) {
      const cons = buildConstraints(v);
      const r = deduce(v, cons, maxLevel, true);
      if (r.tooComplex) stats.tooComplex = true;
      const ded = r.list, lvl = r.level;
      if (!ded.length) return { solved: false, v, stats };
      if (lvl > stats.maxLevel) stats.maxLevel = lvl;
      if (lvl === 1) { stats.n1++; stats.l1cells += ded.length; }
      else if (lvl === 2) stats.n2++;
      else if (lvl <= 5) stats['n' + lvl] += new Set(ded.map(d => d.info.key)).size;
      else stats.n6 += countComps(ded);
      for (const d of ded) {
        if (trace) trace.push({ cell: d.cell, mine: d.mine, level: d.level });
        if (d.mine) {
          if (!mines[d.cell]) throw new Error('Riešič označil bezpečné políčko ako mínu — chyba v dedukcii');
          if (v.st[d.cell] === UNK) { v.st[d.cell] = MINE; v.nMine++; }
        } else if (v.st[d.cell] === UNK) {
          const o = openCell(v, d.cell, counts, mines);
          stats.flood += o - 1;
        }
      }
    }
    return { solved: true, v, stats, trace };
  }

  function countComps(ded) {
    const s = new Set();
    for (const d of ded) s.add(d.info.comp || d.info.kind);
    return s.size;
  }

  // Skóre náročnosti: čím viac krokov vyšších úrovní a čím menej políčok zadarmo, tým ťažšie.
  const LEVEL_W = [0, 0.15, 1, 2, 3.5, 5, 7];
  function scoreOf(s, N) {
    const free = (s.startOpen + s.flood) / N;
    let sc = -10 * free;
    for (let k = 1; k <= 6; k++) sc += LEVEL_W[k] * s['n' + k];
    return sc;
  }
  // Cieľ optimalizácie: mapa musí potrebovať práve zvolenú úroveň (aspoň raz), potom čo najťažšia.
  function objective(s, N, target) {
    return scoreOf(s, N) - 300 * (target - s.maxLevel) + 4 * s['n' + target];
  }

  // ---------------------------------------------------------------- generátor
  function Generator(p) {
    this.p = p;
    this.g = geom(p.W, p.H);
    this.rng = mulberry32(p.seed >>> 0);
    this.zone = startZone(this.g, p.start);
    this.free = [];
    for (let i = 0; i < this.g.N; i++) if (!this.zone[i]) this.free.push(i);
    if (p.M > this.free.length) throw new Error('toomany');
    this.t0 = now();
    this.phase = 'init';
    this.cur = null; this.best = null;
    this.iter = 0; this.attempts = 0; this.repairs = 0; this.accepted = 0;
    this.forceFinish = false;
    this.firstScore = null;
  }

  Generator.prototype.randomMines = function () {
    const mines = new Uint8Array(this.g.N), f = this.free.slice(), r = this.rng;
    for (let k = 0; k < this.p.M; k++) {
      const t = k + Math.floor(r() * (f.length - k));
      const tmp = f[k]; f[k] = f[t]; f[t] = tmp;
      mines[f[k]] = 1;
    }
    return mines;
  };

  Generator.prototype.evaluate = function (mines, counts) {
    const res = solve(this.g, mines, counts, this.p.start, this.p.M, this.p.maxLevel, false);
    if (res.solved) { res.base = scoreOf(res.stats, this.g.N); res.score = objective(res.stats, this.g.N, this.p.maxLevel); }
    return res;
  };

  function moveMine(g, mines, counts, from, to) {
    mines[from] = 0; mines[to] = 1;
    for (let p = g.ns[from]; p < g.ns[from + 1]; p++) counts[g.nl[p]]--;
    for (let p = g.ns[to]; p < g.ns[to + 1]; p++) counts[g.nl[p]]++;
  }

  // Oprava mapy, na ktorej riešič uviazol: mínu z hranice presunie do vnútra neznámej oblasti.
  Generator.prototype.repair = function (res) {
    const g = this.g, v = res.v, r = this.rng, mines = this.work, counts = this.workCounts;
    const fMines = [], fSafe = [], iFree = [];
    for (let i = 0; i < g.N; i++) {
      if (v.st[i] !== UNK) continue;
      let fr = false;
      for (let p = g.ns[i]; p < g.ns[i + 1]; p++) if (v.st[g.nl[p]] === OPEN) { fr = true; break; }
      if (fr) (mines[i] ? fMines : fSafe).push(i);
      else if (!mines[i] && !this.zone[i]) iFree.push(i);
    }
    const pick = (a) => a[Math.floor(r() * a.length)];
    if (fMines.length && iFree.length) { moveMine(g, mines, counts, pick(fMines), pick(iFree)); return true; }
    if (fMines.length && fSafe.length) { moveMine(g, mines, counts, pick(fMines), pick(fSafe)); return true; }
    return false;
  };

  Generator.prototype.mutate = function () {
    const g = this.g, r = this.rng, mines = this.work;
    let from;
    do { from = Math.floor(r() * g.N); } while (!mines[from]);
    let to = -1;
    if (r() < 0.6) {
      const x0 = from % g.W, y0 = (from - x0) / g.W;
      for (let t = 0; t < 12 && to < 0; t++) {
        const x = x0 + Math.floor(r() * 5) - 2, y = y0 + Math.floor(r() * 5) - 2;
        if (x < 0 || y < 0 || x >= g.W || y >= g.H) continue;
        const c = y * g.W + x;
        if (!mines[c] && !this.zone[c]) to = c;
      }
    }
    while (to < 0) {
      const c = this.free[Math.floor(r() * this.free.length)];
      if (!mines[c]) to = c;
    }
    moveMine(g, mines, this.workCounts, from, to);
    return [from, to];
  };

  Generator.prototype.status = function (done, error) {
    const b = this.best;
    return {
      done: !!done, error: error || null,
      elapsed: now() - this.t0, timeMs: this.p.timeMs,
      iter: this.iter, attempts: this.attempts, accepted: this.accepted,
      hasBest: !!b, bestScore: b ? b.base : null, firstScore: this.firstScore,
      target: this.p.maxLevel, reached: b ? b.stats.maxLevel === this.p.maxLevel : false,
      stats: b ? b.stats : null,
      mines: done && b ? Array.from(b.mines) : null,
    };
  };

  Generator.prototype.step = function (budgetMs) {
    const tEnd = now() + budgetMs, p = this.p;
    const HARD_LIMIT = Math.max(30000, p.timeMs * 3);
    while (now() < tEnd) {
      const elapsed = now() - this.t0;
      if (this.phase === 'init') {
        if (elapsed > HARD_LIMIT)
          return this.status(true, 'nomap');
        if (!this.work || this.repairs > 4 * p.M + 50) {
          this.work = this.randomMines();
          this.workCounts = computeCounts(this.g, this.work);
          this.repairs = 0; this.attempts++;
        }
        this.iter++;
        const res = this.evaluate(this.work, this.workCounts);
        if (res.solved) {
          this.cur = { score: res.score, stats: res.stats };
          this.best = { mines: this.work.slice(), score: res.score, base: res.base, stats: res.stats };
          this.firstScore = res.base;
          if (!p.optimize || this.forceFinish) return this.status(true);
          this.phase = 'opt';
        } else if (!this.repair(res)) {
          this.work = null;
        } else this.repairs++;
      } else {
        // po uplynutí času končíme; ak mapa ešte nepotrebuje cieľovú úroveň, hľadáme najviac dvojnásobok
        if (this.forceFinish || (elapsed >= p.timeMs &&
            (this.best.stats.maxLevel === p.maxLevel || elapsed >= 2 * p.timeMs))) return this.status(true);
        this.iter++;
        const T = 1.2 * Math.pow(0.03, elapsed / p.timeMs);  // simulované žíhanie
        const [from, to] = this.mutate();
        const res = this.evaluate(this.work, this.workCounts);
        if (res.solved && !res.stats.tooComplex &&
            (res.score >= this.cur.score || this.rng() < Math.exp((res.score - this.cur.score) / T))) {
          this.accepted++;
          this.cur = { score: res.score, stats: res.stats };
          if (res.score > this.best.score)
            this.best = { mines: this.work.slice(), score: res.score, base: res.base, stats: res.stats };
        } else {
          moveMine(this.g, this.work, this.workCounts, to, from);
        }
      }
    }
    if (this.forceFinish && this.best) return this.status(true);
    return this.status(false);
  };

  function generateSync(p) {
    const gen = new Generator(p);
    let st;
    do { st = gen.step(1e9); } while (!st.done);
    return st;
  }

  // ---------------------------------------------------------------- nápoveda pre hráča
  // Nápoveda vracia len dáta (bez textu); text v zvolenom jazyku skladá app.js.
  function describe(v, d, flags) {
    const g = v.g, info = d.info;
    let data = { kind: info.kind }, srcA = [], srcB = [];
    if (info.kind === 'l1') {
      const c = info.c, n = v.num[c.src];
      srcA = [c.src];
      data = { kind: 'l1', n, known: n - c.r, need: c.r, unk: c.cells.length };
    } else if (info.kind === 'l2') {
      // X = číslo, na ktorého strane je cieľ (modré); Y = druhé číslo (oranžové)
      const X = info.side === 'A' ? info.A : info.B, Y = info.side === 'A' ? info.B : info.A;
      srcA = [X.src]; srcB = [Y.src];
      data = {
        kind: 'l2', nX: v.num[X.src], nY: v.num[Y.src], rX: X.r, rY: Y.r, inter: info.inter,
        xOnly: info.side === 'A' ? info.aOnly : info.bOnly, yOnly: info.side === 'A' ? info.bOnly : info.aOnly,
        lo: info.lo, hi: info.hi,
      };
    } else if (info.kind === 'kset') {
      srcA = info.srcs.slice();
      data = { kind: 'kset', k: info.k };
    } else if (info.kind === 'enum' || info.kind === 'global') {
      srcA = info.comp.cons.map(c => c.src);
      data = { kind: info.kind, Mr: info.Mr };
    } else if (info.kind === 'interior') {
      data = { kind: 'interior', Mr: info.Mr, U: info.U };
    }
    return {
      cell: d.cell, mine: d.mine, level: d.level, srcA, srcB, data,
      row: Math.floor(d.cell / g.W) + 1, col: d.cell % g.W + 1,
      wrongFlag: !d.mine && !!(flags && flags[d.cell]),
    };
  }

  // open/nums/flags: polia dĺžky W*H zo stavu hráča. Vlajky sa pri dedukcii ignorujú.
  function hint(W, H, M, open, nums, flags) {
    const g = geom(W, H), v = new View(g, M);
    for (let i = 0; i < g.N; i++) if (open[i]) { v.st[i] = OPEN; v.num[i] = nums[i]; v.nOpen++; }
    for (let round = 0; round <= g.N; round++) {
      const cons = buildConstraints(v);
      const ds = deduce(v, cons, 6, false);
      if (!ds.list.length) return null;
      const act = ds.list.filter(d => !d.mine || !flags[d.cell]);
      if (act.length) {
        const safe = act.find(d => !d.mine);
        return describe(v, safe || act[0], flags);
      }
      // všetky nájdené sú míny, ktoré hráč už označil: zapamätať a hľadať ďalej
      for (const d of ds.list) if (v.st[d.cell] === UNK) { v.st[d.cell] = MINE; v.nMine++; }
    }
    return null;
  }

  // ---------------------------------------------------------------- web worker
  function workerMain(scope) {
    let gen = null, token = 0;
    scope.onmessage = function (e) {
      const m = e.data;
      if (m.type === 'generate') {
        token++;
        try { gen = new Generator(m.params); }
        catch (err) { scope.postMessage({ type: 'done', status: { done: true, error: String(err.message || err) } }); return; }
        loop(token);
      } else if (m.type === 'finish') {
        if (gen) gen.forceFinish = true;
      } else if (m.type === 'cancel') {
        token++; gen = null;
      }
    };
    function loop(my) {
      if (my !== token || !gen) return;
      let st;
      try { st = gen.step(80); }
      catch (err) { st = { done: true, error: 'internal: ' + (err.message || err) }; }
      scope.postMessage({ type: st.done ? 'done' : 'progress', status: st });
      if (st.done) gen = null; else setTimeout(() => loop(my), 0);
    }
  }

  return {
    geom, computeCounts, startZone, solve, scoreOf, Generator, generateSync, hint, workerMain, mulberry32,
    _internal: { View, buildConstraints, deduce, findEnum, findL1, findL2, feasibleWith, Deds, UNK, OPEN, MINE },
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = MinesEngineFactory();
