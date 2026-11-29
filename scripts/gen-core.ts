// 面の 生成（逆向き: 正解の おやすみ を 先に 決めて、かぶった どうぶつを 書き足す）。
import { A, S, makePuz, solveBudget, tierOf, type Puz } from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';

export interface Cand {
  n: number;
  g: number[];
  sol: number[];
  tier: number;
}

function latin(n: number, rnd: () => number): number[] {
  // 行ごとに 列で かぶらない 値を 二部マッチングで 選ぶ（ラテン長方形は かならず 延ばせる）
  const used: boolean[][] = Array.from({ length: n }, () => new Array(n + 1).fill(false));
  const out: number[] = [];
  const shuffle = (a: number[]): number[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  for (let r = 0; r < n; r++) {
    const matchV: number[] = new Array(n + 1).fill(-1); // 値 → 列
    const cols = shuffle(Array.from({ length: n }, (_, i) => i));
    const opts: number[][] = Array.from({ length: n }, (_, c) => shuffle(Array.from({ length: n }, (_, i) => i + 1).filter((v) => !used[c]![v])));
    const tryCol = (c: number, seen: boolean[]): boolean => {
      for (const v of opts[c]!) {
        if (seen[v]) continue;
        seen[v] = true;
        if (matchV[v]! < 0 || tryCol(matchV[v]!, seen)) {
          matchV[v] = c;
          return true;
        }
      }
      return false;
    };
    for (const c of cols) tryCol(c, new Array(n + 1).fill(false));
    const row: number[] = new Array(n).fill(0);
    for (let v = 1; v <= n; v++) row[matchV[v]!] = v;
    for (let c = 0; c < n; c++) used[c]![row[c]!] = true;
    out.push(...row);
  }
  return out;
}

export interface Params {
  n: number;
  dens: number; // おやすみの 割合
  adj: number; // かぶせる 相手が 隣になる 確率
  d2?: number; // 1 つ はさんだ 相手に する 確率
  tri?: number; // 2 つ はなれた おやすみを ふやす 確率（3 匹ならびの もと）
}

export function attempt(rnd: () => number, prm: Params): { g: number[]; shaded: number[] } | null {
  const { n } = prm;
  const N = n * n;
  const base = latin(n, rnd);
  const target = Math.max(2, Math.round(N * prm.dens));
  const st = new Int8Array(N).fill(A);
  const p0 = makePuz(n, base);
  const order = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const shaded: number[] = [];
  if (prm.tri) {
    // 先に はなれた 2 つを ねらう
    order.sort((a, b) => 0);
  }
  const pairBias = (c: number): boolean => {
    if (!prm.tri || rnd() > prm.tri) return false;
    const x = c % n;
    const y = Math.floor(c / n);
    return shaded.some((q) => (Math.floor(q / n) === y && Math.abs((q % n) - x) === 2) || (q % n === x && Math.abs(Math.floor(q / n) - y) === 2));
  };
  const rest: number[] = [];
  for (const c0 of order) {
    // 近道: 2 つ はなれた 相手が すでに あれば 先に 取る
    if (pairBias(c0)) rest.unshift(c0);
    else rest.push(c0);
    void rest;
  }
  for (const c of prm.tri ? rest : order) {
    if (shaded.length >= target) break;
    if (p0.nbr[c]!.some((m) => st[m] === S)) continue;
    st[c] = S;
    // 起きてる側が つながっているか
    const start = st.indexOf(A);
    const seen = new Uint8Array(N);
    const stack = [start];
    seen[start] = 1;
    let cnt = 1;
    while (stack.length) {
      const x = stack.pop()!;
      for (const m of p0.nbr[x]!) if (st[m] === A && !seen[m]) {
        seen[m] = 1;
        cnt++;
        stack.push(m);
      }
    }
    if (cnt !== N - shaded.length - 1) st[c] = A;
    else shaded.push(c);
  }
  const g = base.slice();
  for (const c of shaded) {
    const y = Math.floor(c / n);
    const x = c % n;
    const adjC = p0.nbr[c]!.filter((m) => st[m] === A);
    const lineC: number[] = [];
    for (let k = 0; k < n; k++) {
      if (k !== x && st[y * n + k] === A) lineC.push(y * n + k);
      if (k !== y && st[k * n + x] === A) lineC.push(k * n + x);
    }
    if (!lineC.length) return null;
    // 2 つ はなれた おやすみが あれば、まんなかの 値を かぶせて 3 匹ならびに
    const mids: number[] = [];
    for (const q of shaded) {
      if (q === c) continue;
      if (Math.floor(q / n) === y && Math.abs((q % n) - x) === 2) mids.push(y * n + (q % n + x) / 2);
      if (q % n === x && Math.abs(Math.floor(q / n) - y) === 2) mids.push(((Math.floor(q / n) + y) / 2) * n + x);
    }
    let pool: number[];
    const r = rnd();
    if (mids.length && prm.tri && r < 0.8) pool = mids;
    else if (r < prm.adj && adjC.length) pool = adjC;
    else if (prm.d2 && rnd() < prm.d2) {
      const d2 = lineC.filter((q) => Math.abs(q - c) === 2 || Math.abs(q - c) === 2 * n);
      pool = d2.length ? d2 : lineC;
    } else pool = lineC;
    g[c] = base[pool[Math.floor(rnd() * pool.length)]!]!;
  }
  return { g, shaded: shaded.sort((a, b) => a - b) };
}

export function evaluate(n: number, g: number[], maxT = 6): { p: Puz; sol: number[]; tier: number } | null {
  const p = makePuz(n, g);
  const r = solveBudget(p, 2, 4000);
  if (r.exceeded || r.sols.length !== 1) return null;
  const sols = r.sols;
  return { p, sol: sols[0]!, tier: tierOf(p, maxT) };
}

export { mulberry32 };
