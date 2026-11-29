// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// どうぶつ 9 種は 色だけでなく 耳・鼻・目の 形でも 見分けられる:
//   1 ねこ（とがった耳・ひげ） 2 いぬ（たれ耳・黒い鼻） 3 うさぎ（長い耳） 4 くま（丸い耳・茶色）
//   5 ぶた（大きな 鼻） 6 ぱんだ（黒い 目の まわり） 7 きつね（白い ほお・とがった 鼻先） 8 かえる（とび出た 目） 9 ひよこ（くちばし・ちょろ毛）
// 数字で 表示する 設定も ある（どうぶつの かわりに 1〜9 の 数字）。

const INK = '#3b2a3c';
const wrap = (body: string, cls = ''): string => `<svg viewBox="0 0 100 100" aria-hidden="true" class="${cls}">${body}</svg>`;

export const ANIMAL_NAME = ['', 'ねこ', 'いぬ', 'うさぎ', 'くま', 'ぶた', 'ぱんだ', 'きつね', 'かえる', 'ひよこ'];
/** 数字モードの 地の色（どうぶつの 色と おなじ 並び） */
export const ANIMAL_COLOR = ['', '#f2a65a', '#e8c48a', '#ffd9e2', '#b07a4a', '#ffb8c8', '#f4f4f4', '#ee7a2c', '#7cc46a', '#ffd84a'];

const eyes = (y = 54, dx = 15, r = 5.4): string =>
  `<circle cx="${50 - dx}" cy="${y}" r="${r}" fill="${INK}" /><circle cx="${50 + dx}" cy="${y}" r="${r}" fill="${INK}" />` +
  `<circle cx="${50 - dx + 1.8}" cy="${y - 2}" r="${r * 0.38}" fill="#fff" /><circle cx="${50 + dx + 1.8}" cy="${y - 2}" r="${r * 0.38}" fill="#fff" />`;
const happyEyes = (y = 54, dx = 15): string =>
  `<path d="M${50 - dx - 7} ${y + 2} q7 -9 14 0 M${50 + dx - 7} ${y + 2} q7 -9 14 0" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" />`;

function animalBody(k: number, happy = false): string {
  switch (k) {
    case 1: // ねこ
      return (
        `<path d="M13 48 L18 10 L46 29 Z M87 48 L82 10 L54 29 Z" fill="#f2a65a" stroke="#7a4a22" stroke-width="4" stroke-linejoin="round" />` +
        `<path d="M22 36 L24 21 L37 30 Z M78 36 L76 21 L63 30 Z" fill="#ffc6cf" />` +
        `<ellipse cx="50" cy="60" rx="39" ry="33" fill="#f2a65a" stroke="#7a4a22" stroke-width="4" />` +
        `<path d="M50 30 v9 M41 32 l2.4 7 M59 32 l-2.4 7" stroke="#b9722f" stroke-width="3.4" stroke-linecap="round" />` +
        (happy ? happyEyes(57, 16) : eyes(57, 16, 5.8)) +
        `<path d="M45 65 h10 l-5 5 z" fill="#f08aa0" /><path d="M50 70 q-4 6 -9 3 M50 70 q4 6 9 3" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" />` +
        `<path d="M16 62 l-12 -3 M16 68 l-12 3 M84 62 l12 -3 M84 68 l12 3" stroke="#7a4a22" stroke-width="2.4" stroke-linecap="round" />`
      );
    case 2: // いぬ
      return (
        `<ellipse cx="17" cy="48" rx="11" ry="23" transform="rotate(14 17 48)" fill="#9a6a38" stroke="#5e3f1c" stroke-width="3.6" />` +
        `<ellipse cx="83" cy="48" rx="11" ry="23" transform="rotate(-14 83 48)" fill="#9a6a38" stroke="#5e3f1c" stroke-width="3.6" />` +
        `<ellipse cx="50" cy="56" rx="35" ry="34" fill="#f1dcb4" stroke="#5e3f1c" stroke-width="3.6" />` +
        `<ellipse cx="50" cy="68" rx="19" ry="14" fill="#fff6e2" />` +
        (happy ? happyEyes(50, 16) : eyes(50, 16, 5.4)) +
        `<ellipse cx="50" cy="62" rx="8.5" ry="6.2" fill="${INK}" /><path d="M50 68 v5 M50 73 q-6 6 -11 1 M50 73 q6 6 11 1" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" />` +
        `<path d="M44 78 q6 10 12 0 z" fill="#f08aa0" />`
      );
    case 3: // うさぎ
      return (
        `<ellipse cx="34" cy="24" rx="9.5" ry="23" fill="#fff" stroke="#9a8aa6" stroke-width="3.6" /><ellipse cx="66" cy="24" rx="9.5" ry="23" fill="#fff" stroke="#9a8aa6" stroke-width="3.6" />` +
        `<ellipse cx="34" cy="26" rx="4.6" ry="15" fill="#ffc6cf" /><ellipse cx="66" cy="26" rx="4.6" ry="15" fill="#ffc6cf" />` +
        `<ellipse cx="50" cy="66" rx="35" ry="29" fill="#fff" stroke="#9a8aa6" stroke-width="3.6" />` +
        `<ellipse cx="25" cy="73" rx="6.5" ry="4.5" fill="#ffc6cf" opacity=".85" /><ellipse cx="75" cy="73" rx="6.5" ry="4.5" fill="#ffc6cf" opacity=".85" />` +
        (happy ? happyEyes(62, 16) : eyes(62, 16, 5.6)) +
        `<path d="M45 70 h10 l-5 4.6 z" fill="#f08aa0" /><path d="M50 74 v4 M50 78 q-5 4 -9 0 M50 78 q5 4 9 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" />` +
        `<rect x="46.4" y="80" width="3.4" height="6" rx="1" fill="#fff" stroke="#9a8aa6" stroke-width="1.6" /><rect x="50.4" y="80" width="3.4" height="6" rx="1" fill="#fff" stroke="#9a8aa6" stroke-width="1.6" />`
      );
    case 4: // くま
      return (
        `<circle cx="21" cy="30" r="13" fill="#b07a4a" stroke="#5e3a1a" stroke-width="3.6" /><circle cx="79" cy="30" r="13" fill="#b07a4a" stroke="#5e3a1a" stroke-width="3.6" />` +
        `<circle cx="21" cy="30" r="6" fill="#e6c09a" /><circle cx="79" cy="30" r="6" fill="#e6c09a" />` +
        `<circle cx="50" cy="58" r="37" fill="#b07a4a" stroke="#5e3a1a" stroke-width="3.6" />` +
        `<ellipse cx="50" cy="70" rx="17" ry="13" fill="#ead2b0" />` +
        (happy ? happyEyes(52, 17) : eyes(52, 17, 5.2)) +
        `<ellipse cx="50" cy="64" rx="6.4" ry="4.6" fill="${INK}" /><path d="M50 68 v4 M50 72 q-5 5 -9 1 M50 72 q5 5 9 1" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" />`
      );
    case 5: // ぶた
      return (
        `<path d="M15 40 L26 10 L48 27 Z M85 40 L74 10 L52 27 Z" fill="#ff9fb6" stroke="#b5506c" stroke-width="3.8" stroke-linejoin="round" />` +
        `<ellipse cx="50" cy="58" rx="39" ry="34" fill="#ffb8c8" stroke="#b5506c" stroke-width="3.8" />` +
        (happy ? happyEyes(48, 19) : eyes(48, 19, 5.4)) +
        `<ellipse cx="50" cy="68" rx="19" ry="13.5" fill="#ff8fa8" stroke="#b5506c" stroke-width="3" />` +
        `<ellipse cx="43" cy="68" rx="3.4" ry="5" fill="#8a3550" /><ellipse cx="57" cy="68" rx="3.4" ry="5" fill="#8a3550" />`
      );
    case 6: // ぱんだ
      return (
        `<circle cx="21" cy="28" r="14" fill="${INK}" /><circle cx="79" cy="28" r="14" fill="${INK}" />` +
        `<circle cx="50" cy="58" r="37" fill="#fff" stroke="${INK}" stroke-width="3.6" />` +
        `<ellipse cx="33" cy="54" rx="9.5" ry="12.5" transform="rotate(24 33 54)" fill="${INK}" /><ellipse cx="67" cy="54" rx="9.5" ry="12.5" transform="rotate(-24 67 54)" fill="${INK}" />` +
        (happy ? `<path d="M27 56 q6 -8 12 0 M61 56 q6 -8 12 0" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" />` : `<circle cx="34" cy="55" r="4" fill="#fff" /><circle cx="66" cy="55" r="4" fill="#fff" /><circle cx="35" cy="55.6" r="2" fill="${INK}" /><circle cx="65" cy="55.6" r="2" fill="${INK}" />`) +
        `<ellipse cx="50" cy="69" rx="7" ry="5" fill="${INK}" /><path d="M50 74 q-5 6 -10 2 M50 74 q5 6 10 2" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" />`
      );
    case 7: // きつね
      return (
        `<path d="M12 52 L14 5 L46 27 Z M88 52 L86 5 L54 27 Z" fill="#ee7a2c" stroke="#7a3a10" stroke-width="3.8" stroke-linejoin="round" />` +
        `<path d="M19 30 L16 11 L33 24 Z M81 30 L84 11 L67 24 Z" fill="${INK}" />` +
        `<path d="M10 48 Q50 18 90 48 Q84 88 50 96 Q16 88 10 48 Z" fill="#ee7a2c" stroke="#7a3a10" stroke-width="3.8" stroke-linejoin="round" />` +
        `<path d="M12 52 Q30 74 50 68 Q70 74 88 52 Q84 88 50 96 Q16 88 12 52 Z" fill="#fff" />` +
        (happy ? happyEyes(52, 19) : `<path d="M22 50 q6 -4 12 2 M78 50 q-6 -4 -12 2" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" /><circle cx="31" cy="55" r="3.6" fill="${INK}" /><circle cx="69" cy="55" r="3.6" fill="${INK}" />`) +
        `<ellipse cx="50" cy="86" rx="6" ry="4.4" fill="${INK}" />`
      );
    case 8: // かえる
      return (
        `<ellipse cx="50" cy="64" rx="42" ry="29" fill="#7cc46a" stroke="#2f6a2a" stroke-width="3.8" />` +
        `<circle cx="29" cy="34" r="15" fill="#7cc46a" stroke="#2f6a2a" stroke-width="3.8" /><circle cx="71" cy="34" r="15" fill="#7cc46a" stroke="#2f6a2a" stroke-width="3.8" />` +
        (happy ? `<path d="M20 36 q9 -10 18 0 M62 36 q9 -10 18 0" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" />` : `<circle cx="29" cy="34" r="9" fill="#fff" /><circle cx="71" cy="34" r="9" fill="#fff" /><circle cx="30" cy="35" r="4.6" fill="${INK}" /><circle cx="70" cy="35" r="4.6" fill="${INK}" />`) +
        `<path d="M22 66 Q50 92 78 66" fill="none" stroke="#2f6a2a" stroke-width="3.6" stroke-linecap="round" />` +
        `<circle cx="44" cy="56" r="2" fill="#2f6a2a" /><circle cx="56" cy="56" r="2" fill="#2f6a2a" />` +
        `<ellipse cx="22" cy="68" rx="6" ry="4" fill="#ff9fb6" opacity=".8" /><ellipse cx="78" cy="68" rx="6" ry="4" fill="#ff9fb6" opacity=".8" />`
      );
    default: // 9 ひよこ
      return (
        `<path d="M50 22 q-3 -11 -11 -14 M50 22 q1 -12 8 -16 M50 22 q5 -9 14 -9" fill="none" stroke="#c99a10" stroke-width="3.6" stroke-linecap="round" />` +
        `<circle cx="50" cy="58" r="37" fill="#ffd84a" stroke="#b98a0a" stroke-width="3.8" />` +
        (happy ? happyEyes(52, 17) : eyes(52, 17, 5.2)) +
        `<path d="M41 62 L59 62 L50 74 Z" fill="#ff8a2a" stroke="#b5520a" stroke-width="2.6" stroke-linejoin="round" />` +
        `<ellipse cx="25" cy="66" rx="6.5" ry="4.4" fill="#ff9f7a" opacity=".75" /><ellipse cx="75" cy="66" rx="6.5" ry="4.4" fill="#ff9f7a" opacity=".75" />`
      );
  }
}

/** どうぶつ 1 匹（1 マスに 入る） */
export function animalSvg(k: number, cls = 'an-art', happy = false): string {
  return wrap(animalBody(k, happy), cls);
}
/** 数字 1 つ（数字モード） */
export function numberSvg(k: number, cls = 'an-art'): string {
  return wrap(
    `<circle cx="50" cy="50" r="40" fill="${ANIMAL_COLOR[k]}" stroke="${INK}" stroke-width="5" />` +
      `<text x="50" y="68" text-anchor="middle" font-size="54" font-weight="800" fill="${INK}" font-family="system-ui,sans-serif">${k}</text>`,
    cls,
  );
}
export const pieceSvg = (k: number, num: boolean, cls = 'an-art'): string => (num ? numberSvg(k, cls) : animalSvg(k, cls));

/** おやすみ（ねむってる 絵: くらい 地に うすい どうぶつ と ZZ）。マスの 外側へ はみ出さない */
export function sleepSvg(k: number, num: boolean, cls = 'an-art'): string {
  const inner = num
    ? `<circle cx="50" cy="50" r="40" fill="${ANIMAL_COLOR[k]}" stroke="${INK}" stroke-width="5" /><text x="50" y="68" text-anchor="middle" font-size="54" font-weight="800" fill="${INK}" font-family="system-ui,sans-serif">${k}</text>`
    : animalBody(k);
  return wrap(
    `<rect x="2" y="2" width="96" height="96" rx="16" fill="#4b4668" />` +
      `<g opacity=".42" transform="translate(12 16) scale(.76)">${inner}</g>` +
      `<text x="64" y="40" font-size="30" font-weight="800" fill="#e8e2ff" font-family="system-ui,sans-serif">z</text>` +
      `<text x="78" y="24" font-size="20" font-weight="800" fill="#cfc6f2" font-family="system-ui,sans-serif">z</text>`,
    cls,
  );
}

/** ☆ ほか: 起きてるの しるし（わっか）は 盤の 側で 描く */

/** あそびかた用: 4 マスの 横ならび（かぶりを ねむらせる） */
export function demoRows(): string {
  const cs = 34;
  const w = cs * 4;
  const row = (vs: (number | string)[], y: number): string => {
    let o = '';
    vs.forEach((v, i) => {
      o += `<rect x="${i * cs + 1}" y="${y + 1}" width="${cs - 2}" height="${cs - 2}" rx="6" fill="${i % 2 ? '#f0e6cf' : '#f7f0de'}" />`;
      const body = typeof v === 'number' ? animalSvg(v, '') : sleepSvg(Number(String(v).slice(1)), false, '');
      o += body.replace('<svg ', `<svg x="${i * cs + 3}" y="${y + 3}" width="${cs - 6}" height="${cs - 6}" `);
    });
    return o;
  };
  return (
    `<svg viewBox="0 0 ${w} ${cs * 2 + 22}" class="demo" aria-hidden="true">` +
    row([1, 4, 5, 1], 0) +
    `<path d="M${w / 2} ${cs + 3} v10 m-5 -4 l5 5 l5 -5" fill="none" stroke="#735056" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` +
    row([1, 4, 5, 's1'], cs + 20) +
    `</svg>`
  );
}

/** アプリアイコン: ねこ・ねむる ねこ・いぬ */
export function iconSvg(): string {
  const tile = (x: number, y: number, s: number, body: string): string => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
  const cell = (x: number, y: number, body: string): string => `<rect x="${x}" y="${y}" width="29" height="29" rx="7" fill="#f7f0de" stroke="#d4c6a4" stroke-width="1.6" />${tile(x + 2.5, y + 2.5, 0.24, body)}`;
  return (
    `<rect width="100" height="100" fill="#f6f5ef" />` +
    `<rect x="4" y="22" width="92" height="56" rx="12" fill="#efe5cc" stroke="#d4c6a4" stroke-width="3" />` +
    cell(8, 35, animalBody(1)) +
    `<g transform="translate(36.5 35)">${tile(0, 0, 0.29, sleepSvg(1, false, '').replace(/^<svg[^>]*>|<\/svg>$/g, ''))}</g>` +
    cell(65, 35, animalBody(2))
  );
}

/** ホームの絵: 3×3 の盤。ねこ・いぬ…が ときどき ねむる（CSS） */
export function heroHtml(): string {
  const t = 100;
  const grid = [
    [1, 2, 3],
    [2, 'z1', 1],
    [3, 1, 4],
  ];
  let bg = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) bg += `<rect x="${c * t + 4}" y="${r * t + 4}" width="${t - 8}" height="${t - 8}" rx="14" fill="${(r + c) % 2 ? '#efe5cc' : '#f7f0de'}" />`;
  let pcs = '';
  let k = 0;
  const inner = (s: string): string => s.replace(/^<svg[^>]*>|<\/svg>$/g, '');
  grid.forEach((row, r) =>
    row.forEach((v, c) => {
      const tr = `translate(${c * t} ${r * t})`;
      if (typeof v === 'string') {
        pcs += `<g transform="${tr}"><g class="hf hf-a" style="animation-delay:${(k % 3) * 0.4}s">${animalBody(Number(v.slice(1)))}</g><g class="hf hf-b" style="animation-delay:${(k % 3) * 0.4}s">${inner(sleepSvg(Number(v.slice(1)), false, ''))}</g></g>`;
        k++;
      } else pcs += `<g transform="${tr}">${animalBody(v)}</g>`;
    }),
  );
  return `<div class="hero" role="img" aria-label="どうぶつが ならぶ 盤の絵"><svg class="hero-svg" viewBox="0 0 300 300">${bg}${pcs}</svg></div>`;
}
