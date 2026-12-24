// ファームとの通信内容の解釈 (PC 版 proto.h / Android 版 Proto.java の移植)
export const ROWS = 5, COLS = 8, MAX_LAYERS = 8;
export const ID0 = 0x47, ID1 = 0x42;
export const CMD_STATE = 1, CMD_CONFIG = 2, CMD_INFO = 3;
export const USB_VID = 0x3938, USB_PID = 0x3234;
export const VIEWER_PROTO = 2; // このページが読める取り決めの版
export const Reply = { OK: 'OK', LOCKED: 'LOCKED', UNSUPPORTED: 'UNSUPPORTED', BUSY: 'BUSY', BAD: 'BAD' };
export const PT_NONE = 0, PT_JOYSTICK = 1, PT_TRACKBALL = 2;
export const FLICK_POS_DIR = [0, 4, 1, 2, 3]; // 行キーの文字の位置 (0 中央 / 1 左 / 2 上 / 3 右 / 4 下) → 倒す方向 (0 なし / 1 上 / 2 右 / 3 下 / 4 左)

const u8 = (r, i) => r[i] & 0xFF;
export const le16 = (r, i) => (r[i] & 0xFF) | ((r[i + 1] & 0xFF) << 8);

export function classify(r, cmd) {
  if (u8(r, 0) === 0xFF) return Reply.UNSUPPORTED;
  if (u8(r, 0) !== ID0 || u8(r, 1) !== ID1 || u8(r, 2) !== cmd) return Reply.BAD;
  if (u8(r, 3) === 0) return Reply.BUSY; // 版が 0 = ファームが何も書いていない
  if (cmd === CMD_STATE && (u8(r, 4) & 0x80) !== 0) return Reply.LOCKED;
  return Reply.OK;
}

export function pointingOf(flags) {
  if (flags & 0x01) return PT_JOYSTICK;
  if (flags & 0x02) return PT_TRACKBALL;
  return PT_NONE;
}

/** 入力中の方向を方向ごとの印にする (bit0 上 / bit1 右 / bit2 下 / bit3 左) */
export function dirMask(version, d) {
  if (version >= 2) return d & 0x0F;
  return (d >= 1 && d <= 4) ? (1 << (d - 1)) : 0;
}

export function newState() {
  return { version: 0, pointing: 0, vialLocked: false, matrix: new Array(ROWS).fill(0), layerState: 0, defaultLayerState: 0,
    mods: 0, encCw: 0, encCcw: 0, tdIndex: 0, tdCount: 0, tdPressed: false, tdFinished: false,
    joyMode: 0, joyCal: 0, joyDir: 0, joyRawX: 0, joyRawY: 0, flickAlpha: false, flickKey: 0, flickDir: 0, flickTap: false, flickTog: 0, tbScroll: false, tbAmlEnabled: false, tbHaveBall: false, tbTotalX: 0, tbTotalY: 0 };
}

export function parseState(r) {
  const s = newState();
  s.version = u8(r, 3);
  s.pointing = pointingOf(u8(r, 4));
  s.vialLocked = (u8(r, 4) & 0x80) !== 0;
  if (s.vialLocked) return s;
  for (let i = 0; i < ROWS; i++) s.matrix[i] = u8(r, 5 + i);
  s.layerState = u8(r, 10);
  s.defaultLayerState = u8(r, 11);
  s.mods = u8(r, 12);
  s.encCw = u8(r, 13);
  s.encCcw = u8(r, 14);
  s.tdIndex = u8(r, 22);
  s.tdCount = u8(r, 23) & 0x3F;
  s.tdPressed = (u8(r, 23) & 0x40) !== 0;
  s.tdFinished = (u8(r, 23) & 0x80) !== 0;
  if (s.pointing === PT_JOYSTICK) {
    s.joyMode = u8(r, 16) & 0x0F;
    s.joyCal = u8(r, 16) >> 4;
    s.joyDir = u8(r, 17);
    s.joyRawX = le16(r, 18);
    s.joyRawY = le16(r, 20);
    // フリック入力 (情報の flick が立っているファームだけ。それ以外は 0 のまま)
    const f = u8(r, 15);
    s.flickAlpha = (f & 0x80) !== 0;   // 英字 (false = かな)
    s.flickDir = (f >> 4) & 0x07;      // 倒している方向 (0 なし / 1 上 / 2 右 / 3 下 / 4 左)
    s.flickKey = f & 0x0F;             // 押している行キー + 1 (0 = なし。User 0 が 1)
    s.flickTog = u8(r, 24);            // トグル入力: bit0-3 直前に出した行キー + 1 (0 = 次は新しい文字) / bit4-6 その文字の位置 (0 中央 / 1 左 / 2 上 / 3 右 / 4 下)
  } else if (s.pointing === PT_TRACKBALL) {
    const f = u8(r, 15);               // トグル入力だけ。bit4-6 は、いま出した文字の位置 (0 中央 / 1 左 / 2 上 / 3 右 / 4 下)
    s.flickAlpha = (f & 0x80) !== 0;
    s.flickDir = FLICK_POS_DIR[(f >> 4) & 0x07] || 0;
    s.flickKey = f & 0x0F;
    s.flickTap = true;                 // 倒していない (向きの三角を出さない)
    s.tbScroll = (u8(r, 16) & 1) !== 0;
    s.tbAmlEnabled = (u8(r, 16) & 2) !== 0;
    s.tbHaveBall = (u8(r, 16) & 4) !== 0;
    s.tbTotalX = le16(r, 18);
    s.tbTotalY = le16(r, 20);
  }
  return s;
}

export function newConfig() {
  return { valid: false, version: 0, pointing: 0, joyMode: 0, joySpeed: 0, dzDigital: 0, dzMouse: 0, dzAnalog: 0,
    diag: 0, diagTh: 25, calSaved: false, calSpanSaved: false, calResult: 0,
    centerX: 512, centerY: 512, spanXn: 1, spanXp: 1, spanYn: 1, spanYp: 1,
    cpi: 0, scrollDiv: 0, scrollSnap: 0, tbSaved: false, amlEnabled: false, amlLayer: 0, amlTimeout: 0 };
}

export function parseConfig(r) {
  const c = newConfig();
  c.valid = true;
  c.version = u8(r, 3);
  c.pointing = pointingOf(u8(r, 4));
  if (c.pointing === PT_JOYSTICK) {
    c.joyMode = u8(r, 5); c.joySpeed = u8(r, 6);
    c.dzDigital = u8(r, 7); c.dzMouse = u8(r, 8); c.dzAnalog = u8(r, 9);
    c.calSaved = (u8(r, 10) & 1) !== 0;
    c.calSpanSaved = (u8(r, 10) & 2) !== 0;
    c.calResult = u8(r, 10) >> 4;
    c.centerX = le16(r, 11); c.centerY = le16(r, 13);
    c.spanXn = le16(r, 15); c.spanXp = le16(r, 17); c.spanYn = le16(r, 19); c.spanYp = le16(r, 21);
    if (c.version >= 2) { c.diag = u8(r, 23); c.diagTh = u8(r, 24); }
  } else if (c.pointing === PT_TRACKBALL) {
    c.cpi = u8(r, 5); c.scrollDiv = u8(r, 6); c.scrollSnap = u8(r, 7);
    c.tbSaved = (u8(r, 8) & 1) !== 0;
    c.amlEnabled = u8(r, 9) !== 0;
    c.amlLayer = u8(r, 10);
    c.amlTimeout = le16(r, 11);
  }
  return c;
}

export function newInfo() {
  return { valid: false, version: 0, pointing: 0, mcu: 0xFF, oled: false, tapDance: false, oneShot: false, aml: false, flick: false, flickTog: false,
    year: 0, month: 0, day: 0, hour: 0, minute: 0,
    speedMin: 1, speedMax: 50, speedStep: 5, speedDefault: 15,
    dzMin: [6, 4, 2], dzMax: [90, 90, 90], dzDefault: [54, 24, 12], dzStep: 2,
    diagThMin: 10, diagThMax: 50, diagThDefault: 25, diagThStep: 1,
    cpiDefault: 5, cpiMax: 35, sdivDefault: 4, sdivMax: 7,
    amlMin: 100, amlMax: 1000, amlDefault: 650, amlStep: 50, amlDistance: 3 };
}

export function parseInfo(r) {
  const i = newInfo();
  i.valid = true;
  i.version = u8(r, 3);
  i.pointing = pointingOf(u8(r, 4));
  i.mcu = u8(r, 5);
  i.oled = (u8(r, 6) & 1) !== 0;
  i.tapDance = (u8(r, 6) & 2) !== 0;
  i.oneShot = (u8(r, 6) & 4) !== 0;
  i.aml = (u8(r, 6) & 8) !== 0;
  i.flick = (u8(r, 6) & 0x10) !== 0; // フリック入力に対応したファーム (状態の [15] を返す)
  i.flickTog = (u8(r, 6) & 0x20) !== 0; // トグル入力のキー (QK_KB_31) があるファーム。Vial 版の行キーは、これがあれば 0x7E20 から、なければ 0x7E1F から
  i.year = u8(r, 7); i.month = u8(r, 8); i.day = u8(r, 9); i.hour = u8(r, 10); i.minute = u8(r, 11);
  if (i.pointing === PT_JOYSTICK) {
    i.speedMin = u8(r, 12); i.speedMax = u8(r, 13); i.speedStep = u8(r, 14); i.speedDefault = u8(r, 15);
    for (let k = 0; k < 3; k++) {
      i.dzMin[k] = u8(r, 16 + k * 3); i.dzMax[k] = u8(r, 17 + k * 3); i.dzDefault[k] = u8(r, 18 + k * 3);
    }
    i.dzStep = u8(r, 25);
    if (i.version >= 2) { i.diagThMin = u8(r, 26); i.diagThMax = u8(r, 27); i.diagThDefault = u8(r, 28); i.diagThStep = u8(r, 29); }
  } else if (i.pointing === PT_TRACKBALL) {
    i.cpiDefault = u8(r, 12); i.cpiMax = u8(r, 13); i.sdivDefault = u8(r, 14); i.sdivMax = u8(r, 15);
    i.amlMin = le16(r, 16); i.amlMax = le16(r, 18); i.amlDefault = le16(r, 20);
    i.amlStep = u8(r, 22); i.amlDistance = u8(r, 23);
  }
  return i;
}

/** スティックの倒し量 (-1.0〜1.0 付近)。ファームの joy_norm_axis() と同じ計算 */
export function joyNorm(raw, center, spanNeg, spanPos) {
  const delta = raw - center;
  let span = delta < 0 ? spanNeg : spanPos;
  if (span === 0) span = 1;
  const v = delta / span;
  return v < -2 ? -2 : (v > 2 ? 2 : v);
}

/** 今いちばん上で有効なレイヤー番号 */
export function highestLayer(layerState, defaultLayerState) {
  const layers = layerState | (defaultLayerState !== 0 ? defaultLayerState : 1);
  for (let l = 7; l >= 0; l--) if (layers & (1 << l)) return l;
  return 0;
}
