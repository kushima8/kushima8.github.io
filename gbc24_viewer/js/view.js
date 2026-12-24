// GBC24 の本体の絵 (PC 版 main.cpp の paintBody 一式 / Android 版 ViewerView.java の移植)。
// overlay = false はページの画面 (通常モード)、true は常に手前に出す小窓 (配信モードに当たる)
import * as P from './proto.js';
import { ROWS, COLS } from './proto.js';
import { ARR } from './geom.js';
import * as Lb from './labels.js';
import * as T from './txt.js';
import { Link, tdOf } from './model.js';
import { hidBit } from './hub.js';

// ---- 色 (仕様書「色」)
// 色タブで変えられるもの (背景・下地・キー・縁・文字・見出し・押下時・押下時の文字・回転時・押込時) は let にして、描く前に入れ直す
export let C_DIM = 0xFF8D929A, C_WARN = 0xFFFF6E5A, C_KNOB = 0xFF969BA3, C_MCU = 0xFF1D1F23, C_NONE = 0xFF222428;
export let C_BG = 0xFF202124, C_PLATE = 0xFF16181B, C_KEY = 0xFF2C2F34, C_EDGE = 0xFF5C6169, C_TEXT = 0xFFDEE0E4,
  C_CAP = 0xFFAEB3BC, C_ACC = 0xFFFFB000, C_ON = 0xFF141414, C_ACC2 = 0xFF50BEFF, C_PUSH = 0xFFFFB000;
let C_CHROMA = 0xFF00FF00;
const hexToArgb = (h, d) => (/^#[0-9a-f]{6}$/i.test(h || '') ? (0xFF000000 | parseInt(h.slice(1), 16)) >>> 0 : d);
/** 色を入れ直す (white = 早見表の白の下地) */
export function applyPalette(cols, white = false) {
  C_DIM = 0xFF8D929A; C_NONE = 0xFF222428;
  C_BG = hexToArgb(cols.Background, 0xFF202124); C_PLATE = hexToArgb(cols.Plate, 0xFF16181B); C_KEY = hexToArgb(cols.Key, 0xFF2C2F34);
  C_EDGE = hexToArgb(cols.Edge, 0xFF5C6169); C_TEXT = hexToArgb(cols.Text, 0xFFDEE0E4); C_CAP = hexToArgb(cols.Caption, 0xFFAEB3BC);
  C_ACC = hexToArgb(cols.Press, 0xFFFFB000); C_ON = hexToArgb(cols.PressText, 0xFF141414); C_ACC2 = hexToArgb(cols.Turn, 0xFF50BEFF);
  C_PUSH = hexToArgb(cols.Push, 0xFFFFB000); C_CHROMA = hexToArgb(cols.ChromaKey, 0xFF00FF00);
  if (white) { // 印刷向け (PC 版の早見表の白と同じ)
    C_PLATE = 0xFFEEF0F3; C_KEY = 0xFFFFFFFF; C_EDGE = 0xFF8A9099; C_TEXT = 0xFF16181B; C_CAP = 0xFF555B63; C_DIM = 0xFF7A8088;
    C_NONE = 0xFFF6F7F9; C_ACC2 = 0xFF208ED8; C_ON = 0xFFFFFFFF;
  }
}
/** よく押すキーの色 (多いほど濃いオレンジ。PC 版の heatColor) */
function heatColor(h, base) {
  h = Math.max(0, Math.min(1, h));
  const k = 0.15 + 0.85 * h, mix = (a, b) => Math.round(a + (b - a) * k);
  return ((0xFF << 24) | (mix((base >>> 16) & 255, 0xE8) << 16) | (mix((base >>> 8) & 255, 0x6A) << 8) | mix(base & 255, 0x00)) >>> 0;
}

const TABH = 0.62, STAB_K = 1.45, GAP = 0.05, KPAD = 0.03, KMAX = 0.36;
const INF_FS = 0.33, INF_LH = 0.5, INF_HEAD = 0.3;
const DIAL_FADE_LEN = 400;
const HISTW = 2.1; // 入力の履歴の列 (U。小窓で履歴を出すとき)
export const TD_NAMES = ['1 回', '長押し', '2 回', '1 回＋長押し'];

const argb = (a, r, g, b) => ((Math.max(0, Math.min(255, Math.trunc(a))) << 24) | (r << 16) | (g << 8) | b) >>> 0;
const withA = (c, a) => T.alpha(c, a);
/** a と b を t の割合で混ぜる (不透明) */
const mixC = (a, b, t) => { const m = (s) => Math.round(((a >>> s) & 255) + (((b >>> s) & 255) - ((a >>> s) & 255)) * t) << s; return (0xFF000000 | m(16) | m(8) | m(0)) >>> 0; };
const R4 = (l, t, r, b) => ({ l, t, r, b, get w() { return this.r - this.l; }, get h() { return this.b - this.t; },
  get cx() { return (this.l + this.r) / 2; }, get cy() { return (this.t + this.b) / 2; } });
const inR = (r, x, y) => x >= r.l && x < r.r && y >= r.t && y < r.b;

/** 今つないでいる版: 0 QMK / 1 Vial / 2 タップダンスが無効の Vial。分からないときは -1 */
function tdFw(m) {
  if (m.link === Link.DEMO) return 0;
  const ok = m.link === Link.OK || m.link === Link.LOCKED || m.link === Link.UNLOCKING;
  if (!ok) return -1;
  const vial = m.isVial || m.link === Link.LOCKED || m.link === Link.UNLOCKING;
  if (!vial) return 0;
  if (m.keymapValid && m.tdCount === 0) return 2;
  return 1;
}

const bodyWU = (arr) => { const a = ARR[arr]; return a.lw + 2 * a.pad; };

/** 本体にある部分の一覧 (キー・十字・押込 2 つ・ダイヤルの回転 2 つ)。番号は 段*8+列、40 左回転、41 右回転 */
export function allBits() {
  const a = ARR[0], v = [];
  for (const k of a.keys) v.push(k.r * 8 + k.c);
  for (const k of a.cross) v.push(k.r * 8 + k.c);
  v.push(4 * 8 + 3, 4 * 8 + 2, 40, 41);
  return v;
}
/** 記録のキー配置を今の中身に当てはめた写し */
export function recApply(cur, rec) {
  const m = Object.assign({}, cur);
  m.keymapValid = true;
  m.layerCount = rec.layers;
  m.keymap = cur.keymap.map((L) => L.map((row) => [...row]));
  m.enc = cur.enc.map((e) => [...e]);
  for (let l = 0; l < rec.layers; l++)
    for (let bit = 0; bit < 42; bit++) {
      if (bit === 40) m.enc[l][0] = rec.km[l][bit];
      else if (bit === 41) m.enc[l][1] = rec.km[l][bit];
      else m.keymap[l][bit >> 3][bit & 7] = rec.km[l][bit];
    }
  return m;
}
export function codeAtBit(m, l, bit) {
  if (!m.keymapValid || l >= m.layerCount) return 0;
  if (bit === 40) return m.enc[l][0];
  if (bit === 41) return m.enc[l][1];
  return m.keymap[l][bit >> 3][bit & 7];
}
const tabsHU = () => TABH + 0.44 * (STAB_K - 1);
const isLive = (m) => m.link === Link.OK || m.link === Link.DEMO;

export class ViewerView {
  /** win はこの絵がある窓 (小窓のときは小窓の window) */
  constructor(canvas, hub, overlay, win = window) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.hub = hub; this.overlay = overlay; this.win = win;
    this.follow = true; this.viewLayer = 0; this.viewShown = 0;
    this.keyLit = Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
    this.keyGap = Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
    this.prevRaw = new Array(ROWS).fill(0);
    this.dirLit = new Array(5).fill(0); this.prevDirs = 0;
    this.flickMem = {};                                   // フリック入力: 行キーごとの、最後の見え方 (held = 押していた / weak = 枠だけだった / dir = 選んでいた文字の方向 / tap = トグル入力で選んでいた / done = 倒してから中心に戻した)
    this.animInit = false; this.lastCw = 0; this.lastCcw = 0;
    this.needle = 0; this.shown = 0; this.runStart = 0; this.lastTurn = 0; this.turnCount = 0; this.turnSide = 0;
    this.lastTbX = 0; this.lastTbY = 0; this.flowX = 0; this.flowY = 0; this.lastRoll = -1e9;
    this.tdLast = { active: false, idx: 0, act: 0, count: 0, acts: [0, 0, 0, 0] }; this.tdLastAt = -1e9;
    this.parts = []; this.tabHits = []; this.helpHit = null;
    this.onPart = null; this.onHelp = null;
    this.queued = false; this.alive = true;
    this.own = hub.newLatch();
    this.find = null;      // キー配置から探す: { q, cur } (ページだけ)
    this.stats = null;     // よく押すキー: { period } (ページだけ)
    this.rec = null;       // 過去のキー配置: 表示中の記録 (ページだけ)
    this.findHits = []; this.findCount = [0, 0, 0, 0];
    this.hist = [];        // 入力の履歴: { text, sub, n, t } (新しいものが先)
    this.histPrevDown = new Array(ROWS).fill(0); this.prevTdActive = false; this.stickOut = false; this.rolling = false;
    this.changed = () => this.invalidate();
    hub.addListener(this.changed);
    this.bindPointer();
    this.ro = new win.ResizeObserver(() => this.invalidate());
    this.ro.observe(canvas);
    this.invalidate();
  }

  destroy() { this.alive = false; this.hub.removeListener(this.changed); this.hub.dropLatch(this.own); this.ro.disconnect(); }

  invalidate() {
    if (this.queued || !this.alive) return;
    this.queued = true;
    this.win.requestAnimationFrame(() => { this.queued = false; if (this.alive) this.draw(); });
  }

  // ============================================================ 寸法

  arrNow() { return this.hub.arr; }
  infoOn() { return this.overlay ? this.hub.pipInfo : this.hub.appInfo; }
  tdRowOn(m) { return (this.overlay ? this.hub.pipTdRow : this.hub.appTdRow) && tdFw(m) === 1; }
  infoMask() { return this.overlay ? this.hub.pipInfoMask : this.hub.appInfoMask; }
  /** 情報欄の列 (出す項目だけ)。スティック: スティック→デッドゾーン→斜め入力 ／ キャリブ→マウス速度。トラックボール: CPI→スクロール→自動マウス ／ 設定の保存 */
  infoGroups(pointing) {
    const mk = this.infoMask();
    const all = pointing === P.PT_TRACKBALL ? [[2, 3, 4], [5]] : [[2, 4, 6], [5, 3]];
    return all.map((gr) => gr.filter((b) => mk & (1 << b)));
  }
  infoRows(m) {
    if (!this.infoOn()) return 0;
    const pt = m ? (isLive(m) ? m.st.pointing : (m.info.valid ? m.info.pointing : P.PT_JOYSTICK)) : P.PT_JOYSTICK;
    let rows = 0;
    for (const gr of this.infoGroups(pt)) rows = Math.max(rows, gr.reduce((n, b) => n + (b === 5 && pt !== P.PT_TRACKBALL ? 2 : 1), 0)); // ジョイスティックのキャリブは 2 行
    return rows;
  }

  bodyLH(m, arr) {
    const a = ARR[arr];
    let rows = this.infoRows(m);
    if (this.tdRowOn(m)) rows += 2;
    if (m.link === Link.UNLOCKING) rows = Math.max(rows, 3);
    if (rows === 0) return a.infoY - 0.3;
    return a.infoY + rows * INF_LH * a.infoScale + 0.2;
  }

  totalHU(m, arr) { return this.bodyLH(m, arr) + 2 * ARR[arr].pad + tabsHU(); }
  histOn() { return this.overlay && this.hub.pipHistory; }
  totalWU(arr) { return bodyWU(arr) + (this.histOn() ? HISTW : 0); }

  /** 高さ ÷ 幅 (小窓やページの絵の大きさを決めるのに使う) */
  aspect() { const m = this.hub.snapshot(false); const arr = this.arrNow(); return this.totalHU(m, arr) / this.totalWU(arr); }

  layout(m, cw, ch) {
    const arr = this.arrNow();
    const L = { a: ARR[arr] };
    const tw = this.totalWU(arr), th = this.totalHU(m, arr);
    L.U = Math.min(cw / tw, ch / th);
    const offX = (cw - tw * L.U) / 2, offY = 0; // 上にそろえる
    L.ox = offX + L.a.pad * L.U;
    L.oy = offY + (L.a.pad + tabsHU()) * L.U;
    L.lh = this.bodyLH(m, arr);
    L.X = (u) => L.ox + u * L.U;
    L.Y = (u) => L.oy + u * L.U;
    return L;
  }

  // ============================================================ 描画の部品

  rrect(r, tl, tr, br, bl) {
    const g = this.g;
    g.beginPath();
    if (g.roundRect) g.roundRect(r.l, r.t, r.w, r.h, [tl, tr, br, bl]);
    else g.rect(r.l, r.t, r.w, r.h);
  }
  fillRound(r, rad, col) {
    rad = Math.max(0, Math.min(rad, Math.min(r.w, r.h) / 2));
    this.rrect(r, rad, rad, rad, rad);
    this.g.fillStyle = T.css(col); this.g.fill();
  }
  fillRound4(r, top, bottom, col) { this.rrect(r, top, top, bottom, bottom); this.g.fillStyle = T.css(col); this.g.fill(); }
  strokeRound(r, rad, col, w, dash) {
    const g = this.g;
    rad = Math.max(0, Math.min(rad, Math.min(r.w, r.h) / 2));
    w = Math.max(1, w);
    g.setLineDash(dash ? [Math.max(3, w * 3), Math.max(2, w * 1.6)] : []);
    this.rrect(r, rad, rad, rad, rad);
    g.strokeStyle = T.css(col); g.lineWidth = w; g.stroke();
    g.setLineDash([]);
  }
  circle(cx, cy, r, col) { const g = this.g; g.beginPath(); g.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2); g.fillStyle = T.css(col); g.fill(); }
  ring(cx, cy, r, col, w, dash) {
    const g = this.g;
    w = Math.max(1, w);
    g.setLineDash(dash ? [Math.max(3, w * 3), Math.max(2, w * 2)] : []);
    g.beginPath(); g.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2);
    g.strokeStyle = T.css(col); g.lineWidth = w; g.stroke();
    g.setLineDash([]);
  }
  line(x1, y1, x2, y2, col, w) {
    const g = this.g;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    g.strokeStyle = T.css(col); g.lineWidth = Math.max(1, w); g.stroke();
  }

  // ============================================================ 動き

  tdNow(m, live, now) {
    const t = { active: false, idx: 0, act: 0, count: 0, acts: [0, 0, 0, 0] };
    const s = m.st;
    if (!live) { this.tdLast = { ...t }; return t; }
    if (s.tdIndex === 0) {
      if (this.tdLast.active && now - this.tdLastAt < Math.max(500, this.hub.keyFadeMs)) return this.tdLast;
      return t;
    }
    t.active = true;
    t.idx = s.tdIndex - 1;
    t.count = s.tdCount;
    if (t.idx < m.tdCount) for (let i = 0; i < 4; i++) t.acts[i] = m.td[t.idx][i];
    const held = s.tdFinished && s.tdPressed;
    if (s.tdCount >= 3) t.act = 0;
    else if (s.tdCount === 1) t.act = held ? 1 : 0;
    else t.act = held ? 3 : 2;
    this.tdLast = t;
    this.tdLastAt = now;
    return t;
  }

  static tdAct(t, i) {
    if (t.acts[i] !== 0) return t.acts[i];
    if (i === 3 && t.acts[1] !== 0) return t.acts[1];
    return t.acts[0];
  }

  animating(now) {
    const hold = this.hub.keyFadeMs;
    for (const row of this.keyLit) for (const t of row) if (t !== 0 && now - t < hold + 30) return true;
    for (const t of this.dirLit) if (t !== 0 && now - t < hold + 30) return true;
    if (this.turnCount !== 0 && now - this.lastTurn < this.hub.dialFadeMs + DIAL_FADE_LEN + 50) return true;
    if (this.shown !== this.needle) return true;
    if (now - this.lastRoll < 600) return true;
    return this.tdLast.active && now - this.tdLastAt < 600;
  }

  // ============================================================ 割り当ての取り出し

  withAlias(kc, l) {
    const a = this.hub.aliasOf(kc);
    if (a == null || l.kind !== Lb.NORMAL) return l;
    let orig = l.top.join('');
    if (orig.length) orig += '+';
    orig += Lb.lineText(l);
    const hold = (kc >= 0x2000 && kc <= 0x4FFF) || l.td;
    if (hold && l.sub.length) orig += '／' + l.sub.join('');
    const r = Lb.newLbl();
    r.td = l.td;
    r.alias = true;
    r.main = a.split('\n');
    if (this.hub.showOrig) r.sub.push(orig);
    return r;
  }

  aliasText(kc, m) {
    const a = this.hub.aliasOf(kc);
    if (a != null) return a.replace(/\n/g, ' ');
    const f = m ? this.flickIndex(m, kc) : -1;
    if (f >= 0) return Lb.flickRowName(f, m.st.flickAlpha);
    return Lb.keyText(kc);
  }

  /** フリック入力の行キー (User 0〜11) なら何番目か。対応していないファームや、ほかのキーなら -1 */
  flickIndex(m, kc) {
    if (!m.info.valid || !m.info.flick) return -1;
    // Vial 版は Flick Tog の後ろの 12 個 (トグル入力がない前のファームは Flick Aa の後ろの 12 個)
    const i = kc - (kc >= Lb.FLICK_FIRST ? Lb.FLICK_FIRST : m.info.flickTog ? Lb.FLICK_FIRST_VIAL : Lb.FLICK_FIRST_VIAL_OLD);
    return i >= 0 && i < Lb.FLICK_COUNT ? i : -1;
  }

  labelOfCode(m, kc) {
    const f = this.flickIndex(m, kc);
    if (f >= 0) {
      // 押している間は、別名称があっても 5 文字を出し、いま選んでいる文字を強調する (゛゜小 は倒さないので名前のまま)
      const st = m.st, held = st.flickKey === f + 1 && f !== Lb.FLICK_MARK;
      const p = held ? Lb.flickPick(st, f) : null;
      const l = Lb.flickLabel(f, st.flickAlpha, p ? p.dir : -1, p ? p.tap : false);
      return held ? l : this.withAlias(kc, l);
    }
    return this.withAlias(kc, Lb.keyLabel(kc, tdOf(m, kc)));
  }

  /** 光っている行キーの見え方を決める (down = 今も押している)。フリックの対象は、最後に押した行キー 1 つだけ (st.flickKey)。
   *  押したままでも、もうフリックの対象ではない行キーは枠だけにする (k.weak)。
   *  離したあと光が残っている間は、離す直前の見え方のまま (枠だけだった行キーは枠だけ、光っていた行キーは最後に選んでいた文字)。
   *  倒してから中心に戻すと、その時点で文字が入力され、離しても何も入力されない。この間 (done) は FLICK_NOSEL (どれも大きくしない) */
  flickLook(m, kc, l, k, down, id) {
    const f = this.flickIndex(m, kc);
    if (f < 0 || f === Lb.FLICK_MARK) return l;
    const mem = this.flickMem[id] || (this.flickMem[id] = { held: false, weak: false, done: false, dir: 0, tap: false });
    if (!k.lit || (down && !mem.held)) { mem.weak = mem.done = mem.tap = false; mem.dir = 0; }
    if (down) {
      mem.weak = m.st.flickKey !== f + 1;
      if (!mem.weak) {
        const p = Lb.flickPick(m.st, f);
        mem.done = !p.tap && !p.dir && (mem.done || (mem.dir > 0 && !mem.tap));
        mem.dir = p.dir; mem.tap = p.tap;
      }
    }
    mem.held = down;
    if (m.st.flickKey === f + 1) {
      if (!down && !k.lit) return this.withAlias(kc, Lb.flickLabel(f, m.st.flickAlpha, -1));   // 同じ行キーをほかにも置いているとき、押した方だけ
    } else {
      if (!k.lit) return l;
      if (mem.weak) { k.weak = !k.hide; return l; }
      if (!l.flick) return l;
      l = Lb.flickLabel(f, m.st.flickAlpha, mem.dir, mem.tap);
    }
    if (mem.done && l.flick) l.flickSel = Lb.FLICK_NOSEL;
    return l;
  }

  /** 表示するレイヤーでのラベル。透過なら下のレイヤーで効く割り当てを under に入れる */
  labelAt(m, layer, r, c) {
    if (!m.keymapValid) return [Lb.newLbl(), null];
    const l0 = Math.min(layer, m.layerCount - 1);
    const kc = m.keymap[l0][r][c];
    const out = this.labelOfCode(m, kc);
    let under = null;
    if (out.kind === Lb.TRANS)
      for (let l = l0 - 1; l >= 0; l--) {
        const k2 = m.keymap[l][r][c];
        if (k2 === 0x0001) continue;
        under = this.labelOfCode(m, k2);
        break;
      }
    return [out, under];
  }

  // ============================================================ キー 1 つ

  hidMark(x, y, size) {
    const b = R4(x - size, y, x, y + size);
    this.fillRound(b, size * 0.2, C_DIM);
    T.draw(this.g, '隠', b.cx, b.cy, size * 0.72, C_ON, true, 1);
  }

  /** 倒している方向の印: キーの中央から、倒した側の辺へ開く明るい三角 (角はキーの丸みに合わせる) */
  flickMark(r, rad, dir, a) {
    const g = this.g, ud = dir & 1;                      // 1 上 / 2 右 / 3 下 / 4 左
    const hw = (ud ? r.w : r.h) / 2 - rad, hd = (ud ? r.h : r.w) / 2 - rad;
    const at = (s, n) => (dir === 1 ? [r.cx + s, r.cy - n] : dir === 2 ? [r.cx + n, r.cy + s] : dir === 3 ? [r.cx - s, r.cy + n] : [r.cx - n, r.cy - s]);
    g.beginPath(); g.moveTo(r.cx, r.cy);
    for (let i = 0; i < 10; i++) {
      const t = (i < 5 ? 45 + i * 11.25 : 90 - (i - 5) * 11.25) * Math.PI / 180, c = hw + rad * Math.cos(t);
      g.lineTo(...at(i < 5 ? -c : c, hd + rad * Math.sin(t)));
    }
    g.closePath(); g.fillStyle = T.css(withA(0xFFFFFFFF, a * 0.62)); g.fill();
  }

  drawKey(L, x, y, w, h, l, under, k) {
    const u = L.U, gp = GAP * u, g = this.g;
    const r = R4(L.X(x) + gp, L.Y(y) + gp, L.X(x) + w * u - gp, L.Y(y) + h * u - gp);
    const rad = 0.12 * u, bw = 0.03 * u;
    let a = k.alpha;
    if (k.weak) k = { ...k, lit: false };                  // 押しているが、もうフリックの対象ではない行キー: 面は光らせず、枠だけ
    if (l.kind === Lb.NONE && !k.lit) {
      this.fillRound(r, rad, withA(C_NONE, a));
      this.strokeRound(r, rad, withA(C_EDGE, a), bw, true);
    } else {
      const face = k.lit ? C_ACC : (k.heat >= 0 ? heatColor(k.heat, C_KEY) : C_KEY);
      this.fillRound(r, rad, withA(face, a));
      this.strokeRound(r, rad, withA(k.lit ? C_ACC : C_EDGE, a), bw, l.kind === Lb.TRANS && !k.lit && !k.hide);
    }
    if (k.weak) this.strokeRound(r, rad, withA(C_ACC, a), 0.045 * u, false);
    if (k.blink) this.strokeRound(r, rad, C_ACC2, 0.07 * u, false);
    if (k.hide) return;
    if (l.flickDir > 0) this.flickMark(r, rad, l.flickDir, a);
    let fw = w * u - 2 * gp - 2 * KPAD * u, fh = Math.min(h, 1) * u - 2 * gp - 2 * KPAD * u;
    const fx = r.l + (r.w - fw) / 2;
    let fy = r.t + (r.h - fh) / 2;
    if (l.td || l.alias) {
      const top = L.Y(y) + 0.16 * u;
      if (fy < top) { fh -= top - fy; fy = top; }
    }
    const tc = k.lit ? C_ON : (k.dim ? C_DIM : C_TEXT);
    if (k.faint) a *= 0.45;
    if (l.flick) {
      // フリック入力の行キー: 中央に「倒さない」の文字、左・上・右・下の端に、その方向へ倒したときの文字。
      // 押している間は、選んでいる文字を大きく濃く、ほかを薄くする (文字の場所は変えない)
      const off = 0.15 * u, s = l.flickSel;
      const at = [[r.cx, r.cy], [r.l + off, r.cy], [r.cx, r.t + off], [r.r - off, r.cy], [r.cx, r.b - off]];
      const sub = s < 0 ? withA(k.lit ? C_ON : C_DIM, a) : withA(k.lit ? C_ON : C_TEXT, a * 0.55);
      for (let i = 0; i < 5; i++) {
        const on = i === (s < 0 ? 0 : s);
        T.draw(g, l.flick[i], ...at[i], (s < 0 ? (i ? 0.20 : 0.28) : on ? (i ? 0.27 : 0.32) : (i ? 0.20 : 0.24)) * u, on ? withA(tc, a) : sub, true, 1);
      }
    } else if (l.kind === Lb.TRANS) {
      if (under) T.label(g, under, fx, fy, fw, fh, KMAX * u, withA(k.lit ? C_ON : C_DIM, a * (k.lit ? 1 : 0.7)));
    } else if (l.kind === Lb.NONE) {
      T.label(g, l, fx, fy, fw, fh, KMAX * u * 0.8, withA(k.lit ? C_ON : C_DIM, a));
    } else {
      T.label(g, l, fx, fy, fw, fh, KMAX * u, withA(tc, a));
    }
    if (l.alias) {
      const t = l.td ? R4(L.X(x) + 0.50 * u, L.Y(y) - 0.02 * u, L.X(x) + 0.88 * u, L.Y(y) + 0.14 * u)
        : R4(L.X(x) + w * u - 0.56 * u, L.Y(y) - 0.02 * u, L.X(x) + w * u - 0.14 * u, L.Y(y) + 0.14 * u);
      this.fillRound(t, 0.05 * u, withA(C_CAP, a));
      T.draw(g, '別名', t.cx, t.cy, 0.11 * u, withA(C_ON, a), true, 1);
    }
    if (l.td) {
      const t = R4(L.X(x) + 0.14 * u, L.Y(y) - 0.02 * u, L.X(x) + 0.46 * u, L.Y(y) + 0.14 * u);
      this.fillRound(t, 0.05 * u, withA(C_ACC2, a));
      T.draw(g, 'TD', t.cx, t.cy, 0.11 * u, withA(C_ON, a), true, 1);
    }
    if (k.faint) this.hidMark(r.r - 0.03 * u, r.t + 0.03 * u, 0.25 * u);
  }

  // ============================================================ タブ

  paintTabs(L, m, live, view, hide) {
    this.tabHits = [];
    const g = this.g, k = STAB_K, u = L.U, h = 0.44 * u * k;
    let x = L.ox;
    const y = L.oy - (L.a.pad + tabsHU()) * u + 0.16 * u;
    const cur = live ? P.highestLayer(m.st.layerState, m.st.defaultLayerState) : -1;
    const def = live ? P.highestLayer(0, m.st.defaultLayerState) : 0;
    const n = m.keymapValid ? Math.min(m.layerCount, 4) : 4;
    let right = L.X(L.a.lw);
    if (this.overlay && L.a.caseN > 0) right = Math.min(right, L.X(L.a.casePts[1][0]) - 0.05 * u);
    const ts = 0.21 * u * k, pad = 0.16 * u * k, gapw = 0.08 * u * k;
    let full = 0;
    for (let l = 0; l < n; l++) full += T.em(this.hub.layerTitle(l), true) * ts + 2 * pad + gapw;
    const narrow = full > right - x;
    for (let l = 0; l < n; l++) {
      let t = (!narrow || l === view) ? this.hub.layerTitle(l) : String(l);
      if (hide) t = String(l);
      const w = Math.max(T.em(t, true) * ts + 2 * pad, 0.44 * u * k);
      const r = R4(x, y, x + w, y + h);
      const on = l === view;
      // 表示中のタブは白い枠 (文字の色)。橙で塗るのは押したキーだけにして、見分けやすくする
      this.fillRound(r, 0.08 * u, on ? mixC(C_PLATE, C_TEXT, 0.16) : C_PLATE);
      this.strokeRound(r, 0.08 * u, on ? C_TEXT : (l === cur ? C_ACC2 : C_EDGE), (on ? 0.045 : l === cur ? 0.035 : 0.02) * u, false);
      T.draw(g, t, r.cx, r.cy, ts, on ? C_TEXT : mixC(C_PLATE, C_TEXT, 0.7), true, 1);
      if (live && l === def) {
        const bs = 0.13 * u * k, bwid = T.em('既定', true) * bs + 0.12 * u * k, bh = 0.2 * u * k;
        const br = R4(r.l + 0.06 * u, y - bh * 0.55, r.l + 0.06 * u + bwid, y - bh * 0.55 + bh);
        this.fillRound(br, bh / 2, C_ACC2);
        T.draw(g, '既定', br.cx, br.cy, bs, C_ON, true, 1);
      }
      const badge = this.tabBadge ? this.tabBadge[l] : -1;
      if (badge > 0) { // キー配置から探す: そのレイヤーで見つかった数
        const bt = String(badge), bs = 0.15 * u, bw = Math.max(0.24 * u, T.em(bt, true) * bs + 0.1 * u);
        const br = R4(r.r - bw * 0.7, y - 0.1 * u, r.r - bw * 0.7 + bw, y - 0.1 * u + 0.22 * u);
        this.fillRound(br, 0.11 * u, C_ACC2);
        T.draw(g, bt, br.cx, br.cy, bs, C_ON, true, 1);
      }
      this.tabHits.push({ r, layer: l });
      x += w + gapw;
    }
  }

  // ============================================================ 下地

  casePath(L) {
    const g = this.g, a = L.a;
    g.beginPath();
    for (let i = 0; i < a.caseN; i++) {
      const px = L.X(a.casePts[i][0]), py = L.Y(a.casePts[i][1]);
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
  }

  paintPlate(L) {
    const a = L.a, u = L.U, g = this.g;
    if (a.caseN > 0) {
      this.casePath(L);
      g.fillStyle = T.css(C_PLATE); g.fill();
      g.strokeStyle = T.css(C_PLATE); g.lineWidth = 0.28 * u; g.stroke();
      if (L.lh > a.infoY - 0.3)
        this.fillRound(R4(L.X(-0.24), L.Y(a.infoY - 0.45), L.X(a.lw + 0.24), L.Y(L.lh + 0.24)), 0.25 * u, C_PLATE);
      const mc = R4(L.X(a.mcu[0]), L.Y(a.mcu[1]), L.X(a.mcu[0] + a.mcu[2]), L.Y(a.mcu[1] + a.mcu[3]));
      this.fillRound(mc, 0.1 * u, C_MCU);
      this.strokeRound(mc, 0.1 * u, 0x0DFFFFFF, 1, false);
    } else {
      this.fillRound(R4(L.X(-0.24), L.Y(-0.24), L.X(a.lw + 0.24), L.Y(L.lh + 0.24)), 0.25 * u, C_PLATE);
    }
  }

  // ============================================================ ダイヤル

  paintDial(L, m, layer, live, now, push, hidden) {
    const g = this.g, hub = this.hub, a = L.a;
    const cx = L.X(a.dialX), cy = L.Y(a.dialY), R = a.dialR * L.U, k = R / 84;
    const hb = [hub.isHid(layer, 40), hub.isHid(layer, 41), hub.isHid(layer, hidBit(4, 2))];
    const gone = hb.map((h) => h && (this.overlay || !hub.showHiddenNormal));
    const faint = hb.map((h, i) => h && !gone[i]);
    this.circle(cx, cy, R, C_KEY);
    const tw = Math.max(1, R * 6.2832 * 1.4 / 360);
    for (let i = 0; i < 24; i++) {
      const an = (i * 15 - 90) * Math.PI / 180;
      this.line(cx + Math.cos(an) * R * 0.845, cy + Math.sin(an) * R * 0.845, cx + Math.cos(an) * R * 0.99, cy + Math.sin(an) * R * 0.99, C_DIM, tw);
    }
    let fade = 0;
    if (live && this.turnCount > 0) {
      const dt = now - this.lastTurn;
      fade = dt < hub.dialFadeMs ? 1 : Math.max(0, 1 - (dt - hub.dialFadeMs) / DIAL_FADE_LEN);
    }
    if (fade > 0) {
      const a0 = Math.min(this.runStart, this.shown), a1 = Math.max(this.runStart, this.shown);
      if (a1 - a0 > 0.5) {
        g.beginPath(); g.moveTo(cx, cy);
        g.arc(cx, cy, R - 2, (a0 - 90) * Math.PI / 180, (a1 - 90) * Math.PI / 180);
        g.closePath();
        g.fillStyle = T.css(withA(C_ACC2, fade)); g.fill();
      }
    }
    this.ring(cx, cy, R - 1, push ? C_PUSH : C_EDGE, 2, false);
    this.circle(cx, cy, R * 0.845, C_KEY);
    // 針
    if (hub.dialNeedle) {
      g.save();
      g.translate(cx, cy);
      g.rotate(this.shown * Math.PI / 180);
      const nw = Math.max(3, R * 0.054);
      this.fillRound(R4(-nw / 2, -R + 2, nw / 2, -R + 2 + R * 0.23), nw / 2, C_ACC);
      g.restore();
    }
    if (fade > 0 && this.turnCount > 1 && hub.dialCount) T.draw(g, '×' + this.turnCount, cx, cy - 51.5 * k, 9 * k, withA(C_ACC2, fade), true, 1);
    const cap = 0.20 * L.U, ch = 10 * k * 1.25, off = 25 * k, lw = 44 * k, lh = 31 * k, G = 4 * k;
    const cyCap = cy - 44 * k, ly = cyCap + ch + G;
    let lb = [Lb.newLbl(), Lb.newLbl(), Lb.newLbl()];
    if (!hidden && m.keymapValid) {
      const l = Math.min(layer, m.layerCount - 1);
      for (let d = 0; d < 2; d++) {
        let ll = l;
        while (ll > 0 && m.enc[ll][d] === 0x0001) ll--;
        lb[d] = this.labelOfCode(m, m.enc[ll][d]);
      }
      let ll = l;
      while (ll > 0 && m.keymap[ll][4][2] === 0x0001) ll--;
      lb[2] = this.labelOfCode(m, m.keymap[ll][4][2]);
    }
    lb = lb.map((x, i) => (gone[i] ? Lb.newLbl() : x));
    this.parts.push({ r: R4(cx - off - lw / 2, cyCap, cx - off + lw / 2, cyCap + ch + G + lh), row: -1, col: -1, enc: 0 });
    this.parts.push({ r: R4(cx + off - lw / 2, cyCap, cx + off + lw / 2, cyCap + ch + G + lh), row: -1, col: -1, enc: 1 });
    this.parts.push({ r: R4(cx - lw / 2, ly + lh + 5 * k, cx + lw / 2, ly + lh + 5 * k + ch + G + lh), row: 4, col: 2, enc: -1 });
    let mx = 24 * k;
    for (const x of lb) if (x.main.length) mx = Math.min(mx, T.labelMax(x, lw, lh));
    if (hidden) {
      for (let i = 0; i < 2; i++) {
        const x0 = i === 0 ? cx - off : cx + off;
        const on = fade > 0 && ((i === 1) === (this.turnSide > 0));
        const bx = R4(x0 - lw / 2, ly - ch * 0.4, x0 + lw / 2, ly - ch * 0.4 + lh * 0.8);
        if (on) this.fillRound(bx, 8 * k, withA(C_ACC2, fade)); else this.strokeRound(bx, 8 * k, C_EDGE, 1.5, false);
        T.draw(g, i === 0 ? '左回転' : '右回転', x0, bx.cy, 0.24 * L.U, on && fade >= 1 ? C_ON : (on ? C_TEXT : C_CAP), true, 1);
      }
      const bp = R4(cx - lw / 2, ly + lh + 5 * k, cx + lw / 2, ly + lh + 5 * k + lh * 0.8);
      if (push) this.fillRound(bp, 8 * k, C_ACC); else this.strokeRound(bp, 8 * k, C_EDGE, 1.5, false);
      T.draw(g, '押込', cx, bp.cy, 0.24 * L.U, push ? C_ON : C_CAP, true, 1);
      return;
    }
    for (let i = 0; i < 2; i++) {
      const x0 = i === 0 ? cx - off : cx + off;
      const on = fade > 0 && ((i === 1) === (this.turnSide > 0));
      T.draw(g, i === 0 ? '左回転' : '右回転', x0, cyCap + ch / 2, cap, on ? withA(C_ACC2, fade) : C_CAP, true, 1);
      let col = C_TEXT;
      if (on) {
        this.fillRound(R4(x0 - lw / 2 - 2, ly - 2, x0 + lw / 2 + 2, ly + lh + 2), 8 * k, withA(C_ACC2, fade));
        col = fade >= 1 ? C_ON : C_TEXT;
      }
      T.label(g, lb[i], x0 - lw / 2, ly, lw, lh, mx, withA(col, faint[i] ? 0.45 : 1));
      if (faint[i]) this.hidMark(x0 + lw / 2, ly - 2, 9 * k);
    }
    const pyCap = ly + lh + 5 * k;
    T.draw(g, '押込', cx, pyCap + ch / 2, cap, push ? C_PUSH : C_CAP, true, 1);
    const pt = pyCap + ch + G;
    if (push) this.fillRound(R4(cx - lw / 2 - 2, pt - 2, cx + lw / 2 + 2, pt + lh + 2), 8 * k, C_ACC);
    T.label(g, lb[2], cx - lw / 2, pt, lw, lh, mx, withA(push ? C_ON : C_TEXT, faint[2] ? 0.45 : 1));
    if (faint[2]) this.hidMark(cx + lw / 2, pt - 2, 9 * k);
  }

  // ============================================================ 情報欄

  infoText(x, cy, t, col, fs, k) {
    const w = T.em(t, true) * fs * k * 1.08, room = this.colRight - x - 4;
    if (w > room && room > 0) k *= Math.max(0.45, room / w);
    T.draw(this.g, t, x, cy, fs * k, col, true, 0);
    return T.em(t, true) * fs * k;
  }

  infoBar(x, cy, pct, on, col, after, ui, fs, shortForm) {
    let w = (shortForm ? 1.15 : 1.5) * ui;
    const h = 0.13 * ui;
    if (after != null) w = Math.max(0.45 * ui, Math.min(w, this.colRight - x - 4 - 8 - T.em(after, true) * fs * 0.85 * 1.08));
    const r = R4(x, cy - h / 2, x + w, cy + h / 2);
    this.fillRound(r, 3, C_KEY);
    this.strokeRound(r, 3, C_EDGE, 1, false);
    if (pct > 0) this.fillRound(R4(x, cy - h / 2, x + w * Math.max(0, Math.min(1, pct)), cy + h / 2), 3, on ? col : C_DIM);
    return w + 8;
  }

  paintInfo(L, m, live, pointing) {
    const g = this.g, a = L.a, u = L.U, s = a.infoScale, ui = u * s;
    const fs = INF_FS * ui, lh = INF_LH * ui;
    const shortForm = a.infoCols === 2;
    const y0 = L.Y(a.infoY);
    if (a.caseN === 0) this.line(L.X(0), L.Y(a.infoY - 0.2), L.X(a.lw), L.Y(a.infoY - 0.2), C_EDGE, 1);
    const st = m.st, c = m.cfg;
    const col0 = [], col1 = [];
    const dash = (x, cy) => this.infoText(x, cy, '—', C_DIM, fs, 1);
    if (pointing === P.PT_TRACKBALL) {
      col0.push({ bit: 2, head: 'CPI', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        const mxv = Math.max(1, m.info.cpiMax);
        x += this.infoBar(x, cy, c.cpi / mxv, true, C_ACC2, null, ui, fs, shortForm);
        this.infoText(x, cy, (c.cpi * 100) + ' / ' + (m.info.cpiMax * 100), C_TEXT, fs, 0.85);
      } });
      col0.push({ bit: 3, head: 'スクロール', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        const on = live && st.tbScroll;
        const snap = ['縦', '横', 'なし'];
        x += this.infoText(x, cy, on ? 'ON' : 'OFF', on ? C_ACC2 : C_TEXT, fs, 1) + 10;
        this.infoText(x, cy, '速さ 1/' + (1 << Math.max(0, c.scrollDiv - 1)) + '　スナップ ' + snap[Math.min(c.scrollSnap, 2)], on ? C_ACC2 : C_TEXT, fs, 0.85);
      } });
      col0.push({ bit: 4, head: '自動マウス', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        this.infoText(x, cy, c.amlEnabled ? 'ON　レイヤー ' + c.amlLayer + '　' + c.amlTimeout + ' ms' : 'OFF', c.amlEnabled ? C_TEXT : C_DIM, fs, 1);
      } });
      col1.push({ bit: 5, head: '設定の保存', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        this.infoText(x, cy, c.tbSaved ? '保存済み' : '未保存', c.tbSaved ? C_TEXT : C_WARN, fs, 1);
      } });
    } else {
      col0.push({ bit: 2, head: 'スティック', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        const longn = ['デジタル（4 方向キー）', 'マウス', 'アナログ'];
        const md = Math.min(c.joyMode, 2);
        this.infoText(x, cy, longn[md], md !== 0 ? C_ACC2 : C_TEXT, fs, 1);
      } });
      col0.push({ bit: 4, head: 'デッドゾーン', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        const dz = [c.dzDigital, c.dzMouse, c.dzAnalog];
        const md = Math.min(c.joyMode, 2);
        const v = dz[md] + '%';
        x += this.infoBar(x, cy, dz[md] / 100, true, C_ACC, v, ui, fs, shortForm);
        this.infoText(x, cy, v, C_TEXT, fs, 0.85);
      } });
      col0.push({ bit: 6, head: '斜め入力', rows: 1, body: (x, cy) => {
        if (!c.valid || c.version < 2) return dash(x, cy);
        const dg = ['オフ', 'オン 角度', 'オン 軸別'];
        const d = Math.min(c.diag, 2);
        const on = c.joyMode === 0;
        x += this.infoText(x, cy, dg[d], on ? (d !== 0 ? C_ACC2 : C_TEXT) : C_DIM, fs, 1) + 10;
        if (d === 2) {
          const lo = m.info.diagThMin, hi = Math.max(lo + 1, m.info.diagThMax);
          const v = c.diagTh + '%';
          x += this.infoBar(x, cy, (c.diagTh - lo) / (hi - lo), on, C_ACC, v, ui, fs, shortForm);
          this.infoText(x, cy, v, on ? C_TEXT : C_DIM, fs, 0.85);
        }
      } });
      col1.push({ bit: 5, head: 'キャリブ', rows: 2, body: (x, cy) => {
        if (!c.valid) { this.infoText(x, cy + lh / 2, '—', C_DIM, fs, 1); return; }
        const cal1 = ['', '計測中', '計測中', '保存しました', '保存しました', '失敗', '既定値に戻しました'];
        const cal2 = ['', '触らずに待つ', '端に当てて回す', '中心と可動域', '中心のみ', '保存していません', ''];
        if (live && st.joyCal >= 1 && st.joyCal <= 6) {
          const cc = st.joyCal === 5 ? C_WARN : C_ACC2;
          this.infoText(x, cy, cal1[st.joyCal], cc, fs, 1);
          if (cal2[st.joyCal]) this.infoText(x, cy + lh, cal2[st.joyCal], cc, fs, 1);
        } else {
          this.infoText(x, cy, c.calSaved ? '保存済み' : '未保存', c.calSaved ? C_TEXT : C_DIM, fs, 1);
          this.infoText(x, cy + lh, c.calSaved ? (c.calSpanSaved ? '中心と可動域' : '中心のみ') : '既定値', c.calSaved ? C_TEXT : C_DIM, fs, 1);
        }
      } });
      col1.push({ bit: 3, head: 'マウス速度', rows: 1, body: (x, cy) => {
        if (!c.valid) return dash(x, cy);
        const on = c.joyMode === 1;
        const mxv = Math.max(1, m.info.speedMax);
        const v = c.joySpeed + ' / ' + m.info.speedMax;
        x += this.infoBar(x, cy, c.joySpeed / mxv, on, C_ACC2, v, ui, fs, shortForm);
        this.infoText(x, cy, v, on ? C_TEXT : C_DIM, fs, 0.85);
      } });
    }
    // 出す項目だけ残す。片方の列だけのときは、その列を幅いっぱいに使う
    const mk = this.infoMask();
    const fr0 = shortForm ? [0.56, 0.44] : [0.5, 0.5];
    const groups = [], frac = [];
    [col0, col1].forEach((c, i) => { const v = c.filter((it) => mk & (1 << it.bit)); if (v.length) { groups.push(v); frac.push(fr0[i]); } });
    const fsum = frac.reduce((p, q) => p + q, 0);
    const totalW = a.lw * u, gapw = (shortForm ? 0.2 : 0.3) * ui;
    let x = L.X(0);
    const labW = (shortForm ? 1.3 : 1.5) * ui;
    const rowsOf = (gr) => gr.reduce((n, it) => n + it.rows, 0);
    for (let gi = 0; gi < groups.length; gi++) {
      const colW = totalW * frac[gi] / fsum - (groups.length > 1 ? gapw / 2 : 0);
      if (gi > 0) { this.line(x + gapw / 2, y0, x + gapw / 2, y0 + Math.max(rowsOf(groups[0]), rowsOf(groups[gi])) * lh, C_EDGE, 1); x += gapw; }
      g.save();
      g.beginPath(); g.rect(x, y0 - 2, colW, rowsOf(groups[gi]) * lh + 6); g.clip();
      this.colRight = x + colW;
      let row = 0;
      for (const it of groups[gi]) {
        const cy = y0 + (row + 0.5) * lh;
        row += it.rows;
        T.draw(g, it.head, x, cy + (it.rows - 1) * lh / 2, INF_HEAD * ui, C_DIM, false, 0);
        const lw2 = Math.max(labW, T.em(it.head, false) * INF_HEAD * ui + 0.12 * ui);
        it.body(x + lw2, cy);
      }
      g.restore();
      x += colW;
    }
  }

  // ============================================================ タップダンスの行

  paintTdRow(L, m, live, rowsAbove, hide, t) {
    const g = this.g, a = L.a;
    if (m.info.valid && !m.info.tapDance) return;
    const ui = L.U * a.infoScale, fs = INF_FS * ui, lh = INF_LH * ui;
    const y = L.Y(a.infoY) + rowsAbove * lh;
    const x = L.X(0), W = a.lw * L.U;
    T.draw(g, 'タップ', x, y + lh * 0.72, INF_HEAD * ui, C_DIM, false, 0);
    T.draw(g, 'ダンス', x, y + lh * 1.28, INF_HEAD * ui, C_DIM, false, 0);
    const labW = T.em('タップ', false) * INF_HEAD * ui + 0.15 * ui;
    const cx0 = x + labW, avail = W - labW - 6 * 3, cwid = avail / 4;
    for (let i = 0; i < 4; i++) {
      const r = R4(cx0 + i * (cwid + 6), y + lh * 0.1, cx0 + i * (cwid + 6) + cwid, y + lh * 1.9);
      const on = t.active && i === t.act;
      this.fillRound(r, 6, on ? C_ACC : C_KEY);
      this.strokeRound(r, 6, on ? C_ACC : C_EDGE, 2, false);
      let head = TD_NAMES[i];
      if (on && t.count >= 3 && i === 0) head += ' ×' + t.count;
      if (hide || !t.active) {
        const hs = hide && t.active ? fs * 0.75 : fs * 0.62;
        if (!(hide && t.active)) T.draw(g, head, r.cx, r.t + lh * 0.42, hs, on ? C_ON : C_DIM, true, 1);
        else T.draw(g, head, r.cx, r.cy, hs, on ? C_ON : C_DIM, true, 1);
        continue;
      }
      let k = t.idx < m.tdCount ? this.aliasText(ViewerView.tdAct(t, i)) : '?';
      const inner = r.w - 0.2 * ui, kmax = fs * 1.05;
      const ks = Math.min(kmax, Math.max(fs * 0.5, inner / Math.max(T.em(k, true) * 1.08, 0.1)));
      if (T.em(k, true) * 1.08 * ks > inner) {
        const p = k.lastIndexOf('+');
        if (p >= 0) {
          let ab = '', s0 = 0, q;
          while ((q = k.indexOf('+', s0)) >= 0 && q <= p) {
            if (/^右(Ctrl|Shift|Alt|GUI)$/.test(k.substring(s0, q))) { if (!ab) ab = '右'; s0++; } // 右側の修飾キーは「右CSAG」(「右」は初めの 1 回だけ)
            ab += k.charAt(s0); s0 = q + 1;
          }
          k = ab + '+' + k.substring(p + 1);
        }
        if (T.em(k, true) * 1.08 * ks > inner) { // まだ入らなければ、末尾を「…」にする
          const cs = [...k];
          while (cs.length > 1 && T.em(cs.join('') + '…', true) * 1.08 * ks > inner) cs.pop();
          k = cs.join('') + '…';
        }
      }
      g.save();
      g.beginPath(); g.rect(r.l, r.t, r.w, r.h); g.clip();
      const hs = Math.min(fs * 0.62, (r.w - 0.2 * ui) / Math.max(T.em(head, true) * 1.08, 0.1));
      T.draw(g, head, r.cx, r.t + lh * 0.42, hs, on ? C_ON : C_DIM, true, 1);
      T.draw(g, k, r.cx, r.t + lh * 1.2, ks, on ? C_ON : C_TEXT, true, 1);
      g.restore();
    }
  }

  // ============================================================ 本体

  draw() {
    const cv = this.cv, g = this.g, hub = this.hub;
    const dpr = this.win.devicePixelRatio || 1;
    const cw = cv.clientWidth, ch = cv.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    applyPalette(hub.colors);
    const cur = hub.snapshot(this.own);
    // 過去のキー配置を表示中は、その時のキー配置で描く (今と違うキーを点線で囲む)
    const recNow = this.rec && !this.overlay ? this.rec : null;
    const m = recNow ? recApply(cur, recNow) : cur;
    const now = performance.now();
    const st = m.st;
    const live = isLive(m);
    const finding = !!this.find && !this.overlay;
    const banding = !this.overlay && !!(this.find || this.stats || this.rec);
    const hide = hub.hideAll && !banding; // 帯を開いている間は名前を出す (EXE と同じ)
    const hold = hub.keyFadeMs;
    if (finding) this.findRecompute(m);
    this.tabBadge = finding && this.find.q.trim() && this.findHits.length ? this.findCount : null;
    const statSum = this.stats && !this.overlay ? hub.statsSum(this.stats.period) : null;
    const statMax = statSum ? Math.max(1, ...statSum) : 1;
    let recDiffs = null;
    if (recNow && cur.keymapValid) {
      const now = hub.recFromModel(cur, false), bits = allBits();
      recDiffs = { now, counts: [0, 1, 2, 3].map((l) => bits.reduce((n, b) => n + ((l < recNow.layers ? recNow.km[l][b] : 0) !== (l < now.layers ? now.km[l][b] : 0)), 0)) };
      this.tabBadge = recDiffs.counts;
    }

    g.clearRect(0, 0, cw, ch);
    const L = this.layout(m, cw, ch);
    const a = L.a, u = L.U;
    if (this.overlay) {
      // 小窓: 横・縦は板を窓いっぱいに広げる。実際の配置は外装の外を背景の色にする
      if (hub.pipChroma) { // グリーンバック: 窓いっぱいを緑にして、横・縦は本体の板だけを角の四角い板で敷く (履歴の所は緑のまま)
        g.fillStyle = T.css(C_CHROMA);
        g.fillRect(0, 0, cw, ch);
        if (a.caseN === 0) { g.fillStyle = T.css(C_PLATE); g.fillRect(L.ox - a.pad * u, 0, (a.lw + 2 * a.pad) * u, L.oy + (L.lh + a.pad) * u); }
      } else {
        g.fillStyle = T.css(a.caseN > 0 ? C_BG : C_PLATE);
        g.fillRect(0, 0, cw, ch);
      }
      if (a.caseN > 0) {
        const bx0 = L.X(a.casePts[0][0]) - 0.14 * u, bx1 = L.X(a.casePts[1][0]) + 0.14 * u;
        this.fillRound(R4(bx0, L.oy - (a.pad + tabsHU()) * u, bx1, L.Y(0.2)), 0.25 * u, C_PLATE);
      }
    } else {
      g.fillStyle = T.css(C_BG);
      g.fillRect(0, 0, cw, ch);
    }

    // ---- 動きの更新
    const newPress = new Array(ROWS).fill(0);
    for (let r = 0; r < ROWS; r++) {
      const down = st.matrix[r] | m.latch[r], edge = down & ~this.prevRaw[r];
      if (live) newPress[r] = edge;
      this.prevRaw[r] = st.matrix[r];
      for (let c = 0; c < COLS; c++) {
        if (!live || (down & (1 << c)) === 0) continue;
        if ((edge & (1 << c)) && hold > 150 && this.keyLit[r][c] !== 0 && now - this.keyLit[r][c] < hold && !((st.matrix[r] & (1 << c)) && this.keyGap[r][c] > now))
          this.keyGap[r][c] = now + 50;
        this.keyLit[r][c] = now;
      }
    }
    let newDir;
    {
      let dirs = 0;
      for (let d = 1; d <= 4; d++)
        if (live && ((P.dirMask(st.version, st.joyDir) & (1 << (d - 1))) || (m.dirLatch & (1 << d)))) { this.dirLit[d] = now; dirs |= 1 << d; }
      newDir = dirs & ~this.prevDirs;
      this.prevDirs = dirs;
    }
    if (!this.animInit || !live) { this.lastCw = m.encCwTotal; this.lastCcw = m.encCcwTotal; this.animInit = live; }
    let dCw = m.encCwTotal - this.lastCw, dCcw = m.encCcwTotal - this.lastCcw;
    if (hub.dialInvert) [dCw, dCcw] = [dCcw, dCw]; // 回す向きを反対に見せる
    this.lastCw = m.encCwTotal; this.lastCcw = m.encCcwTotal;
    const d = dCw - dCcw;
    const curLayer = live ? P.highestLayer(st.layerState, st.defaultLayerState) : 0;
    if (live && !this.follow) { // タブで別のレイヤーを見ている間に GBC24 を操作したら、有効なレイヤーに戻す
      let back = dCw !== 0 || dCcw !== 0 || newDir !== 0;
      for (let r = 0; r < ROWS && !back; r++)
        for (let c = 0; c < COLS && !back; c++)
          if (newPress[r] & (1 << c)) {
            let kc = 0;
            if (m.keymapValid) {
              let l = Math.min(curLayer, m.layerCount - 1);
              kc = m.keymap[l][r][c];
              while (kc === 0x0001 && l > 0) kc = m.keymap[--l][r][c];
            }
            if (!(kc >= 0x00D1 && kc <= 0x00D8)) back = true;
          }
      if (back) this.follow = true;
    }
    let view = this.follow ? curLayer : Math.max(0, Math.min(this.viewLayer, Math.max(0, Math.min(m.layerCount, 4) - 1)));
    if (m.keymapValid) view = Math.min(view, m.layerCount - 1);
    this.viewShown = view;
    if (dCw !== 0 || dCcw !== 0) {
      const side = d > 0 ? 1 : (d < 0 ? -1 : this.turnSide);
      const fresh = this.turnCount === 0 || now - this.lastTurn > hub.dialFadeMs + DIAL_FADE_LEN || side !== this.turnSide;
      if (fresh) { this.runStart = this.needle; this.turnCount = 0; }
      this.needle += d * 15;
      this.histTurn = (this.histTurn || 0) + d;
      this.turnCount += dCw + dCcw;
      this.turnSide = side;
      this.lastTurn = now;
    }
    if (this.turnCount !== 0 && now - this.lastTurn > hub.dialFadeMs + DIAL_FADE_LEN) this.turnCount = 0;
    this.shown += (this.needle - this.shown) * 0.45;
    if (Math.abs(this.needle - this.shown) < 0.2) this.shown = this.needle;
    {
      const dx = m.tbX - this.lastTbX, dy = m.tbY - this.lastTbY;
      this.lastTbX = m.tbX; this.lastTbY = m.tbY;
      if (dx !== 0 || dy !== 0) { this.flowX = this.flowX * 0.6 + dx * 0.4; this.flowY = this.flowY * 0.6 + dy * 0.4; this.lastRoll = now; }
    }

    const td = this.tdNow(m, live, now);
    if (this.histOn()) this.collectHistory(m, live, now, view, hide, newDir);
    else { this.hist = []; this.histTurn = 0; } // 出していない間に回した分は、あとで出さない
    this.parts = [];
    this.paintTabs(L, m, live, view, hide);
    this.paintPlate(L);

    // ---- キー (メイン 22 キーと Del・F)
    for (const k of a.keys) {
      const lu = this.labelAt(m, view, k.r, k.c);
      let l = lu[0];
      const kh = hub.isHid(view, hidBit(k.r, k.c));
      if (!hide && !(this.overlay && kh) && td.active && m.keymapValid && m.keymap[view][k.r][k.c] === 0x5700 + td.idx && td.idx < m.tdCount) {
        l = Lb.copyLbl(l);
        const ac = ViewerView.tdAct(td, td.act);
        l.main = this.hub.aliasOf(ac) != null ? [this.aliasText(ac)] : Lb.nameLines(ac);
        l.top = [];
        l.sub = [TD_NAMES[td.act]];
      }
      const kl = { lit: this.lit(k.r, k.c, live, now, hold), dim: false, blink: this.unlockKey(m, k.r, k.c, now), alpha: 1 };
      kl.hide = hide || (kh && (this.overlay || !hub.showHiddenNormal));
      kl.faint = !kl.hide && kh;
      if (statSum && statSum[hidBit(k.r, k.c)]) kl.heat = statSum[hidBit(k.r, k.c)] / statMax;
      if (m.keymapValid) l = this.flickLook(m, m.keymap[Math.min(view, m.layerCount - 1)][k.r][k.c], l, kl, live && (st.matrix[k.r] & (1 << k.c)) !== 0, k.r * COLS + k.c);
      this.drawKey(L, k.x, k.y, k.w, k.h, l, lu[1], kl);
      this.parts.push({ r: R4(L.X(k.x), L.Y(k.y), L.X(k.x + k.w), L.Y(k.y + k.h)), row: k.r, col: k.c, enc: -1 });
    }

    const pointing = live ? st.pointing : (m.info.valid ? m.info.pointing : P.PT_JOYSTICK);
    if (pointing !== P.PT_TRACKBALL) {
      const digital = !live || st.joyMode === 0;
      for (let i = 0; i < 4; i++) {
        const k = a.cross[i];
        const lu = this.labelAt(m, view, k.r, k.c);
        const kh = hub.isHid(view, hidBit(k.r, k.c));
        const kl = { lit: live && digital && now - this.dirLit[i + 1] < hold, dim: !digital, alpha: digital ? 1 : 0.35, blink: false };
        kl.hide = hide || (kh && (this.overlay || !hub.showHiddenNormal));
        kl.faint = !kl.hide && kh;
        if (statSum && statSum[hidBit(k.r, k.c)]) { kl.heat = statSum[hidBit(k.r, k.c)] / statMax; kl.alpha = 1; }
        this.drawKey(L, k.x, k.y, k.w, k.h, lu[0], lu[1], kl);
        this.parts.push({ r: R4(L.X(k.x), L.Y(k.y), L.X(k.x + k.w), L.Y(k.y + k.h)), row: k.r, col: k.c, enc: -1 });
      }
      const cx = L.X(a.stickX), cy = L.Y(a.stickY), R = 0.46 * u, travel = 0.24 * u, kr = 0.22 * u;
      this.circle(cx, cy, R, C_KEY);
      this.ring(cx, cy, R, C_EDGE, 0.03 * u, false);
      let nx = 0, ny = 0, dz = 54;
      if (m.cfg.valid) {
        dz = st.joyMode === 0 ? m.cfg.dzDigital : (st.joyMode === 1 ? m.cfg.dzMouse : m.cfg.dzAnalog);
        if (live) {
          nx = P.joyNorm(st.joyRawX, m.cfg.centerX, m.cfg.spanXn, m.cfg.spanXp);
          ny = P.joyNorm(st.joyRawY, m.cfg.centerY, m.cfg.spanYn, m.cfg.spanYp);
          const mag = Math.sqrt(nx * nx + ny * ny);
          if (mag > 1.0) { nx /= mag; ny /= mag; }
        }
      }
      const dr = travel * dz / 100;
      this.ring(cx, cy, dr, argb(187, 255, 255, 255), 1.5, true);
      const kx = cx + nx * travel, ky = cy - ny * travel;
      const moving = !digital && Math.sqrt(nx * nx + ny * ny) > dz / 100;
      if (moving) this.line(cx, cy, kx, ky, C_ACC2, 4);
      this.circle(kx, ky, kr, moving ? C_ACC2 : C_KNOB);
      this.ring(kx, ky, kr, moving ? C_ACC2 : C_TEXT, 0.025 * u, false);
      // 押込の丸
      const push = this.lit(4, 3, live, now, hold);
      const pd = 1.1 * u, px = L.X(a.pushX), py = L.Y(a.pushY);
      const ph = hub.isHid(view, hidBit(4, 3));
      const phide = hide || (ph && (this.overlay || !hub.showHiddenNormal));
      this.parts.push({ r: R4(px - pd / 2, py - pd / 2, px + pd / 2, py + pd / 2), row: 4, col: 3, enc: -1 });
      if (!phide) T.draw(g, '押込', px, py - pd / 2 - 0.18 * u, 0.2 * u, push ? C_PUSH : C_CAP, true, 1);
      this.circle(px, py, pd / 2, push ? C_PUSH : C_KEY);
      this.ring(px, py, pd / 2, push ? C_PUSH : C_EDGE, 0.03 * u, false);
      if (this.unlockKey(m, 4, 3, now)) this.ring(px, py, pd / 2, C_ACC2, 0.07 * u, false);
      if (phide) T.draw(g, '押込', px, py, 0.24 * u, push ? C_ON : C_CAP, true, 1);
      else {
        const pl = this.labelAt(m, view, 4, 3);
        const fw = u - 2 * GAP * u - 2 * KPAD * u;
        T.label(g, pl[1] != null ? pl[1] : pl[0], px - fw / 2, py - fw / 2, fw, fw, KMAX * u, withA(push ? C_ON : C_TEXT, ph ? 0.45 : 1));
        if (ph) this.hidMark(px + pd * 0.42, py - pd * 0.5, 0.2 * u);
      }
    } else {
      const cx = L.X(a.stickX + 0.05), cy = L.Y(a.stickY - 0.25), R = 1.2 * u, spc = 0.3 * u;
      const scroll = live && st.tbScroll;
      this.circle(cx, cy, R, C_KEY);
      g.save();
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      const kk = u * 0.004;
      const ox = (-m.tbX * kk) % spc, oy = (-m.tbY * kk) % spc;
      g.fillStyle = T.css(scroll ? C_ACC2 : C_KNOB);
      for (let yy = -R - spc; yy <= R + spc; yy += spc)
        for (let xx = -R - spc; xx <= R + spc; xx += spc) {
          const ppx = xx + ox, ppy = yy + oy;
          const d2 = (ppx * ppx + ppy * ppy) / (R * R);
          if (d2 >= 1) continue;
          const rr = 0.055 * u * (0.25 + 0.75 * Math.sqrt(1 - d2));
          g.beginPath(); g.arc(cx + ppx, cy + ppy, rr, 0, Math.PI * 2); g.fill();
        }
      const grad = g.createRadialGradient(cx - R * 0.24, cy - R * 0.36, 0, cx - R * 0.24, cy - R * 0.36, R);
      grad.addColorStop(0, 'rgba(255,255,255,0.07)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
      g.restore();
      this.ring(cx, cy, R, scroll ? C_ACC2 : C_EDGE, 0.045 * u, false);
      if (scroll) T.draw(g, 'スクロール', cx, cy + R + 0.19 * u, 0.2 * u, C_ACC2, true, 1);
      else if (live && now - this.lastRoll < 200 && (Math.abs(this.flowX) + Math.abs(this.flowY)) > 0.5) {
        const ang = Math.atan2(this.flowY, -this.flowX);
        const c0 = Math.cos(ang), s0 = Math.sin(ang);
        const x1 = cx - c0 * 0.35 * u, y1 = cy - s0 * 0.35 * u, x2 = cx + c0 * 0.35 * u, y2 = cy + s0 * 0.35 * u;
        this.line(x1, y1, x2, y2, C_ACC2, 0.06 * u);
        const hl = 0.16 * u, hw = 0.11 * u;
        g.beginPath();
        g.moveTo(x2 + c0 * hl * 0.3, y2 + s0 * hl * 0.3);
        g.lineTo(x2 - c0 * hl - s0 * hw, y2 - s0 * hl + c0 * hw);
        g.lineTo(x2 - c0 * hl + s0 * hw, y2 - s0 * hl - c0 * hw);
        g.closePath();
        g.fillStyle = T.css(C_ACC2); g.fill();
        this.circle(cx, cy, 0.1 * u, C_ACC2);
      }
      if (live && !st.tbHaveBall) T.draw(g, 'センサー未検出', cx, cy, 0.24 * u, C_WARN, true, 1);
    }

    this.paintDial(L, m, view, live, now, this.lit(4, 2, live, now, hold), hide);
    if (this.unlockKey(m, 4, 2, now)) this.ring(L.X(a.dialX), L.Y(a.dialY), a.dialR * u, C_ACC2, 0.07 * u, false);

    // ---- 情報欄 (アンロック中は案内と進み具合)
    if (m.link === Link.UNLOCKING) this.paintUnlock(L, m);
    else {
      const rows = this.infoRows(m);
      if (rows > 0) this.paintInfo(L, m, live, pointing);
      else if (this.tdRowOn(m) && a.caseN === 0) this.line(L.X(0), L.Y(a.infoY - 0.2), L.X(a.lw), L.Y(a.infoY - 0.2), C_EDGE, 1);
      if (this.tdRowOn(m)) this.paintTdRow(L, m, live, rows, hide, td);
    }

    if (finding) this.paintFindMarks(L, view);
    if (statSum) this.paintStatsMarks(L, statSum, statMax);
    if (recDiffs) this.paintRecMarks(L, view, recNow, recDiffs.now);
    if (this.histOn()) this.paintHistory(L, now);
    this.paintStatus(L, m, live, cw, ch);

    this.afterDraw?.();
    if (this.animating(now) || m.link === Link.UNLOCKING || this.hist.length) this.invalidate();
  }

  // ============================================================ キー配置から探す (EXE の帯と同じ決まり)

  /** キーに出ている名前 (表示名) と別名称だけで探す。QMK の名前や 16 進は探さない (ヒットしすぎるので) */
  findMatch(kc, q) {
    if (kc <= 1) return false;
    const cands = [Lb.keyText(kc)];
    const a = this.hub.aliasOf(kc);
    if (a) cands.push(a.replace(/\n/g, ' '), a);
    return cands.some((c) => c && c.toLowerCase().includes(q));
  }

  findRecompute(m) {
    this.findHits = [];
    this.findCount = [0, 0, 0, 0];
    const q = this.find.q.toLowerCase().replace(/^[ 　]+|[ 　]+$/g, '');
    if (!q || !m.keymapValid) { this.find.cur = -1; return; }
    for (let l = 0; l < Math.min(4, m.layerCount); l++)
      for (const bit of allBits())
        if (this.findMatch(codeAtBit(m, l, bit), q)) { this.findHits.push([l, bit]); this.findCount[l]++; }
    if (this.find.cur >= this.findHits.length) this.find.cur = -1;
  }

  /** 次に見つかったものへ (そのレイヤーのタブに切り替える) */
  findNext() {
    if (!this.find || !this.findHits.length) return;
    this.find.cur = (this.find.cur + 1) % this.findHits.length;
    this.follow = false;
    this.viewLayer = this.findHits[this.find.cur][0];
    this.invalidate();
  }

  /** 見つかった部分を水色の枠で囲み、ほかを暗くする (見つからないときは暗くしない) */
  paintFindMarks(L, view) {
    if (!this.findHits.length) return;
    const u = L.U;
    for (const p of this.parts) {
      const bit = p.enc >= 0 ? 40 + p.enc : p.row * 8 + p.col;
      let hit = false, cur = false;
      this.findHits.forEach(([l, b], i) => { if (l === view && b === bit) { hit = true; if (i === this.find.cur) cur = true; } });
      if (hit) this.strokeRound(R4(p.r.l + 0.02 * u, p.r.t + 0.02 * u, p.r.r - 0.02 * u, p.r.b - 0.02 * u), 0.12 * u, C_ACC2, (cur ? 0.11 : 0.06) * u, false);
      else this.fillRound(p.r, 0.12 * u, argb(150, 0x16, 0x18, 0x1B));
    }
  }

  // ============================================================ よく押すキー・過去のキー配置の印

  static bitOfPart(p) { return p.enc >= 0 ? 40 + p.enc : p.row * 8 + p.col; }
  static countText(n) { return n >= 10000 ? Math.floor(n / 1000) + 'k' : String(n); }

  /** 押込とダイヤルの札は面を薄く塗り、どの部分にも右上の角に回数を出す (キーの色は drawKey で付ける) */
  paintStatsMarks(L, sum, mx) {
    const u = L.U, g = this.g;
    for (const p of this.parts) {
      const n = sum[ViewerView.bitOfPart(p)];
      if (n && (p.enc >= 0 || (p.row === 4 && p.col >= 2))) this.fillRound(p.r, 0.12 * u, withA(heatColor(n / mx, C_KEY), 0.55));
    }
    for (const p of this.parts) {
      const n = sum[ViewerView.bitOfPart(p)];
      if (!n) continue;
      const t = ViewerView.countText(n), s = 0.15 * u, w = (T.em(t, true) * 0.15 + 0.08) * u;
      const r = R4(p.r.r - w + 0.04 * u, p.r.t - 0.08 * u, p.r.r + 0.04 * u, p.r.t + 0.12 * u);
      this.fillRound(r, 0.05 * u, 0xDC141414);
      T.draw(g, t, r.cx, r.cy, s, 0xFFFFC060, true, 1);
    }
  }

  /** 今と違うキーを水色の点線で囲む */
  paintRecMarks(L, view, rec, now) {
    const u = L.U;
    for (const p of this.parts) {
      const bit = ViewerView.bitOfPart(p);
      if ((view < rec.layers ? rec.km[view][bit] : 0) !== (view < now.layers ? now.km[view][bit] : 0))
        this.strokeRound(R4(p.r.l + 0.02 * u, p.r.t + 0.02 * u, p.r.r - 0.02 * u, p.r.b - 0.02 * u), 0.12 * u, C_ACC2, 0.05 * u, true);
    }
  }

  // ============================================================ 入力の履歴 (小窓。EXE の配信モードと同じ決まり)

  pushHist(text, sub, now) {
    const h = this.hist[0];
    if (h && h.text === text && h.sub === sub && now - h.t < this.hub.pipHistSec * 1000) { h.n++; h.t = now; return; }
    this.hist.unshift({ text, sub, n: 1, t: now });
    if (this.hist.length > 15) this.hist.pop();
  }
  /** 位置「2 段目・左から 6 番目」は 2 行 (大きく「2 段目」、下に小さく「左から 6 番目」) に分けて出す */
  pushPos(pos, now) { const k = pos.indexOf('・'); if (k >= 0) this.pushHist(pos.slice(0, k), pos.slice(k + 1), now); else this.pushHist(pos, '', now); }

  collectHistory(m, live, now, layer, hide, newDir) {
    const st = m.st, hub = this.hub;
    if (!live) { this.histPrevDown.fill(0); this.histTurn = 0; return; }
    const codeAt = (r, c) => {
      if (!m.keymapValid) return 0;
      let l = Math.min(layer, m.layerCount - 1);
      while (l > 0 && m.keymap[l][r][c] === 0x0001) l--;
      return m.keymap[l][r][c];
    };
    for (let r = 0; r < ROWS; r++) {
      const down = st.matrix[r] | m.latch[r];
      const fresh = down & ~this.histPrevDown[r];
      this.histPrevDown[r] = st.matrix[r];
      for (let c = 0; c < COLS; c++) {
        if (!(fresh & (1 << c))) continue;
        const isDir = (r === 1 && c === 7) || (r === 2 && c === 6) || (r === 3 && c === 4) || (r === 2 && c === 5);
        if (isDir && st.pointing === P.PT_JOYSTICK) continue; // スティックの向きは下で積む
        const kc = codeAt(r, c), kh = hub.isHid(layer, hidBit(r, c));
        if (kc >= 0x5700 && kc <= 0x57FF && !hide && !kh) continue; // タップダンスは確定したときに積む
        if (hide || kh) this.pushPos(Lb.posText(r, c), now); else this.pushHist(this.aliasText(kc, m), '', now);
      }
    }
    // デジタルのスティック: 新しく倒した向きを、その向きのキーとして 1 回ずつ
    if (st.pointing === P.PT_JOYSTICK && st.joyMode === 0)
      for (let d = 1; d <= 4; d++) {
        if (!(newDir & (1 << d))) continue;
        const k = ARR[0].cross[d - 1];
        if (hide || hub.isHid(layer, hidBit(k.r, k.c))) this.pushPos(Lb.posText(k.r, k.c), now); else this.pushHist(this.aliasText(codeAt(k.r, k.c), m), '', now);
      }
    // ダイヤル: 回した向きの割り当て
    if (this.histTurn) {
      const side = this.histTurn > 0 ? 1 : 0, n = Math.abs(this.histTurn);
      const l = Math.min(layer, m.layerCount - 1);
      for (let i = 0; i < n; i++) {
        if (hide || hub.isHid(layer, 40 + side) || !m.keymapValid) this.pushHist('ダイヤル', side ? '右回転' : '左回転', now);
        else { let ll = l; while (ll > 0 && m.enc[ll][side] === 0x0001) ll--; this.pushHist(this.aliasText(m.enc[ll][side]), side ? '右回転' : '左回転', now); }
      }
      this.histTurn = 0;
    }
    // タップダンス: 終わったとき (ファームが状態を消したとき) に、最後の候補で 1 件
    const act = st.tdIndex !== 0;
    if (!act && this.prevTdActive && this.tdLast.active) {
      const t = this.tdLast;
      if (hide) this.pushHist('タップダンス', TD_NAMES[t.act], now);
      else this.pushHist(t.idx < m.tdCount ? this.aliasText(ViewerView.tdAct(t, t.act)) : 'TD ' + t.idx, TD_NAMES[t.act], now);
    }
    this.prevTdActive = act;
    // マウス・アナログのスティック: 倒してから戻すまでを 1 件
    if (st.pointing === P.PT_JOYSTICK && st.joyMode !== 0 && m.cfg.valid) {
      const nx = P.joyNorm(st.joyRawX, m.cfg.centerX, m.cfg.spanXn, m.cfg.spanXp);
      const ny = P.joyNorm(st.joyRawY, m.cfg.centerY, m.cfg.spanYn, m.cfg.spanYp);
      const dz = st.joyMode === 1 ? m.cfg.dzMouse : m.cfg.dzAnalog;
      const out = Math.sqrt(nx * nx + ny * ny) > dz / 100;
      if (out && !this.stickOut) this.pushHist('スティック', st.joyMode === 1 ? 'マウス' : 'アナログ', now);
      this.stickOut = out;
    }
    // トラックボール: 転がし始めてから 0.5 秒止まるまでを 1 件 (スクロール中は「スクロール」)
    if (st.pointing === P.PT_TRACKBALL) {
      const moving = now - this.lastRoll < 500;
      if (moving && !this.rolling) this.pushHist(st.tbScroll ? 'スクロール' : 'トラックボール', '', now);
      this.rolling = moving;
    }
  }

  /** 本体の右に縦 1 列。新しいものが上、古いものほど文字を薄く (いちばん古いものも 4 割は残す) */
  paintHistory(L, now) {
    const g = this.g, hub = this.hub, u = L.U;
    const x = L.X(L.a.lw + L.a.pad) + 0.05 * u, w = (HISTW - 0.35) * u;
    const h = 0.62 * u, gap = 0.1 * u, top = L.Y(0), bottom = L.Y(L.lh);
    const life = hub.pipHistSec * 1000;
    while (this.hist.length && now - this.hist[this.hist.length - 1].t > life) this.hist.pop();
    let shown = 0;
    for (const e of this.hist) {
      if (shown >= hub.pipHistCount) break;
      const y = top + shown * (h + gap);
      if (y + h > bottom) break; // 本体の高さに入りきらない分は出さない
      let fa = 1 - 0.6 * shown / Math.max(1, hub.pipHistCount - 1);
      const age = now - e.t;
      if (age > life - 400) fa *= Math.max(0, (life - age) / 400);
      const r = R4(x, y, x + w, y + h);
      this.fillRound(r, 0.1 * u, C_KEY);
      this.strokeRound(r, 0.1 * u, shown === 0 ? C_ACC : C_EDGE, 0.03 * u, false);
      const tc = withA(C_TEXT, Math.max(0, Math.min(1, fa)));
      const t = e.text + (e.n > 1 ? ' ×' + e.n : ''), room = w - 0.2 * u;
      if (!e.sub) T.draw(g, t, x + w / 2, y + h / 2, Math.min(0.26 * u, room / Math.max(T.em(t, true), 0.1)), tc, true, 1);
      else {
        T.draw(g, t, x + w / 2, y + h * 0.4, Math.min(0.24 * u, room / Math.max(T.em(t, true), 0.1)), tc, true, 1);
        T.draw(g, e.sub, x + w / 2, y + h * 0.78, Math.min(0.15 * u, room / Math.max(T.em(e.sub, true), 0.1)), withA(tc, 0.7), true, 1);
      }
      shown++;
    }
  }

  lit(r, c, live, now, hold) { return live && this.keyLit[r][c] !== 0 && now - this.keyLit[r][c] < hold && !(this.keyGap[r][c] > now); }

  unlockKey(m, r, c, now) {
    if (m.link !== Link.UNLOCKING) return false;
    for (let i = 0; i < m.unlockKeyCount; i++)
      if (m.unlockKeys[i][0] === r && m.unlockKeys[i][1] === c) return Math.floor(now / 300) % 2 === 0;
    return false;
  }

  paintUnlock(L, m) {
    const g = this.g, a = L.a, u = L.U, ui = u * a.infoScale;
    if (a.caseN === 0) this.line(L.X(0), L.Y(a.infoY - 0.2), L.X(a.lw), L.Y(a.infoY - 0.2), C_EDGE, 1);
    const frac = Math.max(0, Math.min(1, (m.unlockMax - m.unlockCounter) / Math.max(1, m.unlockMax)));
    const y0 = L.Y(a.infoY), W = a.lw * u;
    const msg = '水色の枠のキーを、棒がいっぱいになるまで押し続けてください';
    T.draw(g, 'Vial のアンロック中', L.X(0), y0 + 0.2 * ui, 0.26 * ui, C_ACC2, true, 0);
    const ms = Math.min(0.21 * ui, W / Math.max(T.em(msg, false), 0.1));
    T.draw(g, msg, L.X(0), y0 + 0.55 * ui, ms, C_TEXT, false, 0);
    const by = y0 + 0.82 * ui;
    const bh = 0.22 * ui, pw = T.em('100%', true) * 0.22 * ui + 0.15 * ui;
    const bar = R4(L.X(0), by, L.X(0) + W - pw, by + bh);
    this.fillRound(bar, bh / 2, C_KEY);
    this.strokeRound(bar, bh / 2, C_EDGE, 1, false);
    if (frac > 0) this.fillRound(R4(bar.l, bar.t, bar.l + Math.max(bh, bar.w * frac), bar.b), bh / 2, C_ACC2);
    T.draw(g, Math.round(frac * 100) + '%', L.X(0) + W, by + bh / 2, 0.22 * ui, C_ACC2, true, 2);
  }

  /** 接続の状態の知らせ */
  paintStatus(L, m, live, cw, ch) {
    const g = this.g, u = L.U, a = L.a;
    this.helpHit = null;
    if (this.overlay) {
      if (live || m.link === Link.UNLOCKING) return;
      g.beginPath();
      if (a.caseN > 0) {
        for (let i = 0; i < a.caseN; i++) { const px = L.X(a.casePts[i][0]), py = L.Y(a.casePts[i][1]); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
        g.closePath();
      } else if (g.roundRect) g.roundRect(L.X(-0.24), L.Y(-0.24), (a.lw + 0.48) * u, (L.lh + 0.48) * u, 0.25 * u);
      g.moveTo(L.X(a.dialX) + a.dialR * u, L.Y(a.dialY));
      g.arc(L.X(a.dialX), L.Y(a.dialY), a.dialR * u, 0, Math.PI * 2);
      g.fillStyle = T.css(argb(150, 0x20, 0x21, 0x24)); g.fill();
      const word = m.link === Link.OFF ? '切断中' : (m.link === Link.LOCKED ? 'Vial がロック中' : '一時停止中');
      const fs = 0.26 * u, w = T.em(word, true) * fs + 0.6 * u;
      const r = R4((cw - w) / 2, L.oy + 0.3 * u, (cw + w) / 2, L.oy + 0.85 * u);
      this.fillRound(r, 0.12 * u, argb(235, 0x2A, 0x2D, 0x32));
      T.draw(g, word, cw / 2, r.cy, fs, C_CAP, true, 1);
      return;
    }
    let msg = null, msg2 = null;
    switch (m.link) {
      case Link.DISCONNECTED: msg = 'GBC24 とつながっていません'; msg2 = 'ここを押すと、GBC24 を選ぶ窓が出ます'; break;
      case Link.NO_WEBHID: msg = 'このブラウザでは GBC24 とつなげません'; msg2 = 'PC の Chrome か Edge で開いてください'; break;
      case Link.CONNECTING: msg = '読み取り中…'; break;
      case Link.OFF: msg = '切断中'; msg2 = '上の差し込みのボタンを押すと戻ります'; break;
      case Link.LOCKED: msg = 'Vial がロック中'; msg2 = '上の水色の鍵のボタンから外せます'; break;
      case Link.UNSUPPORTED: msg = 'このファームは入力表示に対応していません'; msg2 = 'ファームウェアを最新版にしてください'; break;
      case Link.TOO_NEW: msg = 'ファームがこのページより新しい版です'; msg2 = 'ページを読み込み直してください'; break;
      default: break;
    }
    if (msg == null) return;
    g.fillStyle = T.css(argb(140, 0x20, 0x21, 0x24));
    g.fillRect(0, L.oy - (a.pad + tabsHU()) * u, cw, ch);
    const emMax = Math.max(T.em(msg, true), msg2 != null ? T.em(msg2, true) * 0.8 : 0);
    const fs = Math.min(0.3 * u, (cw * 0.96 - 0.8 * u) / Math.max(emMax, 0.1));
    const w = emMax * fs + 0.8 * u, h = (msg2 != null ? 1.15 : 0.75) * u;
    const r = R4((cw - w) / 2, L.oy + 0.4 * u, (cw + w) / 2, L.oy + 0.4 * u + h);
    this.fillRound(r, 0.14 * u, argb(245, 0x2A, 0x2D, 0x32));
    this.strokeRound(r, 0.14 * u, m.link === Link.CONNECTING ? C_EDGE : C_WARN, 2, false);
    T.draw(g, msg, cw / 2, r.t + 0.37 * u, fs, C_TEXT, true, 1);
    if (msg2 != null) T.draw(g, msg2, cw / 2, r.t + 0.8 * u, fs * 0.8, C_ACC2, true, 1);
    if (m.link === Link.DISCONNECTED || m.link === Link.NO_WEBHID) this.helpHit = r;
  }

  // ============================================================ クリック・タップ

  bindPointer() {
    const cv = this.cv;
    let downX = 0, downY = 0, moved = false, downId = null, downAt = 0;
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return; // 右クリックはメニュー (ページの側で出す)
      downX = e.clientX; downY = e.clientY; moved = false; downId = e.pointerId; downAt = performance.now();
    });
    cv.addEventListener('pointermove', (e) => {
      if (downId === e.pointerId && (Math.abs(e.clientX - downX) > 12 || Math.abs(e.clientY - downY) > 12)) moved = true;
      if (e.pointerType === 'mouse') cv.style.cursor = this.hitAny(e.offsetX, e.offsetY) ? 'pointer' : 'default';
    });
    cv.addEventListener('pointerup', (e) => {
      // タッチの長押しはメニューなので、タップとして扱わない
      const long = e.pointerType !== 'mouse' && performance.now() - downAt > 450;
      if (downId === e.pointerId && !moved && !long) this.tap(e.offsetX, e.offsetY);
      downId = null;
    });
    cv.addEventListener('pointercancel', () => { downId = null; });
    this.cancelTap = () => { downId = null; };
  }

  hitAny(x, y) {
    if (this.helpHit && inR(this.helpHit, x, y)) return true;
    return this.tabHits.some((t) => inR(t.r, x, y)) || this.parts.some((p) => inR(p.r, x, y));
  }

  tap(x, y) {
    if (this.helpHit && this.onHelp && inR(this.helpHit, x, y)) { this.onHelp(); return; }
    for (const t of this.tabHits)
      if (inR(t.r, x, y)) {
        const m = this.hub.snapshot(false);
        const cur = isLive(m) ? P.highestLayer(m.st.layerState, m.st.defaultLayerState) : -1;
        this.viewLayer = t.layer;
        this.follow = t.layer === cur;
        this.invalidate();
        return;
      }
    for (const p of this.parts)
      if (inR(p.r, x, y)) {
        if (this.onPart) {
          const c = this.cv.getBoundingClientRect(); // 吹き出しを部品の横に出すため、画面の上の位置で渡す
          this.onPart(this.viewShown, p.row, p.col, p.enc, { left: c.left + p.r.l, top: c.top + p.r.t, right: c.left + p.r.r, bottom: c.top + p.r.b, width: p.r.w, height: p.r.h });
        }
        return;
      }
    this.onMiss?.();
  }

  shownLayer() { return this.viewShown; }
}

// ============================================================ 早見表 (PC 版 sheet.inc の移植)
// 4 レイヤー分のキー配置と別名称を 1 枚に 2 × 2 で並べる (横は A4 横、縦・実際の配置は A4 縦)。座標は 300dpi の px。
// 早見表は通常の表示の見え方で書く (全部隠すは効かず、隠したキーは「隠したキーにも名前を薄く出す」に合わせる)

export const sheetPage = (arr) => (arr === 0 ? { w: 3508, h: 2480 } : { w: 2480, h: 3508 });

/** opts: { layers: [true,...], arr, white, setName, date, version } */
export function drawSheet(g, hub, m, opts) {
  const P0 = Object.create(ViewerView.prototype);
  Object.assign(P0, { g, hub, overlay: false, parts: [] });
  applyPalette(hub.colors, opts.white);
  try {
    const pg = sheetPage(opts.arr);
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.fillStyle = opts.white ? '#FFFFFF' : T.css(C_BG);
    g.fillRect(0, 0, pg.w, pg.h);
    const mg = 130, hh = 150;
    T.draw(g, 'GBC24 早見表', mg, mg + 40, 70, C_TEXT, true, 0);
    T.draw(g, '別名称のセット：' + opts.setName + '　' + opts.date, pg.w - mg, mg + 40, 38, C_CAP, false, 2);
    T.draw(g, 'GBC24 Viewer（ブラウザ版）' + opts.version, pg.w - mg, pg.h - mg * 0.55, 26, C_DIM, false, 2);
    const ls = [];
    for (let l = 0; l < 4; l++) if (opts.layers[l] && (!m.keymapValid || l < m.layerCount)) ls.push(l);
    const gx = mg, gy = mg + hh, gw = pg.w - 2 * mg, gh = pg.h - 2 * mg - hh - 40, gap = 90;
    const cw = (gw - gap) / 2, ch = (gh - gap) / 2;
    if (!m.keymapValid) T.draw(g, 'GBC24 をつなぐとキー配置を書き出せます', pg.w / 2, pg.h / 2, 60, C_CAP, true, 1);
    else ls.slice(0, 4).forEach((l, i) => sheetLayer(P0, m, l, opts.arr, { x: gx + (i % 2) * (cw + gap), y: gy + Math.floor(i / 2) * (ch + gap), w: cw, h: ch }));
    g.restore();
  } finally {
    applyPalette(hub.colors);
  }
}

function sheetLayer(P0, m, layer, arr, cell) {
  const g = P0.g, hub = P0.hub, a = ARR[arr];
  const hs = cell.h * 0.05;
  T.draw(g, hub.layerTitle(layer), cell.x, cell.y + hs * 0.6, hs, C_TEXT, true, 0);
  const body = { x: cell.x, y: cell.y + hs * 1.6, w: cell.w, h: cell.h - hs * 1.6 };
  // 本体の広がり (情報欄は入れない)
  let x1 = a.dialX + a.dialR, y1 = a.dialY + a.dialR;
  const x0 = -0.25, y0 = -0.25;
  for (const k of a.keys) { x1 = Math.max(x1, k.x + k.w); y1 = Math.max(y1, k.y + k.h); }
  for (let i = 0; i < a.caseN; i++) { x1 = Math.max(x1, a.casePts[i][0]); y1 = Math.max(y1, a.casePts[i][1]); }
  x1 += 0.25; y1 += 0.25;
  const L = { a };
  L.U = Math.min(body.w / (x1 - x0), body.h / (y1 - y0));
  L.ox = body.x + (body.w - (x1 - x0) * L.U) / 2 - x0 * L.U;
  L.oy = body.y - y0 * L.U;
  L.lh = a.lh;
  L.X = (v) => L.ox + v * L.U;
  L.Y = (v) => L.oy + v * L.U;
  const u = L.U;
  // 下地
  if (a.caseN) {
    g.beginPath();
    for (let i = 0; i < a.caseN; i++) { const px = L.X(a.casePts[i][0]), py = L.Y(a.casePts[i][1]); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
    g.closePath();
    g.fillStyle = T.css(C_PLATE); g.fill();
  } else P0.fillRound(R4(L.X(-0.24), L.Y(-0.24), L.X(x1 - 0.25 + 0.24), L.Y(y1 - 0.25 + 0.24)), 0.25 * u, C_PLATE);
  const look = (bit) => { const kh = hub.isHid(layer, bit); return { lit: false, dim: false, blink: false, alpha: 1, hide: kh && !hub.showHiddenNormal, faint: kh && hub.showHiddenNormal }; };
  for (const k of a.keys) { const lu = P0.labelAt(m, layer, k.r, k.c); P0.drawKey(L, k.x, k.y, k.w, k.h, lu[0], lu[1], look(hidBit(k.r, k.c))); }
  const pt = m.info.valid ? m.info.pointing : m.st.pointing;
  if (pt === P.PT_TRACKBALL) {
    const cx = L.X(a.stickX + 0.05), cy = L.Y(a.stickY - 0.25), R = 1.2 * u;
    P0.circle(cx, cy, R, C_KEY);
    P0.ring(cx, cy, R, C_EDGE, 0.03 * u, false);
    T.draw(g, 'トラックボール', cx, cy, 0.22 * u, C_CAP, true, 1);
  } else {
    for (const k of a.cross) { const lu = P0.labelAt(m, layer, k.r, k.c); P0.drawKey(L, k.x, k.y, k.w, k.h, lu[0], lu[1], look(hidBit(k.r, k.c))); }
    const pd = 1.1 * u, px = L.X(a.pushX), py = L.Y(a.pushY);
    T.draw(g, '押込', px, py - pd / 2 - 0.18 * u, 0.2 * u, C_CAP, true, 1);
    P0.circle(px, py, pd / 2, C_KEY);
    P0.ring(px, py, pd / 2, C_EDGE, 0.03 * u, false);
    const kl = look(hidBit(4, 3));
    if (!kl.hide) {
      const pl = P0.labelAt(m, layer, 4, 3);
      const fw = u - 2 * GAP * u - 2 * KPAD * u;
      T.label(g, pl[1] != null ? pl[1] : pl[0], px - fw / 2, py - fw / 2, fw, fw, KMAX * u, withA(C_TEXT, kl.faint ? 0.45 : 1));
      if (kl.faint) P0.hidMark(px + pd * 0.42, py - pd * 0.5, 0.2 * u);
    }
  }
  // ダイヤル (目盛りと 3 つの札)
  const cx = L.X(a.dialX), cy = L.Y(a.dialY), R = a.dialR * u, k = R / 84;
  P0.circle(cx, cy, R, C_KEY);
  for (let i = 0; i < 24; i++) {
    const an = (i * 15 - 90) * Math.PI / 180;
    P0.line(cx + Math.cos(an) * R * 0.845, cy + Math.sin(an) * R * 0.845, cx + Math.cos(an) * R * 0.99, cy + Math.sin(an) * R * 0.99, C_DIM, Math.max(1, R * 0.0245));
  }
  P0.ring(cx, cy, R - 1, C_EDGE, 2, false);
  const cap = 0.20 * u, chh = 10 * k * 1.25, off = 25 * k, lw = 44 * k, lh = 31 * k, G = 4 * k;
  const cyCap = cy - 44 * k, ly = cyCap + chh + G;
  let lb = [Lb.newLbl(), Lb.newLbl(), Lb.newLbl()];
  const hb = [hub.isHid(layer, 40), hub.isHid(layer, 41), hub.isHid(layer, hidBit(4, 2))];
  if (m.keymapValid) {
    const l = Math.min(layer, m.layerCount - 1);
    for (let d = 0; d < 2; d++) { let ll = l; while (ll > 0 && m.enc[ll][d] === 0x0001) ll--; lb[d] = P0.labelOfCode(m, m.enc[ll][d]); }
    let ll = l;
    while (ll > 0 && m.keymap[ll][4][2] === 0x0001) ll--;
    lb[2] = P0.labelOfCode(m, m.keymap[ll][4][2]);
  }
  lb = lb.map((x, i) => (hb[i] && !hub.showHiddenNormal ? Lb.newLbl() : x));
  let mx = 24 * k;
  for (const x of lb) if (x.main.length) mx = Math.min(mx, T.labelMax(x, lw, lh));
  for (let i = 0; i < 2; i++) {
    const xc = i === 0 ? cx - off : cx + off;
    T.draw(g, i === 0 ? '左回転' : '右回転', xc, cyCap + chh / 2, cap, C_CAP, true, 1);
    T.label(g, lb[i], xc - lw / 2, ly, lw, lh, mx, withA(C_TEXT, hb[i] ? 0.45 : 1));
    if (hb[i] && hub.showHiddenNormal) P0.hidMark(xc + lw / 2, ly - 2, 9 * k);
  }
  const pyCap = ly + lh + 5 * k;
  T.draw(g, '押込', cx, pyCap + chh / 2, cap, C_CAP, true, 1);
  T.label(g, lb[2], cx - lw / 2, pyCap + chh + G, lw, lh, mx, withA(C_TEXT, hb[2] ? 0.45 : 1));
}
