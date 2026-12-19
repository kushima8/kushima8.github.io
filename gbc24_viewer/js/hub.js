// ページ全体で 1 つ: 共有データ・設定・別名称 (Android 版 Hub.java の移植)
import { newModel } from './model.js';
import { opts as labelOpts } from './labels.js';

const KEY = 'gbc24viewer';
export const DEFAULT_SET = '別名称なし';
export const APP_VERSION = '1.0.0-web';

/** 色の初期設定 (PC 版の COL_DEF と同じ。名前は PC 版の ini のキー) */
export const DEF_COLORS = {
  Background: '#202124', Plate: '#16181B', Key: '#2C2F34', Edge: '#5C6169', Text: '#DEE0E4', Caption: '#AEB3BC',
  Press: '#FFB000', PressText: '#141414', Turn: '#50BEFF', Push: '#FFB000', ChromaKey: '#00FF00',
};
// ヘッダーとメニューで並べ替え・出す／出さないを選べる物 (初めの並び)。右の番号は PC 版の MI_* (設定の持ち運び用)
export const MENU_ITEMS = [['hide', '全部隠す', 3], ['alias', '別名称のセット', 7], ['rec', '過去のマッピング', 8], ['find', '割り当てで探す', 9],
  ['stats', 'よく押すキー', 10], ['sheet', '早見表', 11], ['reload', '割り当てを読み直す', 15]];
const MENU_KEYS = MENU_ITEMS.map((x) => x[0]);
const PC_MENU_DEF = [3, 14, 4, 5, 6, 7, 8, 9, 10, 11, 15]; // PC 版の初めの並び (拡大率 14・透過 4・不透明度 5・クリックを通す 6 はページに無い)
/** 保存されていた並びを直す (知らない物・重なりを除き、足りない物は初めの並びの順で後ろに足す) */
function cleanOrder(a) {
  const o = [];
  for (const k of Array.isArray(a) ? a : []) if (MENU_KEYS.includes(k) && !o.includes(k)) o.push(k);
  for (const k of MENU_KEYS) if (!o.includes(k)) o.push(k);
  return o;
}
const cleanHide = (a) => MENU_KEYS.filter((k) => Array.isArray(a) && a.includes(k));

export const COLOR_NAMES = [['Background', '背景'], ['ChromaKey', 'グリーンバック（小窓）'], ['Plate', '下地'], ['Key', 'キー'], ['Edge', '縁'], ['Text', '文字'],
  ['Caption', '見出し'], ['Press', '押下時'], ['PressText', '押下時の文字'], ['Turn', '回転時'], ['Push', '押込時']];
const KEY_STATS = 'gbc24viewer_stats', KEY_RECS = 'gbc24viewer_recs', KEY_BACKUP = 'gbc24viewer_backup';
const readJson = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const pad2 = (n) => String(n).padStart(2, '0');
export const dayKey = (daysAgo = 0) => { const d = new Date(Date.now() - daysAgo * 864e5); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
export const nowIso = () => { const d = new Date(); return dayKey() + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); };

function readStore() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
function writeStore(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 保存できないブラウザ */ } }

const cps = (s) => [...s];
const isEmojiCp = (cp) => (cp >= 0x1F000 && cp <= 0x1FAFF) || cp === 0xFE0F || cp === 0x200D || cp === 0x20E3 || (cp >= 0x1F1E6 && cp <= 0x1F1FF)
  || (cp >= 0x2600 && cp <= 0x26FF && /\p{So}/u.test(String.fromCodePoint(cp)) && cp !== 0x2605 && cp !== 0x2606);

/** 使えない理由 (使えるときは null) */
export function badChar(cp) {
  if (isEmojiCp(cp)) return '絵文字は使えません';
  if (cp >= 0xD800 && cp <= 0xDFFF) return '使えない文字です（壊れた文字）';
  const ch = String.fromCodePoint(cp);
  if (/\p{Cc}/u.test(ch)) return '使えない文字です（制御文字）';
  if (/\p{Cf}/u.test(ch)) return '使えない文字です（見えない文字）';
  if (/\p{Co}/u.test(ch)) return '使えない文字です（外字）';
  if (/[\p{Mn}\p{Me}]/u.test(ch)) return '使えない文字です（重ねる印）';
  if (/\p{Cn}/u.test(ch)) return '使えない文字です（壊れた文字）';
  return null;
}

/** 別名称を直す: 使えない文字を除き、8 文字・2 行まで。{ text, why } */
export function cleanAlias(s) {
  let out = '', count = 0, lines = 1, why = null;
  for (const ch of cps(s || '')) {
    const cp = ch.codePointAt(0);
    if (cp === 13) continue;
    if (cp === 10) {
      if (lines >= 2) { why = '2 行までです'; continue; }
      lines++; out += '\n'; continue;
    }
    const b = badChar(cp);
    if (b) { why = b; continue; }
    if (count >= 8) { why = '8 文字までです'; continue; }
    out += ch; count++;
  }
  const t = out.split('\n').map((p) => p.trim()).filter((p) => p !== '').join('\n');
  return { text: t, why };
}

export const countChars = (s) => cps(s).filter((c) => c !== '\n' && c !== '\r').length;

/** 名前を直す: 使えない文字を除き、max 文字まで。改行は使わない */
export function cleanName(s, max) {
  const r = cleanAlias((s || '').replace(/\n/g, ' ')).text;
  return cps(r).filter((c) => c !== '\n').slice(0, max).join('').trim();
}

/** セットの名前に使えない文字を除く (ファイル名に使えない記号も除く。末尾の「.」は消す) */
export function cleanSetName(s) {
  let b = '';
  for (const ch of cps(s || '')) {
    const cp = ch.codePointAt(0);
    if (badChar(cp) || '\\/:*?"<>|\n\r\t'.includes(ch)) continue;
    b += ch;
  }
  let r = b.trim();
  while (r.endsWith('.')) r = r.slice(0, -1);
  return r;
}

class Hub {
  constructor() {
    this.model = newModel();
    this.press = new Array(42).fill(0);
    // 通信への頼みごと
    this.reqUnlock = false; this.reqReload = false; this.demo = false; this.demoTrackball = false;
    this.devicePresent = false; // 許可した GBC24 がつながっているか。つながっている間はデモを使えない
    this.listeners = new Set();
    this.latches = new Set(); // 絵ごとの「前に描いてから一度でも押されたキー」(ページと小窓で取り合わないように)
    this.sets = []; this.curSet = 0;
    this.hidden = [0, 0, 0, 0]; // キーごとに隠す (レイヤーごと。段*8+列、40 左回転、41 右回転)
    this.layerNames = ['', '', '', ''];
    this.deviceCount = 0;   // 許可した GBC24 の台数 (通信が見て更新する)
    this.manualOff = false; // 「切断する」を選んだ (保存しない。開き直すとつなぐ)
    this.reqReopen = false; // 表示する GBC24 を変えたとき: つなぎ直す
    this.errors = [];       // 最近のエラー (診断情報に出す)
    this.load();
    // よく押すキーの集計 (日ごとの回数だけ。押した順番や文字の並びは記録しない)
    const st = readJson(KEY_STATS, {});
    this.statsSince = st.since || '';
    this.statsDays = st.days || {};
    this.pressSeen = null; this.statsDirty = false;
    // 過去のマッピング (新しい順)
    this.recs = readJson(KEY_RECS, []);
    this.recGenSeen = -1;
  }

  load() {
    const s = readStore();
    const g = (k, d) => (s[k] === undefined || s[k] === null ? d : s[k]);
    this.arr = g('arr', g('arrApp', 1)); if (![0, 1, 2].includes(this.arr)) this.arr = 1; // 0 横 / 1 縦 / 2 実際の配置 (ページと小窓で共通。EXE と同じ)
    this.hideAll = g('hideAll', false);
    this.showOrig = g('showOrig', true);          // 元の割り当ても小さく出す
    this.showHiddenNormal = g('showHiddenNormal', true); // ページでは隠したキーも薄く出す
    this.symbolMode = g('symbolMode', 0);         // 0 自動 / 1 JIS / 2 US
    this.keepScreenOn = g('keepScreenOn', false);
    this.keyFadeMs = g('keyFadeMs', 100);
    this.dialFadeMs = g('dialFadeMs', 100);
    this.readRate = g('readRate', 0);             // 0 高 / 1 中 / 2 低
    this.appInfo = g('appInfo', true);
    this.appTdRow = g('appTdRow', true);
    this.pipInfo = g('pipInfo', false);
    this.pipTdRow = g('pipTdRow', true);
    this.pipW = g('pipW', 0);
    // 入力の履歴 (小窓だけ。EXE の配信モードと同じ)
    this.pipHistory = g('pipHistory', false);
    this.pipHistCount = Math.max(3, Math.min(15, g('pipHistCount', 7)));
    this.pipHistSec = Math.max(1, Math.min(30, g('pipHistSec', 5)));
    this.guideShown = g('guideShown', false);
    // 情報欄に出す項目 (PC 版の InfoItems と同じビット。2 スティック/CPI・3 マウス速度/スクロール・4 デッドゾーン/自動マウス・5 キャリブ/設定の保存・6 斜め入力)
    this.appInfoMask = g('appInfoMask', 0x7C) & 0x7F;
    this.pipInfoMask = g('pipInfoMask', 0x7C) & 0x7F;
    // ダイヤル
    this.dialNeedle = g('dialNeedle', true);
    this.dialCount = g('dialCount', true);
    this.dialInvert = g('dialInvert', false);
    // 小窓のグリーンバック (OBS のウィンドウキャプチャでクロマキー合成する)
    this.pipChroma = g('pipChroma', false);
    // ヘッダーとメニューの並び (同じ並び) と、それぞれに出さない物
    this.menuOrder = cleanOrder(g('menuOrder', []));
    this.menuHideHdr = cleanHide(g('menuHideHdr', []));
    this.menuHideMenu = cleanHide(g('menuHideMenu', []));
    // 色 (PC 版の色タブと同じ 10 色 + グリーンバック)
    this.colors = Object.assign({}, DEF_COLORS, g('colors', {}));
    // よく押すキーの集計
    this.statsOn = g('statsOn', true);
    // 2 台以上つないだとき、何台目を出すか (0 から)
    this.devIndex = g('devIndex', 0);
    const h = g('hidden', [0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) this.hidden[i] = Number(h[i]) || 0;
    this.sets = []; this.curSet = 0;
    if (s.names) this.parseNames(s.names);
    if (!this.sets.length) this.sets.push({ name: DEFAULT_SET, a: new Map() });
    const ln = g('layerNames', ['', '', '', '']);
    for (let i = 0; i < 4; i++) this.layerNames[i] = cleanName(ln[i] || '', 8);
    this.applySymbols();
  }

  /** その物をヘッダー (header) ／メニューに出すか */
  menuShown(key, header) { return !(header ? this.menuHideHdr : this.menuHideMenu).includes(key); }
  menuIsDefault() { return this.menuOrder.join() === MENU_KEYS.join() && !this.menuHideHdr.length && !this.menuHideMenu.length; }
  menuReset() { this.menuOrder = MENU_KEYS.slice(); this.menuHideHdr = []; this.menuHideMenu = []; }
  menuMove(from, to) {
    const o = this.menuOrder.slice();
    if (from < 0 || from >= o.length) return;
    const [v] = o.splice(from, 1);
    o.splice(Math.max(0, Math.min(o.length, to)), 0, v);
    this.menuOrder = o;
  }
  menuToggle(key, header) {
    const a = header ? this.menuHideHdr : this.menuHideMenu, i = a.indexOf(key);
    if (i >= 0) a.splice(i, 1); else a.push(key);
  }

  save() {
    writeStore({
      arr: this.arr, hideAll: this.hideAll, showOrig: this.showOrig, showHiddenNormal: this.showHiddenNormal,
      symbolMode: this.symbolMode, keepScreenOn: this.keepScreenOn, keyFadeMs: this.keyFadeMs, dialFadeMs: this.dialFadeMs,
      readRate: this.readRate, appInfo: this.appInfo, appTdRow: this.appTdRow, pipInfo: this.pipInfo, pipTdRow: this.pipTdRow,
      pipW: this.pipW, pipHistory: this.pipHistory, pipHistCount: this.pipHistCount, pipHistSec: this.pipHistSec, appInfoMask: this.appInfoMask, pipInfoMask: this.pipInfoMask,
      dialNeedle: this.dialNeedle, dialCount: this.dialCount, dialInvert: this.dialInvert, pipChroma: this.pipChroma, colors: this.colors,
      menuOrder: this.menuOrder, menuHideHdr: this.menuHideHdr, menuHideMenu: this.menuHideMenu,
      statsOn: this.statsOn, devIndex: this.devIndex, guideShown: this.guideShown, hidden: this.hidden, layerNames: this.layerNames, names: this.namesJson(),
    });
    this.applySymbols();
    this.notifyChanged();
  }

  applySymbols() {
    if (this.symbolMode === 1) labelOpts.jis = true;
    else if (this.symbolMode === 2) labelOpts.jis = false;
    else labelOpts.jis = (navigator.language || '').toLowerCase().startsWith('ja'); // 自動: ブラウザの言語が日本語なら JIS
  }

  // ---- 別名称 (割り当てごと。仕様書「別名称」)
  cur() { return this.sets[Math.max(0, Math.min(this.curSet, this.sets.length - 1))]; }
  aliasOf(kc) { return this.cur().a.get(kc); }
  setAlias(kc, name) { if (!name) this.cur().a.delete(kc); else this.cur().a.set(kc, name); this.save(); }
  aliasCount() { return this.cur().a.size; }
  clearAliases() { this.cur().a.clear(); this.save(); }
  setNames() { return this.sets.map((s) => s.name); }
  currentSet() { return this.curSet; }
  currentSetName() { return this.cur().name; }
  setSize(i) { return this.sets[i].a.size; }
  useSet(i) { if (i >= 0 && i < this.sets.length) this.curSet = i; this.save(); }

  /** セットの名前の問題 (なければ null)。16 文字まで・空はだめ・同じ名前 (大文字小文字は同じとみなす) はだめ */
  setNameProblem(name, except) {
    if (name === '') return '名前を入れてください';
    if (countChars(name) > 16) return '16 文字までです';
    for (let i = 0; i < this.sets.length; i++)
      if (i !== except && this.sets[i].name.toLowerCase() === name.toLowerCase()) return '同じ名前のセットがあります';
    return null;
  }
  addSet(name, copyCurrent) {
    this.sets.push({ name, a: copyCurrent ? new Map(this.cur().a) : new Map() });
    this.curSet = this.sets.length - 1;
    this.save();
  }
  renameSet(i, name) { if (i >= 0 && i < this.sets.length) this.sets[i].name = name; this.save(); }
  /** セットを消す (最後の 1 つは消せない)。使っているセットを消したら、いちばん上のセットにする */
  deleteSet(i) {
    if (this.sets.length <= 1 || i < 0 || i >= this.sets.length) return false;
    this.sets.splice(i, 1);
    if (this.curSet === i) this.curSet = 0; else if (this.curSet > i) this.curSet--;
    this.save();
    return true;
  }

  /** レイヤーのタブに出す名前 (「1：ブラシ」。名前がなければ「1：レイヤー1」) */
  layerTitle(l) {
    const n = l >= 0 && l < 4 ? this.layerNames[l] : '';
    return l + '：' + (n === '' ? 'レイヤー' + l : n);
  }

  // ---- names.json (PC 版と同じ形)
  namesJson() {
    const root = { app: 'GBC24 Viewer', version: '1.0.0', current: this.cur().name, sets: [] };
    for (const as of this.sets) {
      const al = {};
      for (const [k, v] of as.a) al['0x' + k.toString(16).toUpperCase().padStart(4, '0')] = v;
      root.sets.push({ name: as.name, aliases: al });
    }
    return JSON.stringify(root);
  }

  /** names.json を読む (sets の中身を置き換える)。読めたセットの数 */
  parseNames(text) {
    try {
      const root = JSON.parse(text);
      const got = [];
      for (const so of root.sets || []) {
        const name = cleanSetName(String(so.name || ''));
        if (!name) continue;
        const as = { name, a: new Map() };
        for (const [k, val] of Object.entries(so.aliases || {})) {
          const code = parseInt(/^0x/i.test(k) ? k.slice(2) : k, 16);
          if (Number.isNaN(code)) continue;
          const v = cleanAlias(String(val)).text;
          if (v) as.a.set(code & 0xFFFF, v);
        }
        got.push(as);
      }
      if (!got.length) return 0;
      this.sets = got;
      this.curSet = 0;
      const c = String(root.current || '');
      this.sets.forEach((s, i) => { if (s.name === c) this.curSet = i; });
      return got.length;
    } catch (e) { return 0; }
  }

  /** 読み込むファイルを開いて中身を調べる (読み込む前の確認に使う)。{ error, hasData, files, names, ini } */
  async inspectPc(bytes) {
    const r = { error: null, hasData: false, names: null, ini: null, files: null };
    if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4B) {
      let files;
      try { files = await unzip(bytes); } catch (e) { r.error = 'ファイルが壊れています'; return r; }
      if (files['manifest.json']) {
        let man = null;
        try { man = JSON.parse(decodeText(files['manifest.json'])); } catch (e) { r.error = 'ファイルが壊れています'; return r; }
        if (!man || man.app !== 'GBC24 Viewer' || !man.version) { r.error = 'ファイルが壊れています'; return r; }
        const vn = (v) => { const [x = 0, y = 0, z = 0] = String(v).split('.').map((t) => parseInt(t, 10) || 0); return x * 10000 + y * 100 + z; };
        if (vn(man.version) > vn('1.0.0')) { r.error = 'このファイルは新しい版（' + man.version + '）で書き出されています。ページを読み込み直してから読み込んでください'; return r; }
      }
      if (files['names.json']) r.names = decodeText(files['names.json']);
      if (files['GBC24Viewer.ini']) r.ini = decodeText(files['GBC24Viewer.ini']);
      r.hasData = !!files['stats.json'] || Object.keys(files).some((k) => k.startsWith('history/'));
      r.files = files;
    } else { // names.json だけを選んだとき: 別名称のセットとして読めるかを先に確かめる (確認の窓の前に断る)
      r.names = decodeText(bytes);
      let ok = false;
      try { const j = JSON.parse(r.names); ok = !!j && Array.isArray(j.sets) && j.sets.length > 0; } catch (e) { ok = false; }
      if (!ok) { r.names = null; r.error = 'GBC24 Viewer の設定のファイルではありません'; return r; }
    }
    if (r.names == null && r.ini == null) r.error = 'GBC24 Viewer の設定のファイルではありません';
    return r;
  }

  /**
   * PC 版の「設定を書き出す…」のファイル (.gbc24viewer = zip) か names.json を読み込む。
   * 今の別名称のセット・隠したキー・レイヤーの名前・表示の設定を、読み込んだもので置き換える (足し合わせない。PC 版と同じ)。
   * withData: 過去のマッピングと集計も読み込む。backup: 読み込む前の設定を 1 つ残す
   */
  async importPc(bytes, withData = false, backup = true) {
    const r = { sets: 0, aliases: 0, hidden: false, layers: false, view: false, data: false, error: null };
    const f = await this.inspectPc(bytes);
    if (f.error) { r.error = f.error; return r; }
    const { names, ini } = f;
    if (names != null && ini == null) { // names.json だけ: 中身を先に確かめる
      const keep = this.sets, keepCur = this.curSet;
      if (this.parseNames(names) === 0) { this.sets = keep; this.curSet = keepCur; r.error = '別名称のセットが入っていません'; return r; }
      this.sets = keep; this.curSet = keepCur;
    }
    if (backup) this.makeBackup();
    if (names != null) {
      const keep = this.sets, keepCur = this.curSet;
      r.sets = this.parseNames(names);
      if (r.sets === 0) { this.sets = keep; this.curSet = keepCur; } else for (const as of this.sets) r.aliases += as.a.size;
    }
    if (ini != null) {
      const m = parseIni(ini);
      if (m.hidden) {
        for (let i = 0; i < 4; i++) {
          const v = m.hidden['layer' + i];
          let bits = 0;
          if (v != null && /^[0-9a-f]+$/i.test(v.trim())) bits = Number(BigInt('0x' + v.trim()) & ((1n << 42n) - 1n));
          this.hidden[i] = bits;
        }
        r.hidden = true;
      }
      if (m.layers) {
        // PC 版は [Layers] の Name0〜3 に持つ (Layer0〜3 は前の版の読み違い。念のため読む)
        for (let i = 0; i < 4; i++) this.layerNames[i] = cleanName(m.layers['name' + i] ?? m.layers['layer' + i] ?? '', 8);
        r.layers = true;
      }
      // 表示の設定 (ブラウザ版にあるものだけ)
      const num = (sec, key, lo, hi) => { const v = parseInt(m[sec]?.[key], 10); return Number.isNaN(v) ? null : Math.max(lo, Math.min(hi, v)); };
      const setIf = (v, fn) => { if (v !== null) { fn(v); r.view = true; } };
      setIf(num('view', 'symbolkeys', 0, 2), (v) => { this.symbolMode = v; });
      setIf(num('view', 'showoriginal', 0, 1), (v) => { this.showOrig = v === 1; });
      setIf(num('view', 'showhiddeninnormal', 0, 1), (v) => { this.showHiddenNormal = v === 1; });
      setIf(num('motion', 'keyfadems', 50, 3000), (v) => { this.keyFadeMs = Math.round(v / 50) * 50; });
      setIf(num('motion', 'dialfadems', 50, 3000), (v) => { this.dialFadeMs = Math.round(v / 50) * 50; });
      setIf(num('connection', 'readrate', 0, 2), (v) => { this.readRate = v; });
      setIf(num('connection', 'stats', 0, 1), (v) => { this.statsOn = v === 1; });
      setIf(num('dial', 'invert', 0, 1), (v) => { this.dialInvert = v === 1; });
      setIf(num('dial', 'showcount', 0, 1), (v) => { this.dialCount = v === 1; });
      setIf(num('dial', 'showneedle', 0, 1), (v) => { this.dialNeedle = v === 1; });
      setIf(num('normal', 'arrangement', 0, 2), (v) => { this.arr = v; });
      setIf(num('normal', 'hideall', 0, 1), (v) => { this.hideAll = v === 1; });
      setIf(num('normal', 'info', 0, 1), (v) => { this.appInfo = v === 1; });
      setIf(num('normal', 'infoitems', 0, 127), (v) => { this.appInfoMask = v; });
      setIf(num('normal', 'tapdancerow', 0, 1), (v) => { this.appTdRow = v === 1; });
      setIf(num('stream', 'info', 0, 1), (v) => { this.pipInfo = v === 1; });
      setIf(num('stream', 'infoitems', 0, 127), (v) => { this.pipInfoMask = v; });
      setIf(num('stream', 'tapdancerow', 0, 1), (v) => { this.pipTdRow = v === 1; });
      setIf(num('stream', 'transparent', 0, 1), (v) => { this.pipChroma = v === 0; });
      // ボタンの並びと出す物 (PC 版の番号。ページに無い物は読み飛ばす)
      const miList = (key) => {
        const s = m.view?.[key];
        if (s === undefined) return null;
        return String(s).split(',').map((x) => parseInt(x, 10)).map((n) => (MENU_ITEMS.find((it) => it[2] === n) || [])[0]).filter(Boolean);
      };
      setIf(miList('menuorder'), (v) => { if (v.length) this.menuOrder = cleanOrder(v); });
      setIf(miList('menuhideheader'), (v) => { this.menuHideHdr = cleanHide(v); });
      setIf(miList('menuhiderightclick'), (v) => { this.menuHideMenu = cleanHide(v); });
      setIf(num('stream', 'history', 0, 1), (v) => { this.pipHistory = v === 1; });
      setIf(num('stream', 'historycount', 3, 15), (v) => { this.pipHistCount = v; });
      setIf(num('stream', 'historyseconds', 1, 30), (v) => { this.pipHistSec = v; });
      const col = (sec, key) => { const v = m[sec]?.[key.toLowerCase()]; return v && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toUpperCase() : null; };
      for (const k of Object.keys(DEF_COLORS)) {
        const v = k === 'ChromaKey' ? col('colors', k) : col('normal', k);
        if (v) { this.colors[k] = v; r.view = true; }
      }
    }
    if (withData && f.files) {
      if (f.files['stats.json']) {
        try { const st = JSON.parse(decodeText(f.files['stats.json'])); this.statsDays = st.days || {}; this.statsSince = st.since || ''; this.statsDirty = true; this.statsSave(); r.data = true; } catch (e) { /* 壊れた集計は読まない */ }
      }
      const recs = [];
      for (const [k, v] of Object.entries(f.files)) {
        if (!k.startsWith('history/')) continue;
        try {
          const j = JSON.parse(decodeText(v));
          if (!Array.isArray(j.map)) continue;
          const layers = Math.min(4, j.map.length);
          recs.push({ time: String(j.time || ''), name: cleanName(j.name || '', 20), memo: cleanName(j.memo || '', 100), manual: !!j.manual,
            pointing: j.device?.pointing | 0, mcu: j.device?.mcu | 0, vial: !!j.device?.vial, layers,
            km: j.map.slice(0, layers).map((row) => Array.from({ length: 42 }, (_, i) => (row[i] | 0) & 0xFFFF)) });
        } catch (e) { /* 壊れた記録は読まない */ }
      }
      if (recs.length || Object.keys(f.files).some((k) => k.startsWith('history/'))) { this.recs = recs.sort((x, y) => (x.time < y.time ? 1 : -1)); this.recsSave(); r.data = true; }
    }
    this.save();
    return r;
  }

  /** 設定を書き出す: PC 版の .gbc24viewer と同じ形 (manifest.json・GBC24Viewer.ini・names.json を入れた zip)。PC 版でも読み込める。withData で集計と過去のマッピングも入れる */
  exportPc(withData = false) {
    const day = dayKey();
    // PC 版は、自分より新しい版で書き出したファイルを読まないので、取り決めの版は PC 版と同じ 1.0.0 にする
    const manifest = '{\n  "app": "GBC24 Viewer",\n  "version": "1.0.0",\n  "exported": "' + day + '",\n  "history": ' + (withData ? 'true' : 'false') + ',\n  "backupOf": "",\n  "by": "GBC24 Viewer web ' + APP_VERSION + '"\n}\n';
    const L = [];
    const sec = (name, kv) => { L.push('[' + name + ']'); for (const [k, v] of kv) L.push(k + '=' + v); };
    const b = (v) => (v ? 1 : 0);
    const cols = Object.keys(DEF_COLORS).filter((k) => k !== 'ChromaKey').map((k) => [k, this.colors[k]]);
    sec('File', [['Version', '1.0.0']]);
    sec('Layers', this.layerNames.map((n, i) => ['Name' + i, n]));
    sec('Hidden', this.hidden.map((h, i) => ['Layer' + i, h.toString(16).toUpperCase()]));
    // ボタンの並び: PC 版の初めの並びのうち、ページにある物の席だけをページの並びで入れ替える (PC 版だけの物の場所は動かさない)
    const mi = (k) => MENU_ITEMS.find((it) => it[0] === k)[2];
    const mine = this.menuOrder.map(mi);
    let q = 0;
    const pcOrder = PC_MENU_DEF.map((n) => (mine.includes(n) ? mine[q++] : n));
    sec('View', [['SymbolKeys', this.symbolMode], ['ShowOriginal', b(this.showOrig)], ['ShowHiddenInNormal', b(this.showHiddenNormal)],
      ['MenuOrder', pcOrder.join(',')], ['MenuHideHeader', this.menuHideHdr.map(mi).join(',')], ['MenuHideRightClick', this.menuHideMenu.map(mi).join(',')]]);
    sec('Motion', [['KeyFadeMs', this.keyFadeMs], ['DialFadeMs', this.dialFadeMs]]);
    sec('Connection', [['ReadRate', this.readRate], ['Stats', b(this.statsOn)]]);
    sec('Dial', [['Invert', b(this.dialInvert)], ['ShowCount', b(this.dialCount)], ['ShowNeedle', b(this.dialNeedle)]]);
    sec('Colors', [['ChromaKey', this.colors.ChromaKey]]);
    sec('Normal', [['Arrangement', this.arr], ['HideAll', b(this.hideAll)], ['Info', b(this.appInfo)], ['InfoItems', this.appInfoMask], ['TapDanceRow', b(this.appTdRow)], ...cols]);
    sec('Stream', [['Arrangement', this.arr], ['HideAll', b(this.hideAll)], ['Info', b(this.pipInfo)], ['InfoItems', this.pipInfoMask], ['TapDanceRow', b(this.pipTdRow)],
      ['Transparent', b(!this.pipChroma)], ['History', b(this.pipHistory)], ['HistoryCount', this.pipHistCount], ['HistorySeconds', this.pipHistSec], ...cols]);
    sec('App', [['SettingsVer', 4]]);
    // ini は PC 版と同じく UTF-16 (BOM 付き)・改行は CRLF
    const iniText = '﻿' + L.join('\r\n') + '\r\n';
    const ini = new Uint8Array(iniText.length * 2);
    for (let i = 0; i < iniText.length; i++) { const c = iniText.charCodeAt(i); ini[i * 2] = c & 0xFF; ini[i * 2 + 1] = c >> 8; }
    const enc = new TextEncoder();
    const files = [['manifest.json', enc.encode(manifest)], ['GBC24Viewer.ini', ini], ['names.json', enc.encode(this.namesJson())]];
    if (withData) {
      const days = Object.keys(this.statsDays).sort().map((k) => '\n    "' + k + '": [' + this.statsDays[k].join(',') + ']').join(',');
      files.push(['stats.json', enc.encode('{\n  "app": "GBC24 Viewer",\n  "version": "1.0.0",\n  "since": "' + this.statsSince + '",\n  "days": {' + days + '\n  }\n}\n')]);
      const used = new Set();
      for (const rec of this.recs) {
        let base = rec.time.replace(/[:-]/g, '_').replace('T', '_'), name = base + '.json';
        for (let n = 2; used.has(name); n++) name = base + '_' + n + '.json';
        used.add(name);
        const j = { app: 'GBC24 Viewer', version: '1.0.0', time: rec.time, name: rec.name, memo: rec.memo, manual: rec.manual,
          device: { pointing: rec.pointing, mcu: rec.mcu, vial: rec.vial }, layers: rec.layers, map: rec.km };
        files.push(['history/' + name, enc.encode(JSON.stringify(j, null, 2) + '\n')]);
      }
    }
    return { data: zipStore(files), name: 'GBC24Viewer_設定_' + day + '.gbc24viewer' };
  }

  // ---- 隠すキー (42 ビットなので、ビット演算ではなく数で扱う)
  isHid(layer, bit) { return layer >= 0 && layer < 4 && Math.floor(this.hidden[layer] / 2 ** bit) % 2 === 1; }
  setHid(layer, bit, on) {
    if (layer < 0 || layer >= 4) return;
    const has = this.isHid(layer, bit);
    if (on && !has) this.hidden[layer] += 2 ** bit;
    else if (!on && has) this.hidden[layer] -= 2 ** bit;
    this.save();
  }
  anyHidden() { return this.hidden.some((h) => h !== 0); }

  // ---- よく押すキーの集計 (PC 版の stats.json と同じ形)
  /** 通信が数えた通算から、増えた分を今日に足す (1 秒ごとに呼ぶ) */
  statsPump() {
    const now = [...this.press];
    if (!this.pressSeen) { this.pressSeen = now; return; }
    let any = false;
    const d = now.map((v, i) => { const x = v - this.pressSeen[i]; if (x) any = true; return x; });
    this.pressSeen = now;
    if (!any || !this.statsOn) return;
    const k = dayKey();
    const a = this.statsDays[k] || (this.statsDays[k] = new Array(42).fill(0));
    d.forEach((x, i) => { a[i] += x; });
    if (!this.statsSince) this.statsSince = k;
    this.statsDirty = true;
  }
  statsSave() { if (this.statsDirty && writeJson(KEY_STATS, { since: this.statsSince, days: this.statsDays })) this.statsDirty = false; }
  /** 期間 (0 今日 / 1 7 日 / 2 全部) の合計 */
  statsSum(period) {
    const s = new Array(42).fill(0);
    const keys = period === 2 ? Object.keys(this.statsDays) : Array.from({ length: period === 1 ? 7 : 1 }, (_, i) => dayKey(i));
    for (const k of keys) { const a = this.statsDays[k]; if (a) a.forEach((v, i) => { s[i] += v; }); }
    return s;
  }
  statsClear() { this.statsDays = {}; this.statsSince = ''; this.statsDirty = true; this.statsSave(); this.notifyChanged(); }

  // ---- 過去のマッピング (PC 版の history/*.json と同じ中身)
  recFromModel(m, manual) {
    const r = { time: nowIso(), name: '', memo: '', manual, pointing: m.info.valid ? m.info.pointing : m.st.pointing, mcu: m.info.mcu, vial: !!m.isVial,
      layers: Math.min(4, m.layerCount), km: [] };
    for (let l = 0; l < r.layers; l++) r.km.push(Array.from({ length: 42 }, (_, bit) => (bit === 40 ? m.enc[l][0] : bit === 41 ? m.enc[l][1] : m.keymap[l][bit >> 3][bit & 7])));
    return r;
  }
  static sameKind(a, b) { return a.pointing === b.pointing && a.mcu === b.mcu && a.vial === b.vial; }
  /** 違うキーの数 (bits の部分だけ。4 レイヤー分) */
  static recDiff(a, b, bits) {
    let n = 0;
    for (let l = 0; l < Math.max(a.layers, b.layers); l++)
      for (const bit of bits) n += (l < a.layers ? a.km[l][bit] : 0) !== (l < b.layers ? b.km[l][bit] : 0);
    return n;
  }
  recsSave() { if (!writeJson(KEY_RECS, this.recs)) this.toast('記録を保存できませんでした（ブラウザの保存領域がいっぱいかもしれません）'); }
  /** 割り当てを読んだら、同じ種類の直前の記録と比べて、違えば自動で記録する (デモは記録しない)。自動の記録は新しい 50 件まで */
  recAuto(m, bits) {
    if (!m.keymapValid || m.link !== 'OK' || m.keymapGen === this.recGenSeen) return;
    this.recGenSeen = m.keymapGen;
    const r = this.recFromModel(m, false);
    const prev = this.recs.find((p) => Hub.sameKind(p, r));
    if (prev && Hub.recDiff(prev, r, bits) === 0) return;
    this.recs.unshift(r);
    let n = 0;
    this.recs = this.recs.filter((x) => x.manual || ++n <= 50);
    this.recsSave();
    this.notifyChanged();
  }
  recSaveNow(m, name, memo) { const r = this.recFromModel(m, true); r.name = name; r.memo = memo; this.recs.unshift(r); this.recsSave(); this.notifyChanged(); return r; }

  // ---- 読み込む前の設定 (1 つだけ残す)
  backupInfo() { const b = readJson(KEY_BACKUP, null); return b && b.when ? b.when : null; }
  makeBackup() {
    const d = new Date();
    const when = dayKey() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    const { data } = this.exportPc(true);
    let bin = '';
    for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return writeJson(KEY_BACKUP, { when, data: btoa(bin) });
  }
  async restoreBackup() {
    const b = readJson(KEY_BACKUP, null);
    if (!b) return { error: '読み込む前の設定がありません' };
    const bin = atob(b.data), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const r = await this.importPc(u8, true, false);
    if (!r.error) { try { localStorage.removeItem(KEY_BACKUP); } catch (e) { /* */ } }
    return r;
  }

  // ---- 最近のエラー (診断情報用)
  logError(msg) {
    const d = new Date();
    this.errors.push(pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + ' ' + String(msg).slice(0, 300));
    if (this.errors.length > 20) this.errors.shift();
  }

  // ---- 画面との行き来
  addListener(f) { this.listeners.add(f); }
  removeListener(f) { this.listeners.delete(f); }
  notifyChanged() { for (const f of this.listeners) { try { f(); } catch (e) { console.error(e); } } }
  toast(s) { this.onToast?.(s); }

  /** 絵ごとの押されたキーの印を作る (ViewerView が 1 つずつ持つ) */
  newLatch() { const l = { latch: [0, 0, 0, 0, 0], dir: 0 }; this.latches.add(l); return l; }
  dropLatch(l) { this.latches.delete(l); }
  /** 通信から: 読んだ状態を、全部の絵の印に足す */
  addLatch(matrix, dir) { for (const l of this.latches) { for (let i = 0; i < 5; i++) l.latch[i] |= matrix[i]; l.dir |= dir; } }

  /** 描画用: 今の中身。own を渡すと、その絵の印を使って消す (描くたびに消す) */
  snapshot(own) {
    const m = this.model;
    if (!own || own === true) return Object.assign({}, m, { latch: [...m.latch], dirLatch: m.dirLatch });
    const s = Object.assign({}, m, { latch: own.latch.map((v, i) => v | m.latch[i]), dirLatch: own.dir | m.dirLatch });
    own.latch.fill(0); own.dir = 0;
    return s;
  }
}

export const hidBit = (r, c) => r * 8 + c;
export const hub = new Hub();

/** ini は UTF-16 (BOM 付き) のことが多い。UTF-8 も読む */
export function decodeText(b) {
  if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b.subarray(3));
  return new TextDecoder('utf-8').decode(b);
}

/** ini を [節] → (キー → 値) に。節とキーは小文字にそろえる */
function parseIni(t) {
  const m = {};
  let cur = null;
  for (const line of t.split(/\r?\n/)) {
    const l = line.trim();
    if (l.startsWith('[') && l.endsWith(']')) { cur = {}; m[l.slice(1, -1).trim().toLowerCase()] = cur; }
    else if (cur) { const eq = l.indexOf('='); if (eq > 0) cur[l.slice(0, eq).trim().toLowerCase()] = l.slice(eq + 1); }
  }
  return m;
}

/** zip を開く (中央ディレクトリを読み、deflate はブラウザの DecompressionStream で戻す) */
export async function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = {};
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    const lnl = dv.getUint16(lho + 26, true), lxl = dv.getUint16(lho + 28, true);
    const data = u8.subarray(lho + 30 + lnl + lxl, lho + 30 + lnl + lxl + csize);
    if (method === 0) out[name] = data;
    else if (method === 8) out[name] = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  return out;
}

/** 圧縮しない zip を作る (PC 版の読み込みは圧縮なしだけを読むため) */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
