// WebHID で GBC24 の Raw HID (Usage Page 0xFF60) とやり取りする (Android 版 UsbLink.java に当たる)
import { USB_VID, USB_PID } from './proto.js';

export const RAW_USAGE_PAGE = 0xFF60;
export const hidSupported = () => typeof navigator !== 'undefined' && 'hid' in navigator;
export const isRaw = (d) => d.vendorId === USB_VID && d.productId === USB_PID && d.collections.some((c) => c.usagePage === RAW_USAGE_PAGE);

/** 許可済みで、今つながっている GBC24 (全部) */
export async function findAllGranted() {
  if (!hidSupported()) return [];
  try { return (await navigator.hid.getDevices()).filter(isRaw); } catch (e) { return []; }
}
/** 許可済みで、今つながっている GBC24 (index 台目。いなければ 1 台目) */
export async function findGranted(index = 0) {
  const all = await findAllGranted();
  return all[index] || all[0] || null;
}

/** GBC24 を選ぶ窓を出す (ボタンを押したときだけ呼べる)。選ばれなければ null */
export async function requestDevice() {
  if (!hidSupported()) return null;
  try {
    const ds = await navigator.hid.requestDevice({ filters: [{ vendorId: USB_VID, productId: USB_PID, usagePage: RAW_USAGE_PAGE }] });
    return ds.find(isRaw) || null;
  } catch (e) { return null; }
}

export class HidLink {
  constructor() {
    this.dev = null;
    this.q = [];        // 届いた応答 (32 バイト)
    this.waiter = null; // 応答を待っている read
    this.gone = false;
    this.onInput = (e) => {
      const b = new Uint8Array(32);
      b.set(new Uint8Array(e.data.buffer, e.data.byteOffset, Math.min(32, e.data.byteLength)));
      if (this.waiter) { const w = this.waiter; this.waiter = null; w(b); } else { this.q.push(b); if (this.q.length > 64) this.q.shift(); }
    };
    if (hidSupported()) navigator.hid.addEventListener('disconnect', (e) => { if (e.device === this.dev) this.markGone(); });
  }

  markGone() {
    this.gone = true;
    if (this.waiter) { const w = this.waiter; this.waiter = null; w(-1); }
  }

  isOpen() { return !!this.dev && !this.gone; }

  async open(d) {
    await this.close();
    try { if (!d.opened) await d.open(); } catch (e) { return false; }
    d.addEventListener('inputreport', this.onInput);
    this.dev = d; this.q = []; this.gone = false;
    return true;
  }

  async close() {
    const d = this.dev;
    this.dev = null;
    if (this.waiter) { const w = this.waiter; this.waiter = null; w(-1); }
    if (d) {
      d.removeEventListener('inputreport', this.onInput);
      try { if (d.opened) await d.close(); } catch (e) { /* もう抜かれている */ }
    }
  }

  async write(req) {
    if (!this.isOpen()) return false;
    const b = new Uint8Array(32);
    b.set(req.subarray(0, 32));
    try { await this.dev.sendReport(0, b); return true; } catch (e) { return false; }
  }

  /** 応答 (Uint8Array) / null = 時間切れ / -1 = 閉じた */
  read(timeoutMs) {
    if (!this.isOpen()) return Promise.resolve(-1);
    if (this.q.length) return Promise.resolve(this.q.shift());
    return new Promise((res) => {
      const t = setTimeout(() => { if (this.waiter === done) { this.waiter = null; res(null); } }, timeoutMs);
      const done = (v) => { clearTimeout(t); res(v); };
      this.waiter = done;
    });
  }

  drain() { this.q.length = 0; } // 古い応答を捨てる
}
