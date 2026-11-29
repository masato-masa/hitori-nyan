// 面を 作って src/levels.json に 書く。  npm run levels
// 面の番号（ワールド・面）→ 種 → 同じ 盤。 条件に 合う 候補を K 個 集めて、でたらめ成功率が まんなかの ものを 選ぶ。
import { readFileSync, writeFileSync } from 'node:fs';
import { RULE_TIER, humanSolve, randomLog10, type RuleId } from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';
import { attempt, evaluate } from './gen-core.ts';
import { WORLD_TEXT } from '../src/logic.ts';

// ワールドごとの 盤の大きさ（面 1〜5）と、その ワールドの 手筋
const PLAN: { sizes: number[]; tier: number; rule: RuleId; minUse?: number }[] = [
  { sizes: [4, 4, 5, 5, 6], tier: 1, rule: 4 },
  { sizes: [5, 5, 5, 6, 6], tier: 2, rule: 5 },
  { sizes: [5, 6, 6, 6, 7], tier: 3, rule: 6 },
  { sizes: [6, 6, 7, 7, 7], tier: 4, rule: 7 },
  { sizes: [6, 7, 7, 7, 8], tier: 5, rule: 8 },
  { sizes: [7, 7, 8, 8, 8], tier: 6, rule: 9, minUse: 1 },
  { sizes: [8, 8, 8, 9, 9], tier: 6, rule: 9, minUse: 2 },
  { sizes: [8, 9, 9, 9, 9], tier: 6, rule: 9, minUse: 3 },
];
const K = 5;

// 引数なし: 全ワールドを 順に 作る。 引数 w（1〜8）: そのワールドだけ 作って scripts/lv-w<w>.tmp.json へ。 引数 combine: 8 つを 合わせて levels.json へ
const arg = process.argv[2] ?? '';
const out: { name: string; levels: unknown[] }[] = [];
const seen = new Set<string>();
const t00 = Date.now();
if (arg === 'combine') {
  const all = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => JSON.parse(readFileSync(new URL(`./lv-w${w}.tmp.json`, import.meta.url), 'utf8')));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(all));
  console.log('combined');
  process.exit(0);
}
for (let w = 0; w < PLAN.length; w++) {
  if (/^[1-8]$/.test(arg) && Number(arg) !== w + 1) continue;
  const pl = PLAN[w]!;
  const levels: unknown[] = [];
  for (let j = 0; j < 5; j++) {
    const n = pl.sizes[j]!;
    const rnd = mulberry32(hash2(w * 10 + j + 1, 20261130));
    const cands: { g: number[]; sol: number[]; tier: number; log10: number }[] = [];
    let tries = 0;
    const t0 = Date.now();
    while (cands.length < K && tries < 200000) {
      tries++;
      const prm = { n, dens: 0.16 + rnd() * 0.14, adj: rnd(), d2: rnd() < 0.5 ? rnd() : 0, tri: rnd() < 0.5 ? rnd() : 0 };
      const a = attempt(rnd, prm);
      if (!a) continue;
      const key = a.g.join('');
      if (seen.has(key)) continue;
      const e = evaluate(n, a.g, pl.tier);
      if (!e || e.tier !== pl.tier) continue;
      if (e.sol.length < n - 1) continue;
      const hs = humanSolve(e.p, pl.tier);
      if (pl.minUse && (hs.used[9] ?? 0) < pl.minUse) continue;
      if (j === 0) {
        // 1 面目: その ワールドの 手筋が ないと 解けない
        const off = new Set<number>([pl.rule]);
        if (pl.tier < 6 && humanSolve(e.p, pl.tier, off).solved) continue;
        if ((hs.used[pl.rule] ?? 0) < 1) continue;
      }
      cands.push({ g: a.g, sol: e.sol, tier: e.tier, log10: randomLog10(e.p, e.sol).log10 });
    }
    if (cands.length === 0) throw new Error(`W${w + 1}-${j + 1} が 作れない（n=${n}）`);
    cands.sort((x, y) => x.log10 - y.log10);
    const pick = cands[Math.floor(cands.length / 2)]!;
    seen.add(pick.g.join(''));
    levels.push({ id: `${w + 1}-${j + 1}`, n, g: pick.g.join(''), sol: pick.sol, tier: pick.tier });
    console.log(`${w + 1}-${j + 1} n=${n} tier=${pick.tier} k=${pick.sol.length} log10=${pick.log10.toFixed(2)} tries=${tries} ${(Date.now() - t0) / 1000}s`);
  }
  out.push({ name: WORLD_TEXT[w]!.name, levels });
  void RULE_TIER;
  if (/^[1-8]$/.test(arg)) writeFileSync(new URL(`./lv-w${arg}.tmp.json`, import.meta.url), JSON.stringify(out[0]));
}
if (!/^[1-8]$/.test(arg)) writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out));
console.log('done', (Date.now() - t00) / 1000, 's');
