// 文字の計測と描画 (PC 版 text.cpp / Android 版 Txt.java の移植)。フォントはページに入れた Noto Sans JP
// 色は Android と同じ 0xAARRGGBB の数で扱う
import { copyLbl } from './labels.js';

export const FAMILY = 'GBCNoto';
const FALLBACK = '"Noto Sans JP","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Yu Gothic","Meiryo",sans-serif';
export const fontOf = (px, b) => `${b ? 700 : 400} ${px}px ${FAMILY},${FALLBACK}`;

const mctx = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas')).getContext('2d');
const cache = [new Map(), new Map()];

/** フォントを読み込む (読み込み後は幅の覚えを捨てる) */
export async function loadFonts(base) {
  try {
    const faces = [new FontFace(FAMILY, `url(${base}fonts/NotoJP-Regular.woff2)`, { weight: '400' }),
      new FontFace(FAMILY, `url(${base}fonts/NotoJP-Bold.woff2)`, { weight: '700' })];
    for (const f of faces) { await f.load(); document.fonts.add(f); }
  } catch (e) { /* 読めないときは端末の字で出す */ }
  cache[0].clear(); cache[1].clear();
}

export function css(c) {
  c >>>= 0;
  return `rgba(${(c >>> 16) & 0xFF},${(c >>> 8) & 0xFF},${c & 0xFF},${(((c >>> 24) & 0xFF) / 255).toFixed(3)})`;
}

/** 文字の大きさ 1px あたりの幅 */
export function em(s, b) {
  const m = cache[b ? 1 : 0];
  const v = m.get(s);
  if (v !== undefined) return v;
  mctx.font = fontOf(100, b);
  const w = mctx.measureText(s).width / 100;
  if (m.size > 4000) m.clear();
  m.set(s, w);
  return w;
}

/** x はそろえ方 (align: 0 左 / 1 中央 / 2 右) の基準。cy は字の見た目の中心 */
export function draw(g, s, x, cy, size, color, b, align) {
  if (s == null || s === '' || size < 1) return;
  const w = em(s, b) * size;
  const left = align === 1 ? x - w / 2 : (align === 2 ? x - w : x);
  g.font = fontOf(size, b);
  g.fillStyle = css(color);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(s, left, cy + 0.38 * size); // 字の見た目の中心はベースラインから 0.38 字分上
}

export function fit(lines, w, h, maxpx, b = true) {
  if (!lines.length) return maxpx;
  let s = maxpx;
  for (const l of lines) { const e = em(l, b); if (e > 0) s = Math.min(s, w / e); }
  s = Math.min(s, h / (lines.length * 1.12));
  return Math.max(s, 1);
}

export function alpha(c, a) {
  const al = Math.round(((c >>> 24) & 0xFF) * Math.max(0, Math.min(1, a)));
  return ((al << 24) | (c & 0xFFFFFF)) >>> 0;
}

const cpLen = (s) => [...s].length;

function split2(t, sep) {
  const r = [];
  if (sep != null) {
    const parts = t.split(sep);
    if (parts.length < 2) return [t];
    let best = 1e9;
    for (let i = 1; i < parts.length; i++) {
      const a = parts.slice(0, i).map((p) => p + sep).join('');
      const bb = parts.slice(i).join(sep);
      const d = Math.abs(em(a, true) - em(bb, true));
      if (d < best) { best = d; r.length = 0; r.push(a, bb); }
    }
    return r;
  }
  const cps = [...t];
  const h = Math.floor((cps.length + 1) / 2);
  return [cps.slice(0, h).join(''), cps.slice(h).join('')];
}

/** 添える文字が「長押し Shift」の形なら、「長押し」を「長」の印 (小さな枠) に縮めて描く。印の右に書く名前を返す (違えば null) */
const HOLD = '長押し ', HOLD_BOX = 0.98, HOLD_GAP = 0.22; // 印の枠の大きさと、名前とのすき間 (文字の大きさに対して)
const holdRest = (s) => (s.startsWith(HOLD) && s.length > HOLD.length ? s.slice(HOLD.length) : null);
const subEm = (s) => { const r = holdRest(s); return r != null ? HOLD_BOX + HOLD_GAP + em(r, true) : em(s, true); };

function nameFit(l, w, h, maxpx) {
  const r = {};
  r.nl = l.main;
  r.ns = fit(r.nl, w, h * (r.nl.length === 1 ? 0.58 : 0.66), maxpx * 0.9);
  const sc = l.sub.join('');
  r.sl = [sc];
  r.ss = Math.min(maxpx * 0.62, (w - 2) / Math.max(subEm(sc) * 1.08, 0.1));
  if (r.ss < maxpx * 0.4 && sc.includes('+')) {
    r.sl = split2(sc, '+');
    r.ss = maxpx * 0.5;
    for (const x of r.sl) r.ss = Math.min(r.ss, (w - 2) / Math.max(subEm(x) * 1.08, 0.1));
  }
  r.ss = Math.min(r.ss, r.ns * 0.75);
  if (r.nl.length > 1 && !l.alias) r.ss *= 0.84; // 名前が 2 行のときは、キーの縁に付かないように少し小さく
  const tot = r.nl.length * r.ns * 1.12 + r.sl.length * r.ss * 1.1;
  if (tot > h) { r.ns *= h / tot; r.ss *= h / tot; }
  return r;
}

function modFit(l, w, h, maxpx) {
  const r = {};
  const top = l.top[0];
  r.tl = [top];
  r.ts = Math.min(maxpx * 0.55, (w - 4) / Math.max(em(top, true), 0.1));
  const mods = top.split('+');
  if (r.ts < maxpx * 0.45 && mods.length > 1) {
    r.tl = [];
    if (mods.length === 2) r.tl.push(mods[0], mods[1]);
    else for (let i = 0; i < mods.length; i += 2) r.tl.push(mods[i] + (i + 1 < mods.length ? '+' + mods[i + 1] : ''));
    r.ts = maxpx * 0.48;
    for (const x of r.tl) r.ts = Math.min(r.ts, (w - 4) / Math.max(em(x, true), 0.1));
  }
  const ks0 = fit(l.main, w, h * (r.tl.length === 1 ? 0.62 : 0.5), maxpx);
  const n = r.tl.length;
  r.ks = Math.min(ks0, (h - n * r.ts * 1.05) / 1.15);
  if (r.ks < r.ts / 0.55) {
    r.ks = Math.min(ks0, h / (n * 0.55 * 1.05 + 1.15));
    r.ts = Math.min(r.ts, 0.55 * r.ks);
  }
  return r;
}

/** そのラベルがいちばん大きく書けるときの大きさ */
export function labelMax(l, w, h) {
  if (l.top.length) return modFit(l, w, h, 999).ks;
  if (l.sub.length) return nameFit(l, w, h, 999).ns / 0.9;
  return fit(l.main, w, h, 999);
}

/** 別名称に改行がないときは、2 行に折ったほうが 2 割以上大きく書けるときだけ折る (5 文字以上) */
function autoBreak(l0, w, h, maxpx) {
  if (!l0.alias || l0.main.length !== 1 || cpLen(l0.main[0]) < 5) return l0;
  const l2 = copyLbl(l0);
  l2.main = split2(l0.main[0], null);
  const a = l0.sub.length === 0 ? fit(l0.main, w, h, maxpx) : nameFit(l0, w, h, maxpx).ns;
  const b = l2.sub.length === 0 ? fit(l2.main, w, h, maxpx) : nameFit(l2, w, h, maxpx).ns;
  return b > a * 1.2 ? l2 : l0;
}

/** キーの文字 (Lbl) を枠の中に描く。maxpx は 1U のキーの文字の上限 */
export function label(g, l0, x, y, w, h, maxpx, c) {
  if (w <= 2 || h <= 2 || !l0) return;
  const l = autoBreak(l0, w, h, maxpx);
  const cx = x + w / 2;
  const ls = [];
  if (l.top.length) {
    const m = modFit(l, w, h, maxpx);
    for (const t of m.tl) ls.push({ s: t, size: m.ts, lh: m.ts * 1.05, col: alpha(c, 0.8) });
    for (const t of l.main) ls.push({ s: t, size: m.ks, lh: m.ks * 1.15, col: c });
  } else if (l.sub.length) {
    const m = nameFit(l, w, h, maxpx);
    for (const t of m.nl) ls.push({ s: t, size: m.ns, lh: m.ns * 1.12, col: c });
    for (const t of m.sl) ls.push({ s: t, size: m.ss, lh: m.ss * 1.1, col: alpha(c, 0.7) });
  } else {
    const s = fit(l.main, w, h, maxpx);
    for (const t of l.main) ls.push({ s: t, size: s, lh: s * 1.12, col: c });
  }
  let tot = 0;
  for (const a of ls) tot += a.lh;
  let yy = y + (h - tot) / 2;
  for (const a of ls) {
    const rest = holdRest(a.s), cy = yy + a.lh / 2;
    if (rest != null) { // 「長」を小さな枠に入れ、その右に名前
      const s = a.size * 0.92, bs = s * HOLD_BOX, gp = s * HOLD_GAP, bx = cx - (bs + gp + em(rest, true) * s) / 2;
      const by = cy - bs / 2, R = bs * 0.2;
      g.fillStyle = css(alpha(c, 0.22));
      g.beginPath();
      g.moveTo(bx + R, by);
      g.arcTo(bx + bs, by, bx + bs, by + bs, R);
      g.arcTo(bx + bs, by + bs, bx, by + bs, R);
      g.arcTo(bx, by + bs, bx, by, R);
      g.arcTo(bx, by, bx + bs, by, R);
      g.fill();
      draw(g, '長', bx + bs / 2, cy, s * 0.76, a.col, true, 1);
      draw(g, rest, bx + bs + gp, cy, s, a.col, true, 0);
    } else draw(g, a.s, cx, cy, a.size, a.col, true, 1);
    yy += a.lh;
  }
}
