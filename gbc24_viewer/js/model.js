// 通信と画面で分け合うデータ (PC 版 comm.h の Model)
import { ROWS, COLS, MAX_LAYERS, newState, newConfig, newInfo } from './proto.js';

export const Link = {
  DISCONNECTED: 'DISCONNECTED', // GBC24 が見つからない (まだ選んでいない)
  NO_PERMISSION: 'NO_PERMISSION', // ブラウザでは「まだ選んでいない」に当たる
  CONNECTING: 'CONNECTING', OK: 'OK',
  LOCKED: 'LOCKED',             // Vial がロック中
  UNLOCKING: 'UNLOCKING',
  UNSUPPORTED: 'UNSUPPORTED',   // 入力表示に対応していないファーム
  TOO_NEW: 'TOO_NEW',           // ファームの取り決めがこのページより新しい
  DEMO: 'DEMO',
  OFF: 'OFF',                   // 利用者が「切断する」を選んだ (Remap・Vial で書き込む間など)
  NO_WEBHID: 'NO_WEBHID',       // このブラウザでは WebHID が使えない
};

export const MAX_TD = 32;

export function newModel() {
  const z = (n) => new Array(n).fill(0);
  return {
    link: Link.DISCONNECTED, isVial: false,
    st: newState(), cfg: newConfig(), info: newInfo(),
    keymapValid: false, layerCount: 4,
    keymap: Array.from({ length: MAX_LAYERS }, () => Array.from({ length: ROWS }, () => z(COLS))),
    enc: Array.from({ length: MAX_LAYERS }, () => z(2)), // [レイヤー][0 反時計回り / 1 時計回り]
    tdCount: 0, td: Array.from({ length: MAX_TD }, () => z(5)), // 1 回・長押し・2 回・1 回＋長押し・タッピングターム
    latch: z(ROWS), dirLatch: 0, // 前回の描画以降に一度でも押されたキー
    encCwTotal: 0, encCcwTotal: 0, tbX: 0, tbY: 0,
    unlockCounter: 0, unlockMax: 50, unlockKeys: Array.from({ length: 8 }, () => z(2)), unlockKeyCount: 0,
    pollHz: 0, macroCount: 0, macroLen: 0, macroBuf: new Uint8Array(2048), seq: 0,
    keymapGen: 0, // 割り当てを読み直すたびに増える (過去のマッピングの自動の記録に使う)
  };
}

/** タップダンスの中身 */
export function tdOf(m, kc) {
  const d = { valid: false, act: [0, 0, 0, 0] };
  if (kc < 0x5700 || kc > 0x57FF) return d;
  const n = kc & 0xFF;
  if (n >= m.tdCount) return d;
  for (let i = 0; i < 4; i++) d.act[i] = m.td[n][i];
  d.valid = true;
  return d;
}
