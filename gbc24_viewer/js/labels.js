// キーコード → キーの上に書く文字 (PC 版 labels.cpp / Android 版 Labels.java の移植。仕様書「表示の規則」)
import { CODE, LABEL, QMK } from './keynames.js';
import { ARR } from './geom.js';
import { FLICK_POS_DIR } from './proto.js';

export const NORMAL = 0, NONE = 1, TRANS = 2;

/** キーの上の文字。top = 上に小さく (修飾キー)、main = 大きく、sub = 下に小さく。
 *  line = main を 1 行で書くときの名前 (キーの上では 2 行に分ける・「L1」と縮めるものだけ。空なら main をつなげる) */
export function newLbl() { return { top: [], main: [], sub: [], line: '', kind: NORMAL, td: false, alias: false, flick: null, flickSel: -1, flickDir: 0 }; }
export function copyLbl(l) { return { top: [...l.top], main: [...l.main], sub: [...l.sub], line: l.line, kind: l.kind, td: l.td, alias: l.alias, flick: l.flick, flickSel: l.flickSel, flickDir: l.flickDir }; }

/** 記号キーを JIS の刻印で出す */
export const opts = { jis: false };

const JP = [
  [0x00A5, '電源', 'PWR'], [0x00A6, 'スリープ', 'SLEP'], [0x00A7, '復帰', 'WAKE'],
  [0x00A8, '消音', 'Mute'], [0x00A9, '音量＋', 'Vol+'], [0x00AA, '音量－', 'Vol-'],
  [0x00AB, '次の曲', 'Next'], [0x00AC, '前の曲', 'Prev'], [0x00AD, '停止', 'Stop'], [0x00AE, '再生', 'Play'],
  [0x00AF, 'メディア', 'MSEL'], [0x00B0, '取り出し', 'Eject'], [0x00B1, 'メール', 'Mail'], [0x00B2, '電卓', 'Calc'],
  [0x00B3, 'PC', 'MyComp'], [0x00B4, '検索', 'WSCH'], [0x00B5, 'ホーム', 'WHOM'], [0x00B6, '戻る', 'WBAK'],
  [0x00B7, '進む', 'WFWD'], [0x00B8, '中止', 'WSTP'], [0x00B9, '再読込', 'WREF'], [0x00BA, 'お気に入り', 'WFAV'],
  [0x00BB, '早送り', 'MFFD'], [0x00BC, '巻き戻し', 'MRWD'], [0x00BD, '明るく', 'Bri+'], [0x00BE, '暗く', 'Bri-'],
  [0x00CD, 'マウス↑', 'MS_UP'], [0x00CE, 'マウス↓', 'MS_DOWN'], [0x00CF, 'マウス←', 'MS_LEFT'], [0x00D0, 'マウス→', 'MS_RGHT'],
  [0x00D1, '左クリック', 'BTN1'], [0x00D2, '右クリック', 'BTN2'], [0x00D3, '中クリック', 'BTN3'],
  [0x00D4, 'ボタン4', 'BTN4'], [0x00D5, 'ボタン5', 'BTN5'], [0x00D6, 'ボタン6', 'BTN6'], [0x00D7, 'ボタン7', 'BTN7'], [0x00D8, 'ボタン8', 'BTN8'],
  [0x00D9, 'ホイール↑', 'WH_U'], [0x00DA, 'ホイール↓', 'WH_D'], [0x00DB, 'ホイール←', 'WH_L'], [0x00DC, 'ホイール→', 'WH_R'],
  [0x00DD, '加速 0', 'ACL0'], [0x00DE, '加速 1', 'ACL1'], [0x00DF, '加速 2', 'ACL2'],
  [0x7C00, '書き込み\nモード', 'Boot'], [0x7C01, '再起動', 'Reboot'], [0x7C03, '設定の消去', 'EEClr'],
];

/** GBC24 独自のキー (QK_KB_0〜31)。「\n」はキーの上で 2 行に分ける所 (「 \n」は 1 行で書くときに空白を残す) */
const CUSTOM = [
  ['ボール\n初期化', 'Ball Rst'], ['設定保存', 'Ball Save'], ['CPI +100', 'CPI+100'], ['CPI -100', 'CPI-100'],
  ['CPI +1000', 'CPI+1k'], ['CPI -1000', 'CPI-1k'], ['スクロール\n切替', 'Scrl TO'], ['押す間\nスクロール', 'Scrl MO'],
  ['スクロール\n遅く', 'Scrl Div+'], ['スクロール\n速く', 'Scrl Div-'], ['自動マウス\n切替', 'AML TO'], ['自動マウス \n+50', 'AML+50'],
  ['自動マウス \n-50', 'AML-50'], ['スナップ縦', 'Snap Vert'], ['スナップ横', 'Snap Horz'], ['スナップ\nなし', 'Snap Free'],
  ['スティック \nデジタル', 'Joy Digi'], ['スティック \nマウス', 'Joy Mous'], ['スティック \nアナログ', 'Joy Anlg'], ['マウス\n速度＋', 'Joy Spd+'],
  ['マウス\n速度－', 'Joy Spd-'], ['デッド\nゾーン＋', 'Joy DZ+'], ['デッド\nゾーン－', 'Joy DZ-'], ['デッドゾーン\n初期化', 'Joy DZRst'],
  ['設定を表示', 'Config Show'], ['キャリブ\nレーション', 'Joy Calib'], ['斜め入力\n切替', 'Joy Diag'], ['斜め\nしきい値＋', 'Joy T+'],
  ['斜め\nしきい値－', 'Joy T-'], ['斜めしきい値\n初期化', 'Joy TRst'], ['かな⇔英字', 'Flick あa'],
  ['トグル入力\n切替', 'Flick Tog'],
];

// ---- フリック入力 (行キーは User 0〜11。ファームの flick_sym・flick_out と同じ並び)
export const FLICK_FIRST = 0x7E40, FLICK_FIRST_VIAL = 0x7E20, FLICK_FIRST_VIAL_OLD = 0x7E1F, FLICK_COUNT = 12, FLICK_MARK = 9;
const FLICK_ROW = [
  ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', '゛゜小', 'わ', '、。?!'],
  ['@-_/', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ', 'a⇔A', '\'":;', '.,?!'],
];
// 倒さない / 左 / 上 / 右 / 下 の順。'' はその方向に何もない
const FLICK_CHAR = [
  [['あ', 'い', 'う', 'え', 'お'], ['か', 'き', 'く', 'け', 'こ'], ['さ', 'し', 'す', 'せ', 'そ'], ['た', 'ち', 'つ', 'て', 'と'],
    ['な', 'に', 'ぬ', 'ね', 'の'], ['は', 'ひ', 'ふ', 'へ', 'ほ'], ['ま', 'み', 'む', 'め', 'も'], ['や', '（', 'ゆ', '）', 'よ'],
    ['ら', 'り', 'る', 'れ', 'ろ'], null, ['わ', 'を', 'ん', 'ー', '〜'], ['、', '。', '？', '！', '…']],
  [['@', '-', '_', '/', '1'], ['A', 'B', 'C', '', '2'], ['D', 'E', 'F', '', '3'], ['G', 'H', 'I', '', '4'],
    ['J', 'K', 'L', '', '5'], ['M', 'N', 'O', '', '6'], ['P', 'Q', 'R', 'S', '7'], ['T', 'U', 'V', '', '8'],
    ['W', 'X', 'Y', 'Z', '9'], null, ['\'', '"', ':', ';', '0'], ['.', ',', '?', '!', '']],
];

/** フリック入力の行キーの名前 (i = 0〜11、alpha = 英字か) */
export function flickRowName(i, alpha) { return FLICK_ROW[alpha ? 1 : 0][i]; }

export const FLICK_NOSEL = 5;

/** フリック入力の行キーに書く形。倒さない・左・上・右・下の 5 文字を flick に入れる (キーの中央と四方に書く)。英字は大文字で書く。
 *  押している間 (dir = 0 倒していない / 1 上 / 2 右 / 3 下 / 4 左) は、いま選んでいる文字が何番目かを flickSel に入れ (その文字だけを大きく濃く書く)、
 *  倒している方向を flickDir に入れる (その側に三角を描く)。文字がない方向に倒しているときは FLICK_NOSEL (どれも大きくしない。三角も出さない)。
 *  トグル入力で選んでいるとき (tap) は、倒していないので flickDir は 0 のまま (三角を出さない)。
 *  押していない間 (dir = -1) は、flickSel は -1 */
export function flickLabel(i, alpha, dir, tap = false) {
  const l = newLbl();
  const row = flickRowName(i, alpha);
  const chars = FLICK_CHAR[alpha ? 1 : 0][i];
  if (!chars) { one(l, row, null); return l; }                 // ゛゜小 / a⇔A
  const n = dir > 0 ? (dir & 3) + 1 : 0;                       // ファームと同じ並べ替え (上 2 / 右 3 / 下 4 / 左 1)
  one(l, chars[n] || chars[0], null);
  l.flick = chars;
  if (dir >= 0) {
    l.flickSel = chars[n] ? n : FLICK_NOSEL;
    l.flickDir = chars[n] && !tap ? dir : 0;
  }
  return l;
}

/** 押している行キー i で、いま選んでいる文字 ({dir, tap}。tap = トグル入力で選んでいる)。
 *  トラックボール構成は、押した時点で出した文字がそのまま入っている。ジョイスティック構成のトグル入力は離したときに文字を出すので、
 *  同じ行キーを続けて押している間は「直前に出した文字の次」(文字のない位置と、や行の（ ）は飛ばす。ファームの flick_send と同じ) */
export function flickPick(st, i) {
  if (st.flickTap || st.flickDir || st.flickKey !== i + 1 || (st.flickTog & 0x0F) !== i + 1) return { dir: st.flickDir, tap: st.flickTap };
  const chars = FLICK_CHAR[st.flickAlpha ? 1 : 0][i];
  let d = (st.flickTog >> 4) & 0x07;
  do { d = d >= 4 ? 0 : d + 1; } while (d && (!chars[d] || (i === 7 && !st.flickAlpha && (d & 1))));
  return { dir: FLICK_POS_DIR[d], tap: true };
}

const jpMap = new Map(JP.map((e) => [e[0], e]));
const nameIdx = new Map();
CODE.forEach((c, i) => { if (!nameIdx.has(c)) nameIdx.set(c, i); });
const findJp = (kc) => jpMap.get(kc) || null;
const findName = (kc) => (nameIdx.has(kc) ? nameIdx.get(kc) : -1);

function jisName(kc) {
  switch (kc) {
    case 0x2E: return '^';
    case 0x2F: return '@';
    case 0x30: return '[';
    case 0x31: return ']';
    case 0x32: return ']';
    case 0x34: return ':';
    case 0x35: return '半角/全角';
    case 0x87: return '\\';
    case 0x88: return 'かな';
    case 0x89: return '¥';
    case 0x8A: return '変換';
    case 0x8B: return '無変換';
    default: return null;
  }
}

export const hex4 = (kc) => (kc & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');

/** 1 行の短い名前 */
export function basicName(kc) {
  if (opts.jis) { const j = jisName(kc); if (j != null) return j; }
  const j = findJp(kc);
  if (j) return j[1];
  const i = findName(kc);
  if (i >= 0) return LABEL[i];
  return hex4(kc);
}

const MODN = ['Ctrl', 'Shift', 'Alt', 'GUI'];

/** 5 ビットの修飾 (bit4 = 右側) を「Ctrl+Shift」の形に */
export function modWords(m5, sep) {
  let s = '';
  const right = (m5 & 0x10) !== 0;
  for (let i = 0; i < 4; i++)
    if (m5 & (1 << i)) {
      if (s.length) s += sep;
      if (right) s += '右';
      s += MODN[i];
    }
  return s;
}

function joinPlusMods(m5) {
  let s = '';
  for (let i = 0; i < 4; i++)
    if (m5 & (1 << i)) {
      if (s.length) s += '+';
      s += ((m5 & 0x10) ? '右' : '') + MODN[i];
    }
  return s;
}

/** 1 行で表す名前 (タップダンスの札などに使う) */
export function keyText(kc) {
  if (kc === 0x0000) return 'なし';
  if (kc === 0x0001) return '透過';
  if (kc <= 0x00FF) return basicName(kc);
  if (kc <= 0x1FFF) return modWords((kc >> 8) & 0x1F, '+') + '+' + basicName(kc & 0xFF);
  const l = keyLabel(kc, null);
  let s = '';
  for (const t of l.top) s += t + '+';
  return s + lineText(l);
}

/** main を 1 行で書く (「レイヤー1」「自動マウス +50」) */
export function lineText(l) { return l.line || l.main.join(''); }

/** キーの上に大きく書く名前 (「L1」、「自動マウス」「+50」)。修飾キー＋キーは 1 行 */
export function nameLines(kc) {
  const l = keyLabel(kc, null);
  return l.kind !== NORMAL || l.top.length ? [keyText(kc)] : l.main;
}

function one(l, m, sub) {
  l.main = m.split('\n');
  l.line = l.main.length > 1 ? l.main.join('') : '';
  l.main = l.main.map((t) => t.trimEnd());
  if (sub != null && sub !== '') l.sub = [sub];
}

/** レイヤーのキー: キーの上は「L1」、1 行で書くときは「レイヤー1」 */
function layer(l, n, sub) { one(l, 'L' + n, sub); l.line = 'レイヤー' + n; }

/** キーの上に書く形 */
export function keyLabel(kc, td) {
  const l = newLbl();
  if (kc === 0x0000) { l.kind = NONE; one(l, 'なし', null); return l; }
  if (kc === 0x0001) { l.kind = TRANS; return l; }
  if (kc <= 0x00FF) {
    const j = findJp(kc);
    if (j) one(l, j[1], j[2]); else one(l, basicName(kc), null);
    return l;
  }
  if (kc <= 0x1FFF) {
    l.top.push(joinPlusMods((kc >> 8) & 0x1F));
    l.main.push(basicName(kc & 0xFF));
    return l;
  }
  if (kc <= 0x3FFF) { // Mod-Tap
    if ((kc & 0xFF) === 0) one(l, modWords((kc >> 8) & 0x1F, '+'), '長押し');
    else one(l, basicName(kc & 0xFF), '長押し ' + modWords((kc >> 8) & 0x1F, '+'));
    return l;
  }
  if (kc <= 0x4FFF) { // Layer-Tap
    if ((kc & 0xFF) === 0) layer(l, (kc >> 8) & 0xF, '長押しの間');
    else one(l, basicName(kc & 0xFF), '長押し L' + ((kc >> 8) & 0xF));
    return l;
  }
  if (kc >= 0x5000 && kc <= 0x51FF) { layer(l, (kc >> 5) & 0xF, '押す間＋' + modWords(kc & 0x1F, '+')); return l; }
  if (kc >= 0x5200 && kc <= 0x521F) { layer(l, kc & 0x1F, 'へ移動'); return l; }
  if (kc >= 0x5220 && kc <= 0x523F) { layer(l, kc & 0x1F, '押す間'); return l; }
  if (kc >= 0x5240 && kc <= 0x525F) { layer(l, kc & 0x1F, '既定レイヤー'); return l; }
  if (kc >= 0x5260 && kc <= 0x527F) { layer(l, kc & 0x1F, '切替'); return l; }
  if (kc >= 0x5280 && kc <= 0x529F) { layer(l, kc & 0x1F, '次の 1 回'); return l; }
  if (kc >= 0x52A0 && kc <= 0x52BF) { one(l, modWords(kc & 0x1F, '+'), '次の 1 回'); return l; }
  if (kc >= 0x52C0 && kc <= 0x52DF) { layer(l, kc & 0x1F, 'タップで切替'); return l; }
  if (kc >= 0x5700 && kc <= 0x57FF) { // タップダンス
    l.td = true;
    if (td && td.valid && td.act[0] !== 0) {
      l.main = nameLines(td.act[0]);
      l.line = keyText(td.act[0]);
      const h = td.act[1]; // 下に小さく: 「L1」「Shift」のように短い名前で
      if (h !== 0) l.sub.push(h >= 0x5000 && h <= 0x529F ? keyLabel(h, null).main[0] : keyText(h));
    } else one(l, 'TD ' + (kc & 0xFF), null);
    return l;
  }
  if (kc >= 0x7700 && kc <= 0x777F) { one(l, 'M' + (kc & 0x7F), 'マクロ'); return l; }
  if (kc >= 0x7C00 && kc <= 0x7DFF) {
    const j = findJp(kc);
    if (j) one(l, j[1], j[2]); else one(l, basicName(kc), null);
    return l;
  }
  if (kc >= 0x7E00 && kc <= 0x7E3F) {
    const i = kc - 0x7E00;
    if (i < CUSTOM.length) one(l, CUSTOM[i][0], CUSTOM[i][1]); else one(l, 'KB ' + i, null);
    return l;
  }
  if (kc >= 0x7E40 && kc <= 0x7FFF) { one(l, 'User ' + (kc - 0x7E40), null); return l; }
  const i = findName(kc);
  if (i >= 0) { one(l, LABEL[i], null); return l; }
  one(l, hex4(kc), null);
  return l;
}

function modMask(m) {
  const n = ['CTL', 'SFT', 'ALT', 'GUI'];
  let s = '';
  for (let i = 0; i < 4; i++)
    if (m & (1 << i)) {
      if (s.length) s += ' | ';
      s += 'MOD_' + ((m & 0x10) ? 'R' : 'L') + n[i];
    }
  return s;
}

/** QMK の名前 (KC_Z など)。表にないときは空 */
export function qmkName(kc) {
  const idx = findName(kc);
  if (idx >= 0 && QMK[idx]) {
    let q = QMK[idx];
    if (kc < 0x0100 && !q.startsWith('KC_')) q = 'KC_' + q;
    else if (kc >= 0x7000 && !q.startsWith('QK_')) q = 'QK_' + q;
    return q;
  }
  if (kc >= 0x7700 && kc <= 0x777F) return 'QK_MACRO_' + (kc - 0x7700);
  if (kc >= 0x5700 && kc <= 0x57FF) return 'TD(' + (kc & 0xFF) + ')';
  if (kc >= 0x5220 && kc <= 0x523F) return 'MO(' + (kc & 0x1F) + ')';
  if (kc >= 0x5260 && kc <= 0x527F) return 'TG(' + (kc & 0x1F) + ')';
  if (kc >= 0x5200 && kc <= 0x521F) return 'TO(' + (kc & 0x1F) + ')';
  if (kc >= 0x5240 && kc <= 0x525F) return 'DF(' + (kc & 0x1F) + ')';
  if (kc >= 0x5280 && kc <= 0x529F) return 'OSL(' + (kc & 0x1F) + ')';
  if (kc >= 0x52C0 && kc <= 0x52DF) return 'TT(' + (kc & 0x1F) + ')';
  if (kc >= 0x52A0 && kc <= 0x52BF) { const m = kc & 0x1F; return (m & 0xF) ? 'OSM(' + modMask(m) + ')' : ''; }
  if (kc >= 0x4000 && kc <= 0x4FFF) {
    const base = qmkName(kc & 0xFF);
    return base === '' ? '' : 'LT(' + ((kc >> 8) & 0xF) + ', ' + base + ')';
  }
  if (kc >= 0x2000 && kc <= 0x3FFF) {
    const base = qmkName(kc & 0xFF);
    const m = (kc >> 8) & 0x1F;
    if (base === '' || (m & 0xF) === 0) return '';
    const n = ['CTL', 'SFT', 'ALT', 'GUI'];
    let cnt = 0, oneI = 0;
    for (let i = 0; i < 4; i++) if (m & (1 << i)) { cnt++; oneI = i; }
    if (cnt === 1) return ((m & 0x10) ? 'R' : 'L') + n[oneI] + '_T(' + base + ')';
    return 'MT(' + modMask(m) + ', ' + base + ')';
  }
  if (kc >= 0x7E00 && kc <= 0x7E3F) return 'QK_KB_' + (kc - 0x7E00);
  if (kc >= 0x7E40 && kc <= 0x7FFF) return 'QK_USER_' + (kc - 0x7E40);
  if (kc >= 0x0100 && kc <= 0x1FFF) {
    const base = qmkName(kc & 0xFF);
    if (base === '') return '';
    const l4 = ['LCTL', 'LSFT', 'LALT', 'LGUI'], r4 = ['RCTL', 'RSFT', 'RALT', 'RGUI'];
    const m = (kc >> 8) & 0x1F;
    let s = base;
    for (let i = 3; i >= 0; i--) if (m & (1 << i)) s = ((m & 0x10) ? r4[i] : l4[i]) + '(' + s + ')';
    return s;
  }
  return '';
}

/** 位置の言葉 (例「1 段目・左から 3 番目」) */
export function posText(r, c) {
  if (r === 4 && c === 0) return '親指 Del';
  if (r === 4 && c === 1) return '親指 F';
  if (r === 4 && c === 2) return 'ダイヤル 押込';
  if (r === 4 && c === 3) return 'スティック 押込';
  const dirs = ['スティック ↑', 'スティック →', 'スティック ↓', 'スティック ←'];
  const a = ARR[0];
  for (let i = 0; i < 4; i++) if (a.cross[i].r === r && a.cross[i].c === c) return dirs[i];
  const ys = [];
  let myY = -1, myX = 0;
  for (const k of a.keys) {
    if (k.r >= 4) continue;
    if (!ys.some((y) => Math.abs(y - k.y) < 0.3)) ys.push(k.y);
    if (k.r === r && k.c === c) { myY = k.y; myX = k.x; }
  }
  if (myY < 0) return (r + 1) + ' 段目・' + (c + 1) + ' 番目';
  let row = 1, col = 1;
  for (const y of ys) if (y < myY - 0.3) row++;
  for (const k of a.keys) if (k.r < 4 && Math.abs(k.y - myY) < 0.3 && k.x < myX - 0.01) col++;
  return row + ' 段目・左から ' + col + ' 番目';
}
