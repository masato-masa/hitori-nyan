// ひとりにゃん（ひとりにしてくれ / Hitori）の 論理。実装 A: 手筋ごとの 推論 + 深さ優先（数字の配列）。
// 実装 B（ビット列挙）は scripts/audit.ts にある。2 つが 解の数・解・でたらめ成功率で 一致することを 毎回 確かめる。
//
// 盤 n×n。各マスに どうぶつ 1..n。
//   ルール 1: 起きている（おやすみでない）マスは、同じ行・同じ列に 同じどうぶつが 2 匹 いてはいけない
//   ルール 2: おやすみの マスどうしは たて・よこに 隣り合えない
//   ルール 3: 起きている マスは たて・よこに つながった 1 つの島
//   ルール 4: おやすみに できるのは「同じ行か列に、起きている 同じどうぶつが いる」マスだけ（ふやしすぎ 禁止）
// 状態: 0 = まだ（U） / 1 = おやすみ（S） / 2 = 起きてる しるし（A）

export const U = 0;
export const S = 1;
export const A = 2;

export interface LevelDef {
  id: string; // '1-1'
  n: number;
  g: string; // 行ごとに n 文字、'1'..'9'
  sol: number[]; // おやすみの マス（昇順）
  tier: number; // 論理だけで 解ける 最小の 段（1..7）
}

export type RuleId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const RULE_TIER: Record<RuleId, number> = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 3, 7: 4, 8: 5, 9: 6 };
export const RULE_NAME: Record<RuleId, string> = {
  1: 'ひとりぼっち',
  2: 'となりは おきてる',
  3: 'おなじは ねむる',
  4: 'ペアの よこ',
  5: '3 匹ならび',
  6: 'サンドイッチ',
  7: 'とじこめ',
  8: '島が われる',
  9: 'ためしてみる',
};
export const MAX_TIER = 6;

export const WORLD_TEXT: { name: string; teach: string }[] = [
  { name: 'ペア', teach: 'おなじ子は 1 列に 1 匹だけ。ならんだ 2 匹は どちらかが ねむる' },
  { name: '3 匹ならび', teach: '3 匹ならびは りょうはしが ねむり、まんなかが おきる' },
  { name: 'サンドイッチ', teach: 'おなじ子に はさまれた まんなかは おきてる' },
  { name: 'かどっこ', teach: 'おこすと まわりが ぜんぶ ねむって 島から はぐれる子は ねむる' },
  { name: '島が われる', teach: 'ねむると 島が 2 つに われる マスは おきてる' },
  { name: 'ためしてみよう', teach: '「もし ここが ねむったら」と ためして、つじつまが あわなければ はんたい' },
  { name: 'ためして 2', teach: 'ためす ワザを つかって、すこし 大きい盤を とこう' },
  { name: 'ぜんぶ つかおう', teach: 'ここまでの ワザを ぜんぶ つかって 大きい盤を とこう' },
];

// ---- 盤の 下ごしらえ ----
export interface Puz {
  n: number;
  g: Uint8Array;
  peers: number[][]; // 同じ行・列で 同じどうぶつの マス
  nbr: number[][]; // たて・よこの 隣
}

const nbrCache = new Map<number, number[][]>();
function nbrOf(n: number): number[][] {
  let r = nbrCache.get(n);
  if (!r) {
    r = [];
    for (let i = 0; i < n * n; i++) {
      const y = Math.floor(i / n);
      const x = i % n;
      const a: number[] = [];
      if (y > 0) a.push(i - n);
      if (x > 0) a.push(i - 1);
      if (x < n - 1) a.push(i + 1);
      if (y < n - 1) a.push(i + n);
      r.push(a);
    }
    nbrCache.set(n, r);
  }
  return r;
}

export function makePuz(n: number, g: ArrayLike<number>): Puz {
  const gg = Uint8Array.from(g as ArrayLike<number>);
  const peers: number[][] = [];
  for (let i = 0; i < n * n; i++) {
    const y = Math.floor(i / n);
    const x = i % n;
    const a: number[] = [];
    for (let k = 0; k < n; k++) {
      if (k !== x && gg[y * n + k] === gg[i]) a.push(y * n + k);
      if (k !== y && gg[k * n + x] === gg[i]) a.push(k * n + x);
    }
    peers.push(a);
  }
  return { n, g: gg, peers, nbr: nbrOf(n) };
}
export const puzOf = (l: LevelDef): Puz => makePuz(l.n, [...l.g].map(Number));

export const solState = (p: Puz, sol: number[]): Int8Array => {
  const st = new Int8Array(p.n * p.n).fill(A);
  for (const c of sol) st[c] = S;
  return st;
};

// ---- 盤が ルールを 満たすか ----
/** 起きてる（S でない）マスが ぜんぶ つながっているか。comp = マスごとの 島の番号（S は -1） */
export function components(p: Puz, st: ArrayLike<number>): { comp: Int16Array; count: number; sizes: number[] } {
  const N = p.n * p.n;
  const comp = new Int16Array(N).fill(-1);
  const sizes: number[] = [];
  let count = 0;
  const stack: number[] = [];
  for (let i = 0; i < N; i++) {
    if (st[i] === S || comp[i]! >= 0) continue;
    comp[i] = count;
    stack.push(i);
    let sz = 0;
    while (stack.length) {
      const c = stack.pop()!;
      sz++;
      for (const m of p.nbr[c]!) if (st[m] !== S && comp[m]! < 0) {
        comp[m] = count;
        stack.push(m);
      }
    }
    sizes.push(sz);
    count++;
  }
  return { comp, count, sizes };
}

/** 矛盾（どうやっても ルール違反になる 状態）があるか */
export function bad(p: Puz, st: ArrayLike<number>): boolean {
  const N = p.n * p.n;
  for (let i = 0; i < N; i++) {
    if (st[i] === S) {
      let reason = false;
      for (const m of p.nbr[i]!) if (st[m] === S) return true;
      for (const q of p.peers[i]!) if (st[q] !== S) reason = true;
      if (!reason) return true;
    } else if (st[i] === A) {
      for (const q of p.peers[i]!) if (st[q] === A) return true;
    }
  }
  return components(p, st).count > 1;
}

/** 完成（ぜんぶ 決まって ルールを 満たす） */
export function isSolved(p: Puz, st: ArrayLike<number>): boolean {
  const N = p.n * p.n;
  for (let i = 0; i < N; i++) {
    if (st[i] === U) return false;
    if (st[i] === S) {
      let reason = false;
      for (const m of p.nbr[i]!) if (st[m] === S) return false;
      for (const q of p.peers[i]!) if (st[q] !== S) reason = true;
      if (!reason) return false;
    } else for (const q of p.peers[i]!) if (st[q] !== S) return false;
  }
  return components(p, st).count === 1;
}

/** おやすみの マスの 集合が 正解か（しるし A は 見ない。S だけで ルールを 満たすか） */
export function solvedBySet(p: Puz, st: ArrayLike<number>): boolean {
  const s2 = new Int8Array(p.n * p.n);
  for (let i = 0; i < s2.length; i++) s2[i] = st[i] === S ? S : A;
  return isSolved(p, s2);
}

/** いま 見えている まちがい（ルール違反）の マス。正解に 向かう 途中の 状態では 出ない（監査で 確かめる） */
export function errorCells(p: Puz, st: ArrayLike<number>): Set<number> {
  const out = new Set<number>();
  const N = p.n * p.n;
  for (let i = 0; i < N; i++) {
    if (st[i] === S) {
      let reason = false;
      for (const m of p.nbr[i]!) if (st[m] === S) out.add(i);
      for (const q of p.peers[i]!) if (st[q] !== S) reason = true;
      if (!reason) out.add(i);
    } else if (st[i] === A) {
      for (const q of p.peers[i]!) if (st[q] === A) out.add(i);
    }
  }
  const { comp, count, sizes } = components(p, st);
  if (count > 1) {
    let big = 0;
    for (let k = 1; k < count; k++) if (sizes[k]! > sizes[big]!) big = k;
    for (let i = 0; i < N; i++) if (comp[i]! >= 0 && comp[i] !== big) out.add(i);
  }
  return out;
}

// ---- 手筋（推論） ----
export interface Ded {
  c: number;
  to: 1 | 2;
  rule: RuleId;
  why: number[];
}

const lineOf = (p: Puz, a: number, b: number): boolean => Math.floor(a / p.n) === Math.floor(b / p.n) || a % p.n === b % p.n;

/** 段 tier の 手筋で 分かることを すべて out に 足す */
function tierDeds(p: Puz, st: ArrayLike<number>, tier: number, out: Ded[], off: ReadonlySet<number> | undefined): void {
  const n = p.n;
  const N = n * n;
  const on = (r: RuleId): boolean => RULE_TIER[r] === tier && !off?.has(r);
  if (tier === 1) {
    for (let c = 0; c < N; c++) {
      if (st[c] !== U) continue;
      if (on(1) && p.peers[c]!.every((q) => st[q] === S)) {
        out.push({ c, to: A, rule: 1, why: p.peers[c]!.slice() });
        continue;
      }
      if (on(2)) {
        const m = p.nbr[c]!.find((q) => st[q] === S);
        if (m !== undefined) {
          out.push({ c, to: A, rule: 2, why: [m] });
          continue;
        }
      }
      if (on(3)) {
        const m = p.peers[c]!.find((q) => st[q] === A);
        if (m !== undefined) out.push({ c, to: S, rule: 3, why: [m] });
      }
    }
    if (out.length) return;
  }
  if (tier <= 3) {
    for (let a = 0; a < N; a++) {
      const x = a % n;
      const y = Math.floor(a / n);
      for (const step of [1, n]) {
        if (step === 1 ? x + 1 >= n : y + 1 >= n) continue;
        const b = a + step;
        if (tier === 1 && on(4) && p.g[a] === p.g[b] && st[a] !== S && st[b] !== S) {
          for (const c of p.peers[a]!) if (c !== b && Math.abs(c - a) !== step && Math.abs(c - b) !== step && st[c] === U && lineOf(p, c, a) && (step === 1 ? Math.floor(c / n) === y : c % n === x)) out.push({ c, to: S, rule: 4, why: [a, b] });
        }
        if (step === 1 ? x + 2 >= n : y + 2 >= n) continue;
        const c2 = a + 2 * step;
        if (tier === 2 && on(5) && p.g[a] === p.g[b] && p.g[b] === p.g[c2] && st[a] !== S && st[b] !== S && st[c2] !== S) {
          if (st[b] === U) out.push({ c: b, to: A, rule: 5, why: [a, b, c2] });
          if (st[a] === U) out.push({ c: a, to: S, rule: 5, why: [a, b, c2] });
          if (st[c2] === U) out.push({ c: c2, to: S, rule: 5, why: [a, b, c2] });
        }
        if (tier === 3 && on(6) && p.g[a] === p.g[c2] && p.g[b] !== p.g[a] && st[a] !== S && st[c2] !== S && st[b] === U) {
          out.push({ c: b, to: A, rule: 6, why: [a, c2] });
        }
      }
    }
    return;
  }
  if (tier === 4 && on(7)) {
    for (let c = 0; c < N; c++) {
      if (st[c] !== U) continue;
      const f = p.peers[c]!.filter((q) => st[q] !== S);
      if (!f.length) continue;
      if (p.nbr[c]!.every((m) => st[m] === S || f.includes(m))) out.push({ c, to: S, rule: 7, why: f.filter((q) => p.nbr[c]!.includes(q)) });
    }
    return;
  }
  if (tier === 5 && on(8)) {
    const comp = new Int16Array(N);
    const stack: number[] = [];
    for (let c = 0; c < N; c++) {
      if (st[c] !== U) continue;
      const seeds = p.nbr[c]!.filter((m) => st[m] !== S);
      if (seeds.length < 2 && !(seeds.length >= 1)) continue;
      // c を のぞいた 起きてる側の つながり
      comp.fill(-1);
      let k = 0;
      const label = (s0: number): void => {
        if (comp[s0]! >= 0) return;
        comp[s0] = k;
        stack.push(s0);
        while (stack.length) {
          const x = stack.pop()!;
          for (const m of p.nbr[x]!) if (m !== c && st[m] !== S && comp[m]! < 0) {
            comp[m] = k;
            stack.push(m);
          }
        }
        k++;
      };
      for (const s0 of seeds) label(s0);
      const sig = new Set<number>();
      for (const s0 of seeds) sig.add(comp[s0]!);
      for (let q = 0; q < N; q++) if (q !== c && st[q] === A) {
        label(q);
        sig.add(comp[q]!);
      }
      if (sig.size >= 2) out.push({ c, to: A, rule: 8, why: seeds });
    }
  }
}

/** 段 1〜maxTier の 手筋を 低い段から 順に 当て、最初に 何か 分かった 段の 結論を ぜんぶ 返す */
export function nextDeds(p: Puz, st: ArrayLike<number>, maxTier: number, off?: ReadonlySet<number>): Ded[] {
  const out: Ded[] = [];
  for (let t = 1; t <= Math.min(5, maxTier); t++) {
    tierDeds(p, st, t, out, off);
    if (out.length) return out;
  }
  if (maxTier >= 6 && !off?.has(9)) {
    const N = p.n * p.n;
    for (let c = 0; c < N; c++) {
      if (st[c] !== U) continue;
      for (const to of [S, A] as const) {
        const s2 = Int8Array.from(st as ArrayLike<number>);
        s2[c] = to;
        if (!propagate(p, s2, 5, off)) out.push({ c, to: to === S ? A : S, rule: 9, why: [] });
      }
    }
  }
  return out;
}

/** 手筋を くりかえして 決まる だけ 決める。矛盾が 出たら false */
export function propagate(p: Puz, st: Int8Array, maxTier: number, off?: ReadonlySet<number>): boolean {
  for (let guard = 0; guard < 400; guard++) {
    if (bad(p, st)) return false;
    const ds = nextDeds(p, st, maxTier, off);
    if (!ds.length) return true;
    for (const d of ds) {
      if (st[d.c] === U) st[d.c] = d.to;
      else if (st[d.c] !== d.to) return false;
    }
  }
  return true;
}

export interface HumanResult {
  solved: boolean;
  /** 実際に 使った 手筋ごとの 回数 */
  used: Partial<Record<RuleId, number>>;
}
/** 人間風の 手筋だけで 解く（段 maxTier まで。off に 入れた 手筋は 使わない） */
export function humanSolve(p: Puz, maxTier: number, off?: ReadonlySet<number>): HumanResult {
  const N = p.n * p.n;
  const st = new Int8Array(N);
  const used: Partial<Record<RuleId, number>> = {};
  for (let guard = 0; guard < 400; guard++) {
    if (bad(p, st)) return { solved: false, used };
    if (!st.includes(U)) return { solved: isSolved(p, st), used };
    const ds = nextDeds(p, st, maxTier, off);
    if (!ds.length) return { solved: false, used };
    for (const d of ds) {
      if (st[d.c] === U) {
        st[d.c] = d.to;
        used[d.rule] = (used[d.rule] ?? 0) + 1;
      } else if (st[d.c] !== d.to) return { solved: false, used };
    }
  }
  return { solved: false, used };
}

/** 論理だけで 解ける 最小の 段（解けなければ 0） */
export function tierOf(p: Puz, maxT = MAX_TIER): number {
  for (let t = 1; t <= maxT; t++) if (humanSolve(p, t).solved) return t;
  return 0;
}

// ---- 解の数（実装 A: 推論 + 深さ優先） ----
export function solveAll(p: Puz, limit = 2): number[][] {
  return solveBudget(p, limit, Infinity).sols;
}
/** 探索の 節の数に 上限を つけた 版（作る ときに 遅い 盤を はじく）。上限を こえたら exceeded */
export function solveBudget(p: Puz, limit: number, budget: number): { sols: number[][]; exceeded: boolean } {
  const sols: number[][] = [];
  const N = p.n * p.n;
  let nodes = 0;
  let exceeded = false;
  const dfs = (st: Int8Array): void => {
    if (sols.length >= limit || exceeded) return;
    if (++nodes > budget) {
      exceeded = true;
      return;
    }
    if (!propagate(p, st, 4)) return;
    let pick = -1;
    let best = -1;
    for (let c = 0; c < N; c++) {
      if (st[c] !== U) continue;
      let k = 0;
      for (const q of p.peers[c]!) if (st[q] !== S) k++;
      if (k > best) {
        best = k;
        pick = c;
      }
    }
    if (pick < 0) {
      if (isSolved(p, st)) {
        const sol: number[] = [];
        for (let i = 0; i < N; i++) if (st[i] === S) sol.push(i);
        sols.push(sol);
      }
      return;
    }
    for (const to of [S, A] as const) {
      const s2 = Int8Array.from(st);
      s2[pick] = to;
      dfs(s2);
    }
  };
  dfs(new Int8Array(N));
  return { sols, exceeded };
}

// ---- 運だけで 当たる 確率（でたらめ成功率）----
/** 同じ行・列に 仲間が いる マス（おやすみの 候補）の 数 c と、正解の おやすみ 数 k から C(c, k) の 常用対数 */
export function randomLog10(p: Puz, sol: number[]): { c: number; k: number; log10: number } {
  let c = 0;
  for (const q of p.peers) if (q.length) c++;
  const k = sol.length;
  let v = 0;
  for (let i = 0; i < k; i++) v += Math.log10((c - i) / (i + 1));
  return { c, k, log10: v };
}

// ---- ヒント ----
export type Hint =
  | { kind: 'done' }
  | { kind: 'mistake'; cells: number[]; name: string; text: string }
  | { kind: 'move'; cell: number; to: 1 | 2; rule: RuleId | 0; name: string; text: string; why: number[]; autoA: number[] };

const ARR = '→';
export function ruleText(r: RuleId, to: 1 | 2): string {
  switch (r) {
    case 1:
      return `たて・よこに 起きてる 仲間が いない ${ARR} おきてる`;
    case 2:
      return `おやすみの 隣は かならず おきてる`;
    case 3:
      return `おきてる 子と おなじ子は 1 列に 1 匹だけ ${ARR} ねむる`;
    case 4:
      return `ならんだ 2 匹の どちらかが ねむる ${ARR} ほかの おなじ子は ねむる`;
    case 5:
      return to === S ? `3 匹 ならびは りょうはしが ねむる` : `3 匹 ならびは まんなかが おきる`;
    case 6:
      return `まんなかが ねむると 両はしの おなじ子が 2 匹 おきて かぶる ${ARR} おきる`;
    case 7:
      return `ここを おこすと 隣が ぜんぶ ねむって 島から はぐれる ${ARR} ねむる`;
    case 8:
      return `ここが ねむると 起きてる 島が 2 つに われる ${ARR} おきる`;
    case 9:
      return to === S ? `もし おきてると つじつまが あわない ${ARR} ねむる` : `もし ねむると つじつまが あわない ${ARR} おきる`;
  }
}

/** いまの 状態 st から ヒントを 1 つ。正解 sol と くいちがう マスが あれば まちがい を 先に 示す */
export function hintFor(p: Puz, st: ArrayLike<number>, sol: number[]): Hint {
  const N = p.n * p.n;
  const solSet = new Set(sol);
  // まちがい: おやすみ なのに 正解は 起きてる / しるし なのに 正解は おやすみ
  const wrongS: number[] = [];
  const wrongA: number[] = [];
  for (let i = 0; i < N; i++) {
    if (st[i] === S && !solSet.has(i)) wrongS.push(i);
    if (st[i] === A && solSet.has(i)) wrongA.push(i);
  }
  const errs = errorCells(p, st);
  if (wrongS.length || wrongA.length) {
    const cells = wrongS.length ? wrongS : wrongA;
    const red = [...errs].filter((c) => cells.includes(c));
    const show = red.length ? red : cells;
    return {
      kind: 'mistake',
      cells: show,
      name: 'まちがい',
      text: wrongS.length ? '起きてる はずの マスが ねむってる。ここを もどそう' : 'ねむる はずの マスに「おきてる」の しるし。ここを もどそう',
    };
  }
  if (solvedBySet(p, st)) return { kind: 'done' };
  // A の 結論は 先に しるしを 打ち、おやすみ の 結論が 出るまで 進める
  const sim = Int8Array.from(st as ArrayLike<number>);
  const autoA: number[] = [];
  for (let guard = 0; guard < 200; guard++) {
    const ds = nextDeds(p, sim, MAX_TIER);
    if (!ds.length) break;
    const pickS = ds.find((d) => d.to === S && sim[d.c] === U);
    if (pickS) {
      return { kind: 'move', cell: pickS.c, to: S, rule: pickS.rule, name: RULE_NAME[pickS.rule], text: ruleText(pickS.rule, S), why: pickS.why, autoA };
    }
    let changed = false;
    for (const d of ds) {
      if (sim[d.c] === U) {
        sim[d.c] = d.to;
        changed = true;
        if (d.to === A) autoA.push(d.c);
      }
    }
    if (!changed) break;
  }
  // 手筋で 進めなかった とき（ありえない はず）: 正解から 教える
  const next = sol.find((c) => st[c] !== S);
  if (next === undefined) return { kind: 'done' };
  return { kind: 'move', cell: next, to: S, rule: 0, name: 'ひらめき', text: 'ここは ねむる マス', why: [], autoA };
}
