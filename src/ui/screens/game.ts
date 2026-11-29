import { getLevel, nextLevelId, worldIndexOf } from '../../levels.ts';
import { A, S, U, WORLD_TEXT, errorCells, hintFor, makePuz, puzOf, solvedBySet, type Hint, type Puz } from '../../logic.ts';
import { ANIMAL_NAME, animalSvg, numberSvg, sleepSvg } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { settings } from '../storage.ts';
import type { Deps } from '../types.ts';

const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 72; // 1 マスの最大（px）
const MIN_T = 30; // 1 マスの最小
const TAP_PX = 7; // これ以上 動いたら ドラッグ
const SVGNS = 'http://www.w3.org/2000/svg';
const next3 = (v: number): number => (v === U ? S : v === S ? A : U);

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
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="もどる">${iconBack()}</button></div>
          <h1 class="title">ステージ ${level.id}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">おやすみ</span><span class="stat-num sleep-n">0</span><span class="stat-label">/ ${level.sol.length}</span></span>
          <span class="stat"><span class="stat-label">かぶり</span><span class="stat-num dup-n">0</span><span class="stat-label">匹</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。マスを タップで おやすみ、もういちどで しるし、もういちどで もとに もどる"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="ひとつもどす" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やりなおし">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">ぜんぶ ひとりに なった！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">つぎへ</button>
            <button class="sheet-btn quiet again-btn" type="button">もういちど</button>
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
  let errs = new Set<number>();
  const drawErrors = (): void => {
    gErr.replaceChildren();
    for (const i of errs) {
      mk('rect', { x: px(i) + 2, y: py(i) + 2, width: t - 4, height: t - 4, rx: Math.max(4, t * 0.14), fill: '#e5484d', 'fill-opacity': 0.2, stroke: '#d12f3a', 'stroke-width': 3.2, 'data-role': 'err', 'data-cell': i }, gErr);
      const s = Math.max(6, t * 0.16);
      const x = px(i) + 5;
      const y = py(i) + 5;
      mk('path', { d: `M${x} ${y} l${s} ${s} M${x + s} ${y} l${-s} ${s}`, stroke: '#d12f3a', 'stroke-width': 2.8, 'stroke-linecap': 'round', fill: 'none' }, gErr);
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
    drawMarks();
    drawErrors();
    drawHint();
  };

  // ---- 表示 ----
  const baseMsg = (): string => (level.id.endsWith('-1') ? WORLD_TEXT[wi]!.teach : 'おなじ子が 1 列に 1 匹だけに なるよう ねむらせよう');
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const errMsg = (): string => {
    for (const i of errs) {
      if (st[i] === S) {
        if (p.nbr[i]!.some((m) => st[m] === S)) return 'おやすみが 隣りあってるよ（赤い マス）';
        return 'この子は ねむる わけが ないよ（おなじ子が おきて いない）';
      }
    }
    for (const i of errs) if (st[i] === A) return 'しるしを つけた 子が かぶってるよ（赤い マス）';
    return 'おきてる 子の 島が わかれてるよ（赤い マス）';
  };
  const dupCount = (): number => {
    let k = 0;
    for (let i = 0; i < N; i++) if (st[i] !== S && p.peers[i]!.some((m) => st[m] !== S)) k++;
    return k;
  };
  const refresh = (): void => {
    errs = errorCells(p, st);
    let s = 0;
    for (let i = 0; i < N; i++) if (st[i] === S) s++;
    q('.sleep-n').textContent = String(s);
    q('.dup-n').textContent = String(dupCount());
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    drawMarks();
    drawErrors();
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
    srEl.textContent = 'ぜんぶ ひとりに なったよ';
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

  // ---- ポインタ（タップ = 1 マス / 7px 動いたら ドラッグ = なぞって おなじ状態に）----
  interface Down {
    id: number;
    x: number;
    y: number;
    cell: number;
    painting: boolean;
    target: number;
    changed: boolean;
    lx: number;
    ly: number;
  }
  let down: Down | null = null;
  const posOf = (ev: PointerEvent): { x: number; y: number } => {
    const r = board.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const cellOf = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= n * t || y >= n * t) return -1;
    return Math.floor(y / t) * n + Math.floor(x / t);
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || down || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const { x, y } = posOf(ev);
    const cell = cellOf(x, y);
    if (cell < 0) return;
    ev.preventDefault();
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
    down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, cell, painting: false, target: next3(st[cell]!), changed: false, lx: x, ly: y };
  };
  const paintAt = (cell: number): void => {
    if (!down || cell < 0) return;
    if (setCell(cell, down.target)) down.changed = true;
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
      paintAt(d.cell);
    }
    // 前の 位置から 今の 位置まで 経路を 補間して、通った マスを ぜんぶ 塗る
    const dist = Math.hypot(x - d.lx, y - d.ly);
    const steps = Math.max(1, Math.ceil(dist / (t / 4)));
    for (let k = 1; k <= steps; k++) paintAt(cellOf(d.lx + ((x - d.lx) * k) / steps, d.ly + ((y - d.ly) * k) / steps));
    d.lx = x;
    d.ly = y;
    if (d.changed) {
      const eb = errs.size;
      refresh();
      if (solvedBySet(p, st)) {
        down = null;
        persist();
        win();
        return;
      }
      if (errs.size > eb) sfx.wrong();
      sfx.paint(d.target);
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    down = null;
    if (d.painting) {
      if (!d.changed) undoStack.pop();
      else afterEdit(d.target, 0);
      return;
    }
    const { x, y } = posOf(ev);
    if (cellOf(x, y) !== d.cell) return;
    if (curHint) clearHint();
    snap();
    const eb = errs.size;
    setCell(d.cell, d.target);
    afterEdit(d.target, eb);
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

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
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
  };
}
