// 監査（npm test）。実装 A（src/logic.ts: 手筋の推論 + 深さ優先）と、まったく別の 実装 B
// （この ファイル: 行ごとの ビット列挙 + 列の 値 集合 + 最後に 連結判定）が 一致することを 確かめる。
//   一致させるもの: 解の数（1）・解・でたらめ成功率（C(候補, おやすみ数)）
// そのうえで 面の 並び（盤・手筋の段が 単調）・1 面目の 手筋・ヒント完走（途中・まちがいの あと）・まちがい検出を 測る。
import { readFileSync } from 'node:fs';
import {
  A, S, U, RULE_NAME, WORLD_TEXT, errorCells, hintFor, humanSolve, puzOf, randomLog10, solveAll, solvedBySet, tierOf, type LevelDef, type RuleId,
} from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
const fails: string[] = [];
const ok = (cond: boolean, msg: string): void => {
  if (!cond) fails.push(msg);
};

// ====== 実装 B ======
/** 全部の 解（おやすみの マス番号の 配列）。行ごとに ビットマスクを 選ぶ。 */
function solveB(n: number, rows: number[][]): number[][] {
  const full = (1 << n) - 1;
  // 各行で 使える マスク: 隣りあわない・起きてる 側の 値が 行の中で かぶらない
  const rowMasks: number[][] = rows.map((row) => {
    const out: number[] = [];
    for (let m = 0; m <= full; m++) {
      if (m & (m >> 1)) continue;
      let seen = 0;
      let good = true;
      for (let x = 0; x < n && good; x++) {
        if (m >> x & 1) continue;
        const bit = 1 << row[x]!;
        if (seen & bit) good = false;
        seen |= bit;
      }
      if (good) out.push(m);
    }
    return out;
  });
  const sols: number[][] = [];
  const pick: number[] = new Array(n).fill(0);
  const colSeen: number[] = new Array(n).fill(0);
  const finish = (): void => {
    // 理由（起きてる 同じ子が 同じ 行か 列に いる）と つながり
    const sh = (y: number, x: number): boolean => ((pick[y]! >> x) & 1) === 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!sh(y, x)) continue;
      const v = rows[y]![x]!;
      let reason = false;
      for (let k = 0; k < n; k++) {
        if (k !== x && !sh(y, k) && rows[y]![k] === v) reason = true;
        if (k !== y && !sh(k, x) && rows[k]![x] === v) reason = true;
      }
      if (!reason) return;
    }
    let first = -1;
    let total = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!sh(y, x)) {
      total++;
      if (first < 0) first = y * n + x;
    }
    const seen = new Set<number>([first]);
    const q = [first];
    while (q.length) {
      const c = q.pop()!;
      const y = Math.floor(c / n);
      const x = c % n;
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const yy = y + dy;
        const xx = x + dx;
        if (yy < 0 || xx < 0 || yy >= n || xx >= n || sh(yy, xx) || seen.has(yy * n + xx)) continue;
        seen.add(yy * n + xx);
        q.push(yy * n + xx);
      }
    }
    if (seen.size !== total) return;
    const sol: number[] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (sh(y, x)) sol.push(y * n + x);
    sols.push(sol);
  };
  const rec = (y: number): void => {
    if (sols.length > 3) return;
    if (y === n) {
      finish();
      return;
    }
    for (const m of rowMasks[y]!) {
      if (y > 0 && (m & pick[y - 1]!)) continue;
      // 列で かぶらない
      let okc = true;
      const add: number[] = [];
      for (let x = 0; x < n; x++) {
        if (m >> x & 1) continue;
        const bit = 1 << rows[y]![x]!;
        if (colSeen[x]! & bit) {
          okc = false;
          break;
        }
        add.push(x);
      }
      if (!okc) continue;
      for (const x of add) colSeen[x]! |= 1 << rows[y]![x]!;
      pick[y] = m;
      rec(y + 1);
      for (const x of add) colSeen[x]! &= ~(1 << rows[y]![x]!);
    }
  };
  rec(0);
  return sols;
}

/** B の でたらめ成功率: 候補（同じ行・列に 同じ子が いる マス）の 数 c と おやすみ数 k から C(c,k) の 常用対数（BigInt で 正確に） */
function oddsB(n: number, rows: number[][], k: number): { c: number; log10: number } {
  let c = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let dup = false;
    for (let j = 0; j < n; j++) {
      if (j !== x && rows[y]![j] === rows[y]![x]) dup = true;
      if (j !== y && rows[j]![x] === rows[y]![x]) dup = true;
    }
    if (dup) c++;
  }
  let num = 1n;
  let den = 1n;
  for (let i = 0; i < k; i++) {
    num *= BigInt(c - i);
    den *= BigInt(i + 1);
  }
  const bin = num / den;
  const s = bin.toString();
  const lead = Number(s.slice(0, 15)) / 10 ** Math.min(14, s.length - 1);
  return { c, log10: s.length - 1 + Math.log10(lead) };
}

// ====== 面の 検査 ======
const rowsOf = (l: LevelDef): number[][] => Array.from({ length: l.n }, (_, y) => [...l.g.slice(y * l.n, y * l.n + l.n)].map(Number));
const PLAN_TIER = [1, 2, 3, 4, 5, 6, 6, 6];
const FIRST_RULE: RuleId[] = [4, 5, 6, 7, 8, 9, 9, 9];

const tbl: string[][] = [];
ok(worlds.length === 8, `ワールド数 ${worlds.length}`);
let total = 0;
const tierCount: Record<number, number> = {};
const worldOdds: number[][] = [];
const worldTry: number[][] = []; // 段 6 の ワールドごとの 「ためして 分かった 結論の 数」（2〜5 面目）
let hintMax = 0;
let fallback = 0;
let mistakeRuns = 0;
let partialRuns = 0;
let falseAlarm = 0;
let detected = 0;
let detectTrials = 0;
const rnd = mulberry32(777);

worlds.forEach((w, wi) => {
  ok(w.levels.length === 5, `W${wi + 1} の 面数 ${w.levels.length}`);
  let prevN = 0;
  let prevT = 0;
  const odds: number[] = [];
  const tries: number[] = [];
  w.levels.forEach((l, li) => {
    total++;
    const id = `${wi + 1}-${li + 1}`;
    ok(l.id === id, `id ${l.id} != ${id}`);
    ok(l.n >= 4 && l.n <= 9, `${id} n=${l.n}`);
    ok(l.g.length === l.n * l.n && [...l.g].every((ch) => Number(ch) >= 1 && Number(ch) <= l.n), `${id} 盤の 値`);
    const p = puzOf(l);
    const rows = rowsOf(l);
    // A / B の 解
    const a = solveAll(p, 2);
    const b = solveB(l.n, rows);
    ok(a.length === 1, `${id} A の 解の数 ${a.length}`);
    ok(b.length === 1, `${id} B の 解の数 ${b.length}`);
    ok(JSON.stringify(a[0]) === JSON.stringify(b[0]) && JSON.stringify(a[0]) === JSON.stringify(l.sol), `${id} 解が 一致しない`);
    // 運の 確率
    const oa = randomLog10(p, l.sol);
    const ob = oddsB(l.n, rows, l.sol.length);
    ok(oa.c === ob.c && Math.abs(oa.log10 - ob.log10) < 1e-6, `${id} でたらめ成功率 A=${oa.log10} B=${ob.log10}`);
    if (li >= 1) odds.push(oa.log10);
    if (li >= 1 && PLAN_TIER[wi] === 6) tries.push(humanSolve(p, 6).used[9] ?? 0);
    // 段
    const t = tierOf(p);
    ok(t === l.tier, `${id} 段 保存=${l.tier} 再計算=${t}`);
    ok(t === PLAN_TIER[wi], `${id} 段 ${t} が ワールドの 段 ${PLAN_TIER[wi]} と ちがう`);
    tierCount[t] = (tierCount[t] ?? 0) + 1;
    ok(l.n >= prevN && l.tier >= prevT, `${id} ワールド内で 盤 / 段が 下がった`);
    prevN = l.n;
    prevT = l.tier;
    // 1 面目: ワールドの 手筋が ないと 解けない
    if (li === 0) {
      const used = humanSolve(p, l.tier).used;
      ok((used[FIRST_RULE[wi]!] ?? 0) >= 1, `${id} 1 面目で ${RULE_NAME[FIRST_RULE[wi]!]} を 使わない`);
      ok(!humanSolve(p, l.tier, new Set([FIRST_RULE[wi]!])).solved, `${id} 1 面目は ${RULE_NAME[FIRST_RULE[wi]!]} なしでも 解ける`);
    }
    // ヒント: 空の 状態から 手筋だけで 最後まで
    {
      const st = new Int8Array(l.n * l.n);
      let hints = 0;
      for (; hints < 200 && !solvedBySet(p, st); hints++) {
        const h = hintFor(p, st, l.sol);
        if (h.kind !== 'move') {
          fails.push(`${id} ヒント ${h.kind}`);
          break;
        }
        if (h.rule === 0) fallback++;
        ok(l.sol.includes(h.cell) && h.to === S, `${id} ヒントが 正解と ちがう`);
        for (const c of h.autoA) ok(!l.sol.includes(c), `${id} 自動しるしが まちがい`);
        for (const c of h.autoA) st[c] = A;
        st[h.cell] = S;
      }
      ok(solvedBySet(p, st), `${id} ヒントで 完走できない`);
      hintMax = Math.max(hintMax, hints);
    }
    // ヒント: 途中の 正しい 状態 / まちがいの あと から
    for (let r = 0; r < 12; r++) {
      const st = new Int8Array(l.n * l.n);
      const wrong: number[] = [];
      const partial = r % 2 === 0;
      for (let i = 0; i < st.length; i++) {
        if (rnd() < 0.35) st[i] = l.sol.includes(i) ? S : A;
      }
      if (!partial) {
        for (let m = 0; m < 1 + Math.floor(rnd() * 3); m++) {
          const c = Math.floor(rnd() * st.length);
          const bad = l.sol.includes(c) ? A : S;
          st[c] = bad;
          wrong.push(c);
        }
        mistakeRuns++;
      } else partialRuns++;
      let guard = 0;
      for (; guard < 300 && !solvedBySet(p, st); guard++) {
        const h = hintFor(p, st, l.sol);
        if (h.kind === 'done') break;
        if (h.kind === 'mistake') {
          ok(!partial, `${id} 正しい 途中なのに まちがい と 言った`);
          for (const c of h.cells) st[c] = U;
          continue;
        }
        if (h.rule === 0) fallback++;
        for (const c of h.autoA) st[c] = A;
        st[h.cell] = S;
      }
      ok(solvedBySet(p, st), `${id} 途中 / まちがいの あとから 完走できない`);
    }
    // まちがい検出: 正解に 向かう 途中の 状態では 赤が 出ない
    for (let r = 0; r < 20; r++) {
      const st = new Int8Array(l.n * l.n);
      for (let i = 0; i < st.length; i++) if (rnd() < 0.6) st[i] = l.sol.includes(i) ? S : A;
      if (errorCells(p, st).size) falseAlarm++;
    }
    // 隣りあう おやすみ / 理由のない おやすみ / 島が われる は 赤に なる
    for (let r = 0; r < 10; r++) {
      const st = new Int8Array(l.n * l.n);
      const c = Math.floor(rnd() * st.length);
      const m = p.nbr[c]![Math.floor(rnd() * p.nbr[c]!.length)]!;
      st[c] = S;
      st[m] = S;
      detectTrials++;
      const e = errorCells(p, st);
      if (e.has(c) && e.has(m)) detected++;
    }
  });
  worldOdds.push(odds);
  if (tries.length) worldTry.push(tries);
  void wi;
  tbl.push([`W${wi + 1} ${WORLD_TEXT[wi]!.name}`, w.levels.map((l) => `${l.n}`).join(','), String(PLAN_TIER[wi]), w.levels.map((l) => l.sol.length).join(',')]);
});

// でたらめ成功率: ワールド順に 下がる（2〜5 面目の 幾何平均 = 常用対数の 平均 が 上がる）
const meanLog = worldOdds.map((o) => o.reduce((x, y) => x + y, 0) / o.length);
for (let i = 1; i < meanLog.length; i++) ok(meanLog[i]! > meanLog[i - 1]!, `でたらめ成功率が W${i} → W${i + 1} で 下がらない（${meanLog[i - 1]!.toFixed(2)} → ${meanLog[i]!.toFixed(2)}）`);
// ためして 分かった 結論の 数（先読みの 深さ）: W6 → W7 → W8 で 上がる（平均）。W8 は W6 の 1.5 倍 以上
const meanTry = worldTry.map((o) => o.reduce((x, y) => x + y, 0) / o.length);
for (let i = 1; i < meanTry.length; i++) ok(meanTry[i]! > meanTry[i - 1]!, `ためす回数が W${i + 5} → W${i + 6} で 上がらない（${meanTry[i - 1]!.toFixed(1)} → ${meanTry[i]!.toFixed(1)}）`);
ok(meanTry.length === 3 && meanTry[2]! >= meanTry[0]! * 1.5, `ためす回数の 伸びが 足りない（${meanTry.map((x) => x.toFixed(1)).join(' → ')}）`);
ok(falseAlarm === 0, `正しい 途中の 状態で 赤が 出た ${falseAlarm} 回`);
ok(detected === detectTrials, `隣りあう おやすみを 赤にできない ${detectTrials - detected}`);
ok(fallback === 0, `手筋で 進めず 正解から 教えた ヒント ${fallback} 回`);
ok(total === 40, `面の 数 ${total}`);

console.log('ワールド | 盤 | 段 | おやすみ数');
for (const r of tbl) console.log(r.join(' | '));
console.log('段別の 面数:', JSON.stringify(tierCount));
console.log('でたらめ成功率（1 / 10^x, 2〜5 面目の 平均 x）:', meanLog.map((x) => x.toFixed(2)).join(' → '));
console.log('ためして 分かった 結論の 数（W6 → W7 → W8, 2〜5 面目の 平均）:', meanTry.map((x) => x.toFixed(1)).join(' → '), '/ 各面:', worldTry.map((o) => o.join(',')).join(' | '));
console.log(`ヒント完走 最大 ${hintMax} 回 / 途中 ${partialRuns} 回・まちがいの あと ${mistakeRuns} 回 / 手筋で 進めず ${fallback} / 偽の 赤 ${falseAlarm} / 隣りあう 検出 ${detected}/${detectTrials}`);
if (fails.length) {
  console.log(`\n失敗 ${fails.length} 件`);
  for (const f of fails.slice(0, 40)) console.log(' ×', f);
  process.exit(1);
}
console.log('\nすべて OK');
