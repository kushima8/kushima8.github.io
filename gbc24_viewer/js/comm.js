// 通信の流れ (PC 版 comm.cpp の worker / Android 版 Worker.java の移植。スレッドの代わりに async で回す)
import * as P from './proto.js';
import { ROWS, COLS, MAX_LAYERS } from './proto.js';
import { Link, MAX_TD, newModel } from './model.js';
import { HidLink, findGranted, findAllGranted, hidSupported } from './hid.js';
import { sleep } from './ticker.js';
import { hub } from './hub.js';

const now = () => performance.now();
const link = new HidLink();
let kickRes = null;
let kickP = new Promise((r) => { kickRes = r; });

/** 抜き差しや設定の変化があったとき: 待っているのをやめてすぐ見直す */
export function kick() { const r = kickRes; kickP = new Promise((x) => { kickRes = x; }); r(); }

/** 待つ (kick で早く起きる) */
async function waitMs(ms) {
  const end = now() + ms;
  while (!hub.demo) {
    const left = end - now();
    if (left <= 0) break;
    await Promise.race([sleep(Math.min(left, 50)), kickP]);
  }
}

const bump = () => { hub.model.seq++; };
function setLink(l) { if (hub.model.link !== l) { hub.model.link = l; bump(); hub.notifyChanged(); } }

function q(...v) { const b = new Uint8Array(32); v.forEach((x, i) => { b[i] = x & 0xFF; }); return b; }

// ============================================================ やり取り

async function xfer(req, accept) {
  if (!(await link.write(req))) return null;
  for (let tries = 0; tries < 4; tries++) {
    const r = await link.read(250);
    if (r === -1) return null;
    if (r && accept(r)) return r;
  }
  return null;
}

/** { reply, resp } */
async function viewerCmd(cmd) {
  const r = await xfer(q(P.ID0, P.ID1, cmd), (x) => P.classify(x, cmd) !== P.Reply.BAD);
  if (!r) return { reply: P.Reply.BAD, resp: null };
  return { reply: P.classify(r, cmd), resp: r };
}

async function viaCmd(req) {
  const id = req[0];
  const r = await xfer(req, (x) => x[0] === id || x[0] === 0xFF);
  return r && r[0] === id ? r : null;
}

async function vialCmd(sub, a = 0, b = 0) {
  link.drain();
  return xfer(q(0xFE, sub, a, b), () => true);
}

/** キーマップ・ダイヤル・タップダンス・マクロを読む */
async function readKeymap(isVial, viaVersion, between) {
  let resp = await viaCmd(q(0x11));
  if (!resp) return false;
  const layers = Math.min(resp[1], MAX_LAYERS);
  if (layers <= 0) return false;
  const raw = new Uint8Array(layers * ROWS * COLS * 2);
  for (let off = 0; off < raw.length;) {
    const n = Math.min(28, raw.length - off);
    resp = await viaCmd(q(0x12, off >> 8, off & 0xFF, n));
    if (!resp) return false;
    raw.set(resp.subarray(4, 4 + n), off);
    off += n;
    if (!(await between())) return false;
  }
  const enc = Array.from({ length: MAX_LAYERS }, () => [0, 0]);
  for (let l = 0; l < layers; l++) {
    if (isVial) {
      resp = await vialCmd(0x03, l, 0);
      if (!resp) return false;
      enc[l][0] = (resp[0] << 8) | resp[1];
      enc[l][1] = (resp[2] << 8) | resp[3];
      if (!(await between())) return false;
    } else if (viaVersion >= 10) {
      for (let cw = 0; cw < 2; cw++) {
        resp = await viaCmd(q(0x14, l, 0, cw));
        if (!resp) return false;
        enc[l][cw] = (resp[4] << 8) | resp[5];
      }
    }
  }
  let tdN = 0;
  const td = Array.from({ length: MAX_TD }, () => [0, 0, 0, 0, 0]);
  if (isVial && (resp = await vialCmd(0x0D, 0x00, 0))) {
    tdN = Math.min(resp[0], MAX_TD);
    for (let i = 0; i < tdN; i++) {
      resp = await vialCmd(0x0D, 0x01, i);
      if (!resp) return false;
      if (resp[0] === 0) for (let k = 0; k < 5; k++) td[i][k] = P.le16(resp, 1 + k * 2);
      if (!(await between())) return false;
    }
  }
  let macroN = 0;
  const mac = [];
  if ((resp = await viaCmd(q(0x0C)))) macroN = resp[1];
  if (macroN > 0 && (resp = await viaCmd(q(0x0D)))) {
    const size = Math.min((resp[1] << 8) | resp[2], 2048);
    let zeros = 0;
    for (let off = 0; off < size && zeros < macroN;) {
      const n = Math.min(28, size - off);
      resp = await viaCmd(q(0x0E, off >> 8, off & 0xFF, n));
      if (!resp) break;
      for (let i = 0; i < n; i++) { mac.push(resp[4 + i]); if (resp[4 + i] === 0) zeros++; }
      off += n;
      if (!(await between())) return false;
    }
  }
  const m = hub.model;
  m.macroCount = macroN;
  m.macroLen = Math.min(mac.length, m.macroBuf.length);
  m.macroBuf.fill(0);
  m.macroBuf.set(mac.slice(0, m.macroLen));
  m.layerCount = layers;
  for (let l = 0; l < layers; l++)
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const p = ((l * ROWS + r) * COLS + c) * 2;
        m.keymap[l][r][c] = (raw[p] << 8) | raw[p + 1];
      }
  m.enc = enc;
  m.tdCount = tdN;
  m.td = td;
  m.keymapValid = true;
  m.keymapGen++;
  bump();
  hub.notifyChanged();
  return true;
}

// ============================================================ 押した回数 (今は数えるだけ)

const prevMat = new Array(ROWS).fill(0);
let prevDir = 0;
const DIRBIT = [-1, 1 * 8 + 7, 2 * 8 + 6, 3 * 8 + 4, 2 * 8 + 5];

function countPresses(s, dCw, dCcw) {
  for (let r = 0; r < ROWS; r++) {
    const up = s.matrix[r] & ~prevMat[r];
    for (let c = 0; c < COLS; c++) if (up & (1 << c)) hub.press[r * 8 + c]++;
    prevMat[r] = s.matrix[r];
  }
  const d = s.pointing === P.PT_JOYSTICK ? P.dirMask(s.version, s.joyDir) : 0;
  if (s.pointing === P.PT_JOYSTICK && s.joyMode === 0)
    for (let b = 0; b < 4; b++) if ((d & ~prevDir) & (1 << b)) hub.press[DIRBIT[b + 1]]++;
  prevDir = d;
  if (dCcw > 0) hub.press[40] += dCcw;
  if (dCw > 0) hub.press[41] += dCw;
}

// ============================================================ 状態を読む

const s16 = (v) => ((v & 0xFFFF) << 16) >> 16;

class Poller {
  constructor() {
    this.first = true;
    this.lastCw = 0; this.lastCcw = 0; this.lastTx = 0; this.lastTy = 0;
    this.tRate = now(); this.nRate = 0;
    this.prev = new Uint8Array(32);
    this.lastActive = now(); // 最後に入力があった時刻
  }

  /** 入力があったか: キー・レイヤー・修飾・ダイヤル・タップダンス・方向が変わった、トラックボールが動いた、スティックを少し以上動かした */
  active(a, b) {
    for (let i = 4; i <= 17; i++) if (a[i] !== b[i]) return true;
    if (a[22] !== b[22] || a[23] !== b[23]) return true;
    const pt = P.pointingOf(b[4]);
    if (pt === P.PT_TRACKBALL) { for (let i = 18; i <= 21; i++) if (a[i] !== b[i]) return true; }
    else if (pt === P.PT_JOYSTICK) {
      if (Math.abs(P.le16(a, 18) - P.le16(b, 18)) > 8 || Math.abs(P.le16(a, 20) - P.le16(b, 20)) > 8) return true;
    }
    return false;
  }

  async poll() {
    const { reply: r, resp } = await viewerCmd(P.CMD_STATE);
    if (r !== P.Reply.OK && r !== P.Reply.LOCKED) return r;
    const s = P.parseState(resp);
    const t = now();
    let changed = this.prev.some((v, i) => v !== resp[i]);
    if (this.active(this.prev, resp)) this.lastActive = t;
    this.prev = resp.slice();
    const m = hub.model;
    if (r === P.Reply.LOCKED) {
      if (m.link !== Link.LOCKED) changed = true;
      m.link = Link.LOCKED;
      m.st = s;
      this.first = true;
    } else {
      if (this.first) { this.lastCw = s.encCw; this.lastCcw = s.encCcw; this.lastTx = s.tbTotalX; this.lastTy = s.tbTotalY; this.first = false; }
      const dCw = (s.encCw - this.lastCw) & 0xFF, dCcw = (s.encCcw - this.lastCcw) & 0xFF;
      countPresses(s, dCw, dCcw);
      m.encCwTotal += dCw;
      m.encCcwTotal += dCcw;
      m.tbX += s16(s.tbTotalX - this.lastTx);
      m.tbY += s16(s.tbTotalY - this.lastTy);
      this.lastCw = s.encCw; this.lastCcw = s.encCcw; this.lastTx = s.tbTotalX; this.lastTy = s.tbTotalY;
      hub.addLatch(s.matrix, P.dirMask(s.version, s.joyDir) << 1);
      m.st = s;
      if (m.link !== Link.OK) changed = true;
      m.link = Link.OK;
    }
    if (changed) bump();
    this.nRate++;
    if (t - this.tRate >= 1000) { m.pollHz = this.nRate * 1000 / (t - this.tRate); this.nRate = 0; this.tRate = t; }
    if (changed) hub.notifyChanged();
    return r;
  }
}

/** 対応していないファームや新しすぎるファーム: 抜き差しされるか、別の GBC24 を選ばれるまで待つ */
async function waitWhile(l) {
  setLink(l);
  while (!hub.demo && !hub.manualOff && !hub.reqReopen) {
    await waitMs(1000);
    if (!(await viaCmd(q(0x01)))) break;
  }
  await link.close();
}

// ============================================================ デモ表示 (機器なしで見た目を確かめる)

const demoT0 = now();
let tPresent = -1e9;

function setPresent(on) {
  if (hub.devicePresent === on) return;
  hub.devicePresent = on;
  hub.notifyChanged();
}

function demoStep() {
  const base = [
    [0x011D, 0x031D, 0x05, 0x08, 0x0A, 0x0C, 0x0F, 0x29], [0x0116, 0x0106, 0x0119, 0x10, 0x1B, 0x28, 0, 0x52],
    [0x0819, 0x0219, 0x011A, 0x08, 0, 0x50, 0x4F, 0x2C], [0x1A, 0x19, 0xE1, 0xE0, 0x51, 0, 0, 0],
    [0x4C, 0x09, 0x0127, 0x29, 0, 0, 0, 0]];
  const t = (now() - demoT0) / 1000;
  const tb = hub.demoTrackball;
  const old = hub.model;
  const m = newModel();
  m.link = Link.DEMO;
  m.isVial = false;
  m.layerCount = 4;
  m.keymapValid = true;
  for (let l = 0; l < 4; l++) {
    for (let r = 0; r < ROWS; r++) m.keymap[l][r] = [...base[r]];
    m.enc[l][0] = 0x2F; m.enc[l][1] = 0x30;
  }
  m.keymap[0][0][4] = 0x5221;
  m.keymap[0][1][4] = 0x421B;
  m.keymap[0][0][3] = 0x2204;
  m.keymap[0][1][3] = 0x00A9;
  m.keymap[0][3][1] = 0x7700;
  m.keymap[0][0][6] = 0x52A1;
  m.keymap[0][1][6] = 0x0000;
  m.keymap[0][3][2] = tb ? 0x7E06 : 0x7E11;
  m.keymap[1][0][0] = 0x0001;
  m.keymap[1][0][1] = 0x003A;
  const s = m.st;
  s.version = 2;
  s.pointing = tb ? P.PT_TRACKBALL : P.PT_JOYSTICK;
  const k = Math.floor(t * 3) % 24;
  const order = [[0,0],[0,1],[0,2],[0,3],[1,0],[1,1],[1,2],[1,3],[2,0],[2,1],[2,2],[2,3],[3,0],[3,1],[3,2],[3,3],[0,4],[0,5],[0,6],[0,7],[1,4],[1,5],[4,0],[4,1]];
  if ((t * 3) % 1.0 < 0.6) s.matrix[order[k][0]] |= 1 << order[k][1];
  const l1 = t % 12 > 9;
  s.layerState = l1 ? 0x03 : 0x01;
  s.defaultLayerState = 0x01;
  s.mods = t % 6 > 4 ? 0x03 : 0;
  if (t % 5 > 4.2) s.matrix[4] |= 0x04;
  const ph = t % 6, cyc = Math.floor(t / 6);
  m.encCwTotal = cyc * 4 + (ph < 1.2 ? Math.floor(ph / 0.3) : 4);
  m.encCcwTotal = cyc * 2 + (ph > 3.0 && ph < 3.6 ? Math.floor((ph - 3.0) / 0.3) : (ph >= 3.6 ? 2 : 0));
  const c = m.cfg;
  c.valid = true; c.version = s.version; c.pointing = s.pointing;
  const i = m.info;
  i.valid = true; i.version = s.version; i.pointing = s.pointing;
  i.mcu = 1; i.oled = true; i.oneShot = true;
  i.year = 26; i.month = 12; i.day = 1; i.hour = 1; i.minute = 11;
  if (s.pointing === P.PT_JOYSTICK) {
    const mode = Math.floor(t / 8) % 3;
    s.joyMode = c.joyMode = mode;
    c.joySpeed = 15; c.dzDigital = 54; c.dzMouse = 24; c.dzAnalog = 12;
    c.diag = 1; c.diagTh = 25;
    c.calSaved = true; c.calSpanSaved = true;
    c.centerX = 530; c.centerY = 495; c.spanXn = 273; c.spanXp = 249; c.spanYn = 263; c.spanYp = 234;
    const mag = 0.5 + 0.5 * Math.sin(t * 0.9), a = t * 1.7;
    s.joyRawX = Math.trunc(530 + Math.cos(a) * mag * 255);
    s.joyRawY = Math.trunc(495 + Math.sin(a) * mag * 245);
    if (mode === 0 && mag > 0.56) {
      const sec = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
      s.joyDir = [0x02, 0x03, 0x01, 0x09, 0x08, 0x0C, 0x04, 0x06][sec];
    }
    if (t % 4 > 3.5) s.matrix[4] |= 0x08;
  } else {
    s.tbHaveBall = true; s.tbAmlEnabled = true; s.tbScroll = t % 9 > 6;
    i.aml = true;
    c.cpi = 5; c.scrollDiv = 4; c.scrollSnap = 0; c.tbSaved = true; c.amlEnabled = true; c.amlLayer = 3; c.amlTimeout = 650;
    m.tbX = Math.trunc(Math.sin(t * 0.8) * 900);
    m.tbY = Math.trunc(Math.cos(t * 0.5) * 700);
  }
  i.speedMax = 50;
  hub.addLatch(s.matrix, P.dirMask(s.version, s.joyDir) << 1);
  m.pollHz = 60;
  m.seq = old.seq + 1;
  Object.assign(hub.model, m);
  hub.notifyChanged();
}

/** キー配置・情報欄・光り方などを全部空にする (デモを切ったとき) */
function clearModel(l) {
  const blank = newModel();
  blank.link = l;
  blank.seq = hub.model.seq + 1;
  Object.assign(hub.model, blank);
  hub.notifyChanged();
}

// ============================================================ 本体

let running = false;

export async function run() {
  if (running) return;
  running = true;
  if (hidSupported()) {
    navigator.hid.addEventListener('connect', () => kick());
    navigator.hid.addEventListener('disconnect', () => kick());
  }
  for (;;) {
    try { await loop(); } catch (e) { console.error(e); hub.logError('通信: ' + (e?.message || e)); await link.close(); await sleep(500); }
  }
}

async function loop() {
  if (!hub.demo && hub.model.link === Link.DEMO) clearModel(hidSupported() ? Link.DISCONNECTED : Link.NO_WEBHID); // デモを切ったら、デモの中身を残さない
  if (hub.demo) {
    await link.close();
    const t = now();
    if (t - tPresent >= 500) { // デモ中に GBC24 をつないだら、デモを止めてつなぎに行く
      tPresent = t;
      setPresent(!!(await findGranted()));
      if (hub.devicePresent) {
        hub.demo = false;
        hub.toast('GBC24 をつないだので、デモ表示を止めました');
        hub.notifyChanged();
        return;
      }
    }
    demoStep();
    await sleep(16);
    return;
  }
  if (!hidSupported()) { setLink(Link.NO_WEBHID); await Promise.race([sleep(1000), kickP]); return; }
  if (hub.manualOff) { // 「切断する」: 通信を止めて、GBC24 を手放す (キー配置は薄く残す)
    await link.close();
    setPresent(!!(await findGranted()));
    setLink(Link.OFF);
    await Promise.race([sleep(1000), kickP]);
    return;
  }
  if (!link.isOpen()) {
    const all = await findAllGranted();
    if (hub.deviceCount !== all.length) { hub.deviceCount = all.length; hub.notifyChanged(); }
    const d = all[hub.devIndex] || all[0] || null;
    hub.reqReopen = false;
    setPresent(!!d);
    if (!d) { setLink(Link.DISCONNECTED); await waitMs(1000); return; }
    if (!(await link.open(d))) { setLink(Link.DISCONNECTED); await waitMs(1000); return; }
    setLink(Link.CONNECTING);
  }
  link.drain();
  let resp = await viaCmd(q(0x01));
  if (!resp) { hub.logError('GBC24 から返事がありません（VIA の問い合わせ）'); await link.close(); await waitMs(500); return; }
  const viaVersion = (resp[1] << 8) | resp[2];
  resp = await vialCmd(0x00, 0, 0);
  const isVial = !!resp && resp[0] !== 0xFF;
  hub.model.isVial = isVial;

  const ir = await viewerCmd(P.CMD_INFO);
  if (ir.reply === P.Reply.OK) {
    if (ir.resp[3] > P.VIEWER_PROTO) { await waitWhile(Link.TOO_NEW); return; }
    hub.model.info = P.parseInfo(ir.resp); bump();
  } else if (ir.reply === P.Reply.UNSUPPORTED) { await waitWhile(Link.UNSUPPORTED); return; }
  let keymapOk = ir.reply === P.Reply.OK && await readKeymap(isVial, viaVersion, async () => true);

  const poller = new Poller();
  let tConfig = 0, tKeymap = now();
  let unlocking = ir.reply === P.Reply.BUSY;
  let lastCfg = new Uint8Array(32), cfgValid = false;
  while (!hub.demo && !hub.manualOff && link.isOpen() && !hub.reqReopen) {
    const t = now();
    if (unlocking) {
      resp = await vialCmd(0x07, 0, 0);
      if (!resp) break;
      hub.model.link = Link.UNLOCKING;
      hub.model.unlockCounter = resp[2];
      bump();
      hub.notifyChanged();
      if (resp[0] === 1 || resp[1] === 0) {
        unlocking = false;
        poller.first = true;
        tConfig = 0;
        if (!keymapOk) keymapOk = await readKeymap(isVial, viaVersion, async () => true);
        else hub.reqReload = true;
      }
      await sleep(150); // Vial は 100ms 以内に問い合わせると数を初めに戻すので、間を空ける
      continue;
    }
    if (hub.reqUnlock) {
      hub.reqUnlock = false;
      if (isVial && (resp = await vialCmd(0x05, 0, 0)) && resp[0] === 0) {
        const m = hub.model;
        m.unlockKeyCount = 0;
        for (let i = 0; i < 8; i++) {
          if (resp[2 + i * 2] === 0xFF) break;
          m.unlockKeys[i][0] = resp[2 + i * 2];
          m.unlockKeys[i][1] = resp[3 + i * 2];
          m.unlockKeyCount = i + 1;
        }
        m.unlockCounter = m.unlockMax;
        if (!(await vialCmd(0x06, 0, 0))) break;
        unlocking = true;
        continue;
      }
    }
    const r = await poller.poll();
    if (r === P.Reply.BUSY) { unlocking = true; continue; }
    if (r !== P.Reply.OK && r !== P.Reply.LOCKED) { hub.logError('状態の読み取りに失敗（' + r + '）'); break; }
    const rate = hub.readRate;
    const idle = t - poller.lastActive;
    const base = rate === 0 ? 2 : (rate === 1 ? 6 : 14); // 高 4ms・中 8ms・低 16ms ごと
    // 入力がない間は読み取りを減らす (2 秒で 20ms ごと、30 秒で 40ms ごと)。押せばすぐ元に戻る
    const wait = idle > 30000 ? Math.max(base, 38) : (idle > 2000 ? Math.max(base, 18) : base);
    await sleep(r === P.Reply.LOCKED ? 100 : wait);
    if (t - tConfig >= 250) {
      tConfig = t;
      const cr = await viewerCmd(P.CMD_CONFIG);
      if (cr.reply === P.Reply.BAD) break;
      if (cr.reply === P.Reply.OK && (!cfgValid || lastCfg.some((v, i) => v !== cr.resp[i]))) {
        lastCfg = cr.resp.slice();
        cfgValid = true;
        hub.model.cfg = P.parseConfig(cr.resp); bump();
        hub.notifyChanged();
      }
    }
    if (hub.reqReload || t - tKeymap >= 5000) {
      hub.reqReload = false;
      tKeymap = t;
      const ok = await readKeymap(isVial, viaVersion, async () => {
        const pr = await poller.poll();
        return pr === P.Reply.OK || pr === P.Reply.LOCKED;
      });
      if (!ok) break;
      keymapOk = true;
    }
  }
  await link.close();
  await waitMs(300);
}
