// 遊びかた・設定・開発者メニュー。素の DOM で、開くときに作って body に足し、閉じるときに外す。
import { animalSvg, demoRows, sleepSvg } from './art.ts';
import { isOn, setOn } from './sfx.ts';
import { settings, type Progress } from './storage.ts';

function openSheet(body: string, wire?: (root: HTMLElement, close: () => void) => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet">${body}</div>`;
  document.body.appendChild(overlay);
  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === overlay || t.closest('.sheet-close')) close();
  });
  wire?.(overlay, close);
}

export function openHelpSheet(): void {
  const cell = (svg: string, name: string, how: string): string => `<div class="lg-cell"><span class="lg-pic">${svg}</span><span class="lg-name">${name}</span><span class="lg-how">${how}</span></div>`;
  const ring = (c: string, extra = ''): string => `<svg viewBox="0 0 100 100" class="lg-svg"><rect x="8" y="8" width="84" height="84" rx="14" fill="#f7f0de" />${animalSvg(1, '').replace('<svg ', '<svg x="14" y="14" width="72" height="72" ')}${extra}<rect x="8" y="8" width="84" height="84" rx="14" fill="${c === '#e5484d' ? '#e5484d' : 'none'}" fill-opacity=".2" stroke="${c}" stroke-width="7" /></svg>`;
  openSheet(
    `<h2 class="sheet-title">遊びかた</h2>
     <ul class="help-list">
       <li>おなじ どうぶつが <b>同じ行・列に 2 匹</b> いてはいけない。かぶった子を <b>おやすみ</b> にして へらす。</li>
       <li>おやすみは <b>隣りあえない</b>。おきてる 子は <b>ぜんぶ つながる</b> 1 つの島。</li>
       <li>マスを <b>タップ</b>で おやすみ、もういちどで もとに。<b>なぞる</b>と まとめて ねむらせる（もどると 巻きもどる）。</li>
       <li>左下の <b>ねむる / しるし</b> を おすと、「ここは おきてる」の <b>しるし</b> を つけられる（メモ。クリアには 関係ない）。</li>
     </ul>
     ${demoRows()}
     <div class="lg-grid">
       ${cell(animalSvg(1, 'lg-svg'), 'ふつう', 'おきてる 子')}
       ${cell(sleepSvg(1, false, 'lg-svg'), 'おやすみ', 'ねむってる')}
       ${cell(ring('#2f9e63'), 'しるし', 'おきてる')}
       ${cell(ring('#e5484d'), '赤', 'ルール違反')}
     </div>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
  );
}

export function openSettingsSheet(): void {
  openSheet(
    `<h2 class="sheet-title">設定</h2>
     <div class="sheet-row static">
       <span>効果音</span>
       <button class="switch mute-toggle" type="button" role="switch" aria-checked="${isOn()}" aria-label="効果音の入切"></button>
     </div>
     <div class="sheet-row static">
       <span>数字で 表示（つぎの 面から）</span>
       <button class="switch num-toggle" type="button" role="switch" aria-checked="${settings.num()}" aria-label="どうぶつを 数字で 表示"></button>
     </div>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
    (root) => {
      const nt = root.querySelector<HTMLButtonElement>('.num-toggle')!;
      nt.addEventListener('click', () => {
        const next = !settings.num();
        settings.setNum(next);
        nt.setAttribute('aria-checked', String(next));
      });
      const t = root.querySelector<HTMLButtonElement>('.mute-toggle')!;
      t.addEventListener('click', () => {
        const next = !isOn();
        setOn(next);
        t.setAttribute('aria-checked', String(next));
      });
    },
  );
}

export function openDevSheet(store: Progress, refresh: () => void): void {
  openSheet(
    `<h2 class="sheet-title">テストツール</h2>
     <p class="dev-note">本番では使わない、動作確認用のボタンです。</p>
     <button class="sheet-row unlock-all" type="button">全ステージ開放</button>
     <button class="sheet-row danger clear-all" type="button">きろくを ぜんぶ けす</button>
     <p class="dev-status"></p>
     <button class="sheet-link sheet-close" type="button">とじる</button>`,
    (root) => {
      const status = root.querySelector<HTMLElement>('.dev-status')!;
      root.querySelector('.unlock-all')!.addEventListener('click', () => {
        store.unlockAll();
        status.textContent = '全ステージを開放しました。';
        refresh();
      });
      root.querySelector('.clear-all')!.addEventListener('click', () => {
        if (!window.confirm('きろくを ぜんぶ けしますか？')) return;
        store.clear();
        status.textContent = 'きろくを消しました。';
        refresh();
      });
    },
  );
}
