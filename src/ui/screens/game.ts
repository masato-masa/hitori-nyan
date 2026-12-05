import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { A, S, U, WORLD_TEXT, errorCells, hintFor, makePuz, puzOf, solvedBySet, type Hint, type Puz } from '../../logic.ts';
import { ANIMAL_NAME, animalSvg, numberSvg, sleepSvg } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { settings } from '../storage.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 72; // 1 マスの最大（px）
const MIN_T = 30; // 1 マスの最小
const TAP_PX = 7; // これ以上 動いたら ドラッグ
const DEAD = 0.07; // マスの さかい（左右・上下）の この 割合は タップしても 何もしない（となりの マスの 誤爆を 防ぐ）
const STICK = 0.22; // なぞり中は、となりの マスへ この 割合 以上 はみ出すまで 今の マスに とどまる
const LOCK_STICK = 0.05; // 縦 / 横に 固定中の、進む 向きの ヒステリシス
const LOCK_AT = 0.6; // なぞりが この 長さ（マス）を こえたら 縦 / 横に 固定する
const REWIND_AT = 0.95; // なぞりを もどして 巻きもどす には、いまの マスの 中心から この 長さ（マス）以上 もどる
const UNLOCK_AT = 0.8; // 固定した 線から この 長さ（マス）はなれたら 固定を はずす（曲がる）
const SVGNS = 'http://www.w3.org/2000/svg';

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const n = level.n;
  const N = n * n;
  const wi = worldIndexOf(level.id);
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const p: Puz = puzOf(level);
  const num = settings.num();
  const solSet = new Set(level.sol);

  // ---- 状態 ----
  let st = new Int8Array(N);
  let undoStack: Int8Array[] = [];
  let stash: { cur: Int8Array; undo: Int8Array[] } | null = null;
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let mode: 'sleep' | 'mark' = 'sleep'; // タップで 何を つけるか（ねむる / しるし）。面ごとに ねむるから 始める
  let curHint: Hint | null = null;
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let t = 60;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">おやすみ</span><span class="stat-num sleep-n">0</span><span class="stat-label">/ ${level.sol.length}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。マスをタップでおやすみ、もう一度でもとに戻る。下のボタンで印に切り替え"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="mode-btn" type="button" aria-pressed="false" aria-label="タップで眠らせる（押すと印に切り替え）"><span class="mode-ico"></span><span class="mode-txt">眠る</span></button>
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">全部一人になった！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  // レイヤー: 床 → どうぶつ → しるし → まちがい → ヒント → エフェクト
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gPc = mk('g', { class: 'l-pc', 'pointer-events': 'none' }, board);
  const gPair = mk('g', { class: 'l-pair', 'pointer-events': 'none' }, board);
  const gMk = mk('g', { class: 'l-mk', 'pointer-events': 'none' }, board);
  const gErr = mk('g', { class: 'l-err', 'pointer-events': 'none' }, board);
  const gHint = mk('g', { class: 'l-hint', 'pointer-events': 'none' }, board);
  const px = (i: number): number => (i % n) * t;
  const py = (i: number): number => Math.floor(i / n) * t;

  interface CellEl {
    g: SVGGElement;
    key: string;
  }
  const cells: CellEl[] = [];
  const art = (v: number, sleeping: boolean): string => {
    const svg = sleeping ? sleepSvg(v, num, 'an-art') : num ? numberSvg(v, 'an-art') : animalSvg(v, 'an-art');
    return svg.replace('<svg ', `<svg width="${t - 4}" height="${t - 4}" x="2" y="2" `);
  };
  const paintCell = (i: number, pop: boolean): void => {
    const sv = st[i]!;
    const key = `${sv === S ? 1 : 0}`;
    let c = cells[i];
    if (!c) {
      const g = mk('g', { class: 'cl', 'data-cell': i }, gPc) as SVGGElement;
      c = { g, key: '' };
      cells[i] = c;
    }
    c.g.style.transform = `translate(${px(i)}px, ${py(i)}px)`;
    if (c.key !== key) {
      c.key = key;
      c.g.innerHTML = `<g class="cl-in${pop && !noMotion ? ' pop' : ''}">${art(level.g.charCodeAt(i) - 48, sv === S)}</g>`;
    }
  };
  const drawFloor = (): void => {
    gBg.replaceChildren();
    for (let i = 0; i < N; i++) {
      const r = Math.floor(i / n);
      const c = i % n;
      mk('rect', { x: c * t + 1, y: r * t + 1, width: t - 2, height: t - 2, rx: Math.max(4, t * 0.14), fill: (r + c) % 2 ? '#f0e6cf' : '#f7f0de' }, gBg);
    }
  };
  const drawMarks = (): void => {
    gMk.replaceChildren();
    for (let i = 0; i < N; i++) {
      if (st[i] !== A) continue;
      mk('rect', { x: px(i) + 2.5, y: py(i) + 2.5, width: t - 5, height: t - 5, rx: Math.max(4, t * 0.14), fill: 'none', stroke: '#2f9e63', 'stroke-width': 3, 'data-role': 'mark', 'data-cell': i }, gMk);
      // 色が 見えなくても わかるように、すみに ✓
      const x = px(i) + t - Math.max(8, t * 0.22) - 3;
      const y = py(i) + 3;
      const s = Math.max(8, t * 0.22);
      mk('path', { d: `M${x + s * 0.18} ${y + s * 0.55} l${s * 0.28} ${s * 0.3} l${s * 0.5} ${-s * 0.62}`, fill: 'none', stroke: '#2f9e63', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, gMk);
    }
  };
  // 1-1・1-2 だけ: となりあう おなじ子（ペア）を うすい てんせんで かこむ。1 匹 ねむらせたら 消す
  const showPairs = level.id === '1-1' || level.id === '1-2';
  const drawPairs = (): void => {
    gPair.replaceChildren();
    if (!showPairs || st.includes(S)) return;
    const r = Math.max(4, t * 0.14);
    for (let i = 0; i < N; i++) {
      for (const step of [1, n]) {
        if (step === 1 ? i % n === n - 1 : i + n >= N) continue;
        if (level.g[i] !== level.g[i + step]) continue;
        const w = step === 1 ? t * 2 : t;
        const h = step === 1 ? t : t * 2;
        mk('rect', { x: px(i) + 1.5, y: py(i) + 1.5, width: w - 3, height: h - 3, rx: r, fill: 'none', stroke: '#e3a13b', 'stroke-opacity': 0.85, 'stroke-width': 2.4, 'stroke-dasharray': '5 4', 'data-role': 'pair', 'data-cell': i }, gPair);
      }
    }
  };
  let errs = new Set<number>();
  const drawErrors = (): void => {
    gErr.replaceChildren();
    for (const i of errs) {
      mk('rect', { x: px(i) + 2, y: py(i) + 2, width: t - 4, height: t - 4, rx: Math.max(4, t * 0.14), fill: '#e5484d', 'fill-opacity': 0.14, stroke: '#d12f3a', 'stroke-width': 2.6, class: 'err-in', 'data-role': 'err', 'data-cell': i }, gErr);
      const s = Math.max(6, t * 0.16);
      const x = px(i) + 5;
      const y = py(i) + 5;
      mk('path', { d: `M${x} ${y} l${s} ${s} M${x + s} ${y} l${-s} ${s}`, stroke: '#d12f3a', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none', class: 'err-in' }, gErr);
    }
  };

  // ---- ヒント表示 ----
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gHint.replaceChildren();
  };
  const drawHint = (): void => {
    gHint.replaceChildren();
    const h = curHint;
    if (!h || h.kind === 'done') return;
    const col = '#ff9d2e';
    const r = Math.max(4, t * 0.14);
    if (h.kind === 'mistake') {
      for (const c of h.cells) mk('rect', { x: px(c) + 2, y: py(c) + 2, width: t - 4, height: t - 4, rx: r, fill: col, 'fill-opacity': 0.25, stroke: col, 'stroke-width': 3.6, class: 'hint-ring', 'data-role': 'hint-mistake', 'data-cell': c }, gHint);
      return;
    }
    for (const c of h.why) mk('rect', { x: px(c) + 3, y: py(c) + 3, width: t - 6, height: t - 6, rx: r, fill: 'none', stroke: col, 'stroke-width': 3, 'stroke-dasharray': '6 5', class: 'hint-ring', 'data-role': 'hint-why', 'data-cell': c }, gHint);
    mk('rect', { x: px(h.cell) + 2, y: py(h.cell) + 2, width: t - 4, height: t - 4, rx: r, fill: col, 'fill-opacity': 0.28, stroke: col, 'stroke-width': 3.6, class: 'hint-ring', 'data-role': 'hint-target', 'data-cell': h.cell }, gHint);
  };

  // ---- レイアウト（盤の大きさは JS が決める。操作では 1px も動かない）----
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w / n, h / n))));
    stage.style.width = `${n * t}px`;
    stage.style.height = `${n * t}px`;
    board.setAttribute('width', String(n * t));
    board.setAttribute('height', String(n * t));
    board.setAttribute('viewBox', `0 0 ${n * t} ${n * t}`);
    board.dataset.t = String(t);
    drawFloor();
    for (const c of cells) if (c) c.key = '';
    for (let i = 0; i < N; i++) paintCell(i, false);
    drawPairs();
    drawMarks();
    drawErrors();
    drawHint();
  };

  // ---- 表示 ----
  // 各ワールドの 1 面目だけ 手筋を 書く。ほかの 面は 空（盤を 見て もらう。ルールは ? に ある）。1-2 だけ 基本ルールを もう 1 度
  const baseMsg = (): string => (level.id.endsWith('-1') ? WORLD_TEXT[wi]!.teach : level.id === '1-2' ? '同じ子が 1 列に 1 匹だけになるようねむらせよう' : '');
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const errMsg = (): string => {
    for (const i of errs) {
      if (st[i] === S) {
        if (p.nbr[i]!.some((m) => st[m] === S)) return 'おやすみが隣りあってるよ（赤いマス）';
        return 'この子は眠るわけがないよ（同じ子が起きていない）';
      }
    }
    for (const i of errs) if (st[i] === A) return '印をつけた子がかぶってるよ（赤いマス）';
    return '起きてる子の島がわかれてるよ（赤いマス）';
  };
  /** quiet: なぞっている 最中は 赤を 出さない（指を はなしたら まとめて 出す） */
  const refresh = (quiet = false): void => {
    errs = errorCells(p, st);
    let s = 0;
    for (let i = 0; i < N; i++) if (st[i] === S) s++;
    q('.sleep-n').textContent = String(s);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    drawPairs();
    drawMarks();
    if (!quiet) drawErrors();
  };
  const persist = (): void => {
    if (cleared) return;
    if (!st.some((v) => v !== U) && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: Array.from(st).join(''), h: hintsUsed });
  };
  const repaintAll = (pop: number[] = []): void => {
    for (let i = 0; i < N; i++) paintCell(i, pop.includes(i));
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    setMsg('');
    const stn = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    let k = 0;
    for (let i = 0; i < N; i++) {
      if (st[i] === S) continue;
      const g = cells[i]!.g.firstElementChild as SVGGElement | null;
      if (!g) continue;
      g.classList.add('win');
      g.style.setProperty('--wd', `${(k++ % 8) * 60 + 300}ms`);
    }
    later(() => sfx.clear(), noMotion ? 0 : 400);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.4 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = '全部一人になったよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1400);
  };

  // ---- 書きこみ ----
  const snap = (): void => {
    undoStack.push(st.slice());
    if (undoStack.length > 400) undoStack.shift();
    stash = null;
  };
  /** セルへ 値を 入れる。変わったら true */
  const setCell = (i: number, v: number): boolean => {
    if (st[i] === v) return false;
    st[i] = v;
    paintCell(i, true);
    return true;
  };
  const afterEdit = (lastV: number, errBefore: number): void => {
    refresh();
    persist();
    if (solvedBySet(p, st)) {
      win();
      return;
    }
    if (lastV === S) sfx.sleep();
    else if (lastV === A) sfx.mark();
    else sfx.erase();
    if (errs.size) {
      if (errs.size > errBefore || !msgEl.classList.contains('note')) {
        setMsg(errMsg(), true);
        if (errs.size > errBefore) sfx.wrong();
      }
    } else if (msgEl.classList.contains('note')) setMsg(baseMsg());
  };

  // ---- ポインタ ----
  // タップ = 1 マス（さかい線の すぐ そばは 何もしない）/ 7px 動いたら ドラッグ = なぞって まとめて つける。
  // なぞりは 前の 位置から 今の 位置まで 補間し、となりへ はみ出すまで 今の マスに とどまり（ヒステリシス）、
  // 縦か 横に まっすぐ 動いたら その 線に 固定する（斜めに ぶれても 隣の 列を 塗らない）。
  // 通った 道を もどると 塗りが 巻きもどる。
  const kindOf = (): number => (mode === 'sleep' ? S : A);
  interface Down {
    id: number;
    x: number;
    y: number;
    cell: number; // タップ用（さかい線の そばなら -1）
    start: number; // なぞり用（さかい線の そばでも 今いる マス）
    sx: number;
    sy: number;
    painting: boolean;
    remove: boolean; // true: 同じ しるしを 消す / false: 空の マスに つける
    kind: number;
    changed: boolean;
    lx: number;
    ly: number;
    cur: number;
    lock: 0 | 1 | 2; // 1 = 横に 固定 / 2 = 縦に 固定
    free: boolean;
    stack: number[];
    prev: Map<number, number>;
    eb: number;
  }
  let down: Down | null = null;
  const posOf = (ev: PointerEvent): { x: number; y: number } => {
    const r = board.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const inBoard = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < n * t && y < n * t;
  const plainCell = (x: number, y: number): number => (inBoard(x, y) ? Math.floor(y / t) * n + Math.floor(x / t) : -1);
  /** タップ用: さかい線の そばは -1（どちらの マスか わからないので 何もしない） */
  const tapCell = (x: number, y: number): number => {
    const c = plainCell(x, y);
    if (c < 0) return -1;
    const dz = t * DEAD;
    const fx = x - Math.floor(x / t) * t;
    const fy = y - Math.floor(y / t) * t;
    const cx = c % n;
    const cy = Math.floor(c / n);
    if ((cx > 0 && fx < dz) || (cx < n - 1 && fx > t - dz) || (cy > 0 && fy < dz) || (cy < n - 1 && fy > t - dz)) return -1;
    return c;
  };
  const stickAxis = (v: number, prev: number, rate = STICK): number => {
    const m = t * rate;
    if (v >= prev * t - m && v < (prev + 1) * t + m) return prev;
    return Math.max(0, Math.min(n - 1, Math.floor(v / t)));
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || down || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const { x, y } = posOf(ev);
    const cell = tapCell(x, y);
    const start = plainCell(x, y);
    if (start < 0) return;
    ev.preventDefault();
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
    const kind = kindOf();
    down = {
      id: ev.pointerId, x: ev.clientX, y: ev.clientY, cell, start, sx: x, sy: y, painting: false,
      remove: st[start] === kind, kind, changed: false, lx: x, ly: y, cur: start, lock: 0, free: false, stack: [], prev: new Map(), eb: errs.size,
    };
  };
  const target = (d: Down): number => (d.remove ? U : d.kind);
  /** なぞりで マスへ 入れる（つける: 空の マスだけ / 消す: おなじ しるしの マスだけ。ほかの しるしは こわさない） */
  const applyAt = (d: Down, c: number): void => {
    if (d.prev.has(c)) return;
    const cur = st[c]!;
    if (d.remove ? cur !== d.kind : cur !== U) return;
    d.prev.set(c, cur);
    setCell(c, target(d));
    d.changed = true;
  };
  const rewind = (d: Down): void => {
    const top = d.stack.pop()!;
    if (d.prev.has(top) && !d.stack.includes(top)) {
      setCell(top, d.prev.get(top)!);
      d.prev.delete(top);
      d.changed = d.prev.size > 0;
      sfx.erase();
    }
  };
  const feed = (d: Down, x: number, y: number): void => {
    const cx0 = (d.start % n + 0.5) * t;
    const cy0 = (Math.floor(d.start / n) + 0.5) * t;
    if (d.lock === 0 && !d.free) {
      const dx = x - d.sx;
      const dy = y - d.sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > t * LOCK_AT) {
        if (Math.abs(dx) >= Math.abs(dy) * 1.5) d.lock = 1;
        else if (Math.abs(dy) >= Math.abs(dx) * 1.5) d.lock = 2;
        else d.free = true;
      }
    }
    if (d.lock === 1 && Math.abs(y - cy0) > t * UNLOCK_AT) {
      d.lock = 0;
      d.free = true;
    }
    if (d.lock === 2 && Math.abs(x - cx0) > t * UNLOCK_AT) {
      d.lock = 0;
      d.free = true;
    }
    const ex = d.lock === 2 ? cx0 : x;
    const ey = d.lock === 1 ? cy0 : y;
    if (!inBoard(ex, ey)) return;
    // 固定した 向きは ほとんど ヒステリシス なし（進む 方向は すぐ 次の マスへ。ぶれ止めは 固定が 受け持つ）
    const c = stickAxis(ey, Math.floor(d.cur / n), d.lock === 2 ? LOCK_STICK : STICK) * n + stickAxis(ex, d.cur % n, d.lock === 1 ? LOCK_STICK : STICK);
    if (c === d.cur) return;
    const stk = d.stack;
    const back = stk.length >= 2 && c === stk[stk.length - 2];
    // 巻きもどしは「はっきり もどった」ときだけ（指を はなす ときの 小さな ゆれで 最後の マスが 消えないように）。
    // 今の マスの 中心から 1 マス ちかく はなれて（= 前の マスの 中心あたりまで もどって）から
    if (back && Math.hypot(ex - (d.cur % n + 0.5) * t, ey - (Math.floor(d.cur / n) + 0.5) * t) < t * REWIND_AT) return;
    d.cur = c;
    if (back) {
      rewind(d);
      return;
    }
    stk.push(c);
    applyAt(d, c);
  };
  const onMove = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    const { x, y } = posOf(ev);
    if (!d.painting) {
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= TAP_PX) return;
      d.painting = true;
      if (curHint) clearHint();
      snap();
      d.stack.push(d.start);
      applyAt(d, d.start);
    }
    // 前の 位置から 今の 位置まで 経路を 補間して、通った マスを ぜんぶ 拾う
    const dist = Math.hypot(x - d.lx, y - d.ly);
    const steps = Math.max(1, Math.ceil(dist / (t / 4)));
    const before = d.prev.size;
    for (let k = 1; k <= steps; k++) feed(d, d.lx + ((x - d.lx) * k) / steps, d.ly + ((y - d.ly) * k) / steps);
    d.lx = x;
    d.ly = y;
    if (d.prev.size !== before) {
      refresh(true);
      if (solvedBySet(p, st)) {
        down = null;
        persist();
        win();
        return;
      }
      sfx.paint(target(d));
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    down = null;
    if (d.painting) {
      if (!d.changed) undoStack.pop();
      else afterEdit(target(d), d.eb);
      return;
    }
    if (d.cell < 0) return; // さかい線の そば: どちらか わからないので 何もしない
    if (curHint) clearHint();
    snap();
    const eb = errs.size;
    const v = st[d.cell] === d.kind ? U : d.kind; // タップは その しるしの 入り切り（ほかの しるしの マスは その場で かきかえる）
    setCell(d.cell, v);
    afterEdit(v, eb);
  };
  const onCancel = (ev: PointerEvent): void => {
    if (down && ev.pointerId === down.id) {
      if (down.painting && !down.changed) undoStack.pop();
      down = null;
    }
  };

  const restore = (s2: Int8Array): void => {
    st = s2.slice();
    repaintAll();
    refresh();
    persist();
    if (errs.size) setMsg(errMsg(), true);
    else setMsg(baseMsg());
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) restore(undoStack.pop()!);
    else if (stash) {
      const sh = stash;
      undoStack = sh.undo;
      stash = null;
      restore(sh.cur);
    } else return;
    sfx.back();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    if (!st.some((v) => v !== U)) return;
    stash = { cur: st.slice(), undo: undoStack };
    undoStack = [];
    sfx.back();
    restore(new Int8Array(N));
  };
  const doHint = (): void => {
    if (cleared) return;
    clearHint();
    const h = hintFor(p, st, level.sol);
    if (h.kind === 'done') return;
    sfx.hint();
    hintsUsed++;
    if (h.kind === 'move' && h.autoA.length) {
      snap();
      for (const c of h.autoA) setCell(c, A);
      refresh();
    }
    curHint = h;
    drawHint();
    setMsg(`${h.name} ― ${h.text}`, true);
    persist();
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 12000);
  };

  // ---- つけるものの きりかえ（ねむる / しるし）----
  const modeBtn = q<HTMLButtonElement>('.mode-btn');
  const MODE_ICO = {
    sleep: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 4.2a8 8 0 1 0 4.3 12.4 7 7 0 0 1-4.3-12.4z" fill="#7a63c9" /></svg>',
    mark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.8l4.4 4.4L19 7.2" fill="none" stroke="#2f9e63" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg>',
  };
  const setMode = (m: 'sleep' | 'mark'): void => {
    mode = m;
    modeBtn.classList.toggle('is-mark', m === 'mark');
    modeBtn.setAttribute('aria-pressed', String(m === 'mark'));
    modeBtn.querySelector('.mode-ico')!.innerHTML = MODE_ICO[m];
    modeBtn.querySelector('.mode-txt')!.textContent = m === 'mark' ? '印' : '眠る';
    modeBtn.setAttribute('aria-label', m === 'mark' ? 'タップで印をつける（押すと眠るに切り替え）' : 'タップで眠らせる（押すと印に切り替え）');
  };
  setMode('sleep');

  // もどすを おしつづけると 連続で もどる
  let holdTimer = 0;
  let holdRepeat = false;
  const stopHold = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
  };
  const onHoldDown = (ev: PointerEvent): void => {
    if (!(ev.target as HTMLElement).closest('.undo-btn') || undoBtn.disabled) return;
    holdRepeat = false;
    stopHold();
    holdTimer = window.setTimeout(() => {
      holdRepeat = true;
      undo();
      holdTimer = window.setInterval(() => {
        if (undoBtn.disabled) stopHold();
        else undo();
      }, 110);
    }, 420);
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.undo-btn') && holdRepeat) {
      holdRepeat = false;
      return;
    }
    if (el.closest('.mode-btn')) setMode(mode === 'sleep' ? 'mark' : 'sleep');
    else if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const noCtx = (ev: Event): void => ev.preventDefault();
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onHoldDown);
  root.addEventListener('pointerup', stopHold);
  root.addEventListener('pointercancel', stopHold);
  root.addEventListener('pointerleave', stopHold);
  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  board.addEventListener('contextmenu', noCtx);
  document.addEventListener('gesturestart', noCtx);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  window.addEventListener('orientationchange', layout);

  // ---- 開始（途中保存が あれば 戻す）----
  const saved = deps.store.progress(level.id);
  if (saved && saved.s.length === N) {
    const s2 = Int8Array.from(saved.s, (c) => Number(c));
    if (!solvedBySet(p, s2)) {
      st = s2;
      hintsUsed = saved.h;
    }
  }
  void makePuz;
  void solSet;
  void ANIMAL_NAME;
  layout();
  refresh();
  setMsg(errs.size ? errMsg() : baseMsg(), errs.size > 0);

  return () => {
    disposed = true;
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    window.removeEventListener('orientationchange', layout);
    document.removeEventListener('gesturestart', noCtx);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerdown', onHoldDown);
    root.removeEventListener('pointerup', stopHold);
    root.removeEventListener('pointercancel', stopHold);
    root.removeEventListener('pointerleave', stopHold);
    stopHold();
  };
}
