// ページの画面 (PC 版 EXE の UI に合わせる。マウスでもタッチでも同じことができるようにする)
//  - ヘッダー: 左に 切断／再接続・並び・小窓 (EXE の配信モードに当たる)、続けて 全部隠す・別名称のセット・キー配置を読み直す、右端に 設定・⋮
//  - 右クリック (タッチは長押し) と ⋮ で同じメニュー
//  - キーをクリック (タップ) すると吹き出し。別名称の入力と「このキーを隠す」もここ
//  - 設定はタブ (EXE の設定画面のタブのうち、ブラウザでできるもの)
import { hub, APP_VERSION, cleanAlias, cleanName, cleanSetName, countChars, hidBit, DEF_COLORS, COLOR_NAMES, MENU_ITEMS, dayKey } from './hub.js';
import { Link, tdOf } from './model.js';
import * as Lb from './labels.js';
import * as P from './proto.js';
import { ViewerView, TD_NAMES, allBits, codeAtBit, drawSheet, sheetPage } from './view.js';
import { loadFonts } from './txt.js';
import { run, kick } from './comm.js';
import { requestDevice, hidSupported } from './hid.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
};
const hex4 = (kc) => '0x' + kc.toString(16).toUpperCase().padStart(4, '0');
const ARR_NAMES = ['横', '縦', '実際の配置'];
const MANUAL_URL = '../gbc24_viewer_manual.html'; // 説明書（ブラウザ版）。このページの 1 つ上の階層に置く

// ============================================================ アイコン
// EXE・Android 版と同じ絵 (24 マスの座標)。読み直す・設定・アンロックは Android 版の形、ほかはこのページが元

const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  plug: svg('<rect x="8.16" y="10.56" width="7.68" height="5.04" rx="1.2" fill="currentColor" stroke="none"/><path d="M10.08 10.56V6M13.92 10.56V6M12 15.6v3.6" stroke-width="1.2"/>'),
  plugOff: svg('<rect x="8.16" y="10.56" width="7.68" height="5.04" rx="1.2" fill="currentColor" stroke="none"/><path d="M10.08 10.56V6M13.92 10.56V6M12 15.6v3.6" stroke-width="1.2"/><path d="M5.04 18.96 18.96 5.04" stroke="var(--warn)" stroke-width="1.44"/>'),
  unlock: svg('<rect x="6.96" y="11.4" width="10.08" height="7.2" rx="1.2" fill="currentColor" stroke="none"/><path d="M11.4 7.5a3.24 4.5 0 0 1 6.48 0v2.1" stroke-width="1.56"/>'),
  hide: '<span class="chr">隠</span>',
  alias: svg('<path d="M4.5 12.2V5.5a1 1 0 0 1 1-1h6.7l7.3 7.3a1 1 0 0 1 0 1.4l-5.9 5.9a1 1 0 0 1-1.4 0z" stroke-width="1.6"/><circle cx="8.6" cy="8.6" r="1.4" fill="currentColor" stroke="none"/>'),
  refresh: svg('<path d="M17.41 13.97A5.76 5.76 0 1 1 15.7 7.59" stroke-width="1.32"/><path d="M17.36 8.98L15.76 5.28L13.44 8.04Z" fill="currentColor" stroke="none"/>'),
  gear: svg('<circle cx="12" cy="12" r="3.6" stroke-width="1.56"/><path d="M16.32 12L18.96 12M15.05 15.05L16.92 16.92M12 16.32L12 18.96M8.95 15.05L7.08 16.92M7.68 12L5.04 12M8.95 8.95L7.08 7.08M12 7.68L12 5.04M15.05 8.95L16.92 7.08" stroke-width="2.04" stroke-linecap="butt"/>'),
  pip: svg('<rect x="3.5" y="5" width="17" height="13" rx="2" stroke-width="1.6"/><rect x="11.5" y="11" width="7" height="5" rx="1" fill="currentColor" stroke="none"/>'),
  rec: svg('<circle cx="12" cy="12" r="7.5" stroke-width="1.6"/><path d="M12 8v4.3l2.8 1.8" stroke-width="1.6"/><path d="M3.6 9.4 4.4 12l2.4-1.3" stroke-width="1.4"/>'),
  stats: svg('<path d="M5 19V12M10 19V6M15 19v-9M20 19v-4" stroke-width="2.4"/>'),
  sheet: svg('<path d="M7 3.8h7l4 4V20H7z" stroke-width="1.5"/><path d="M14 3.8v4h4M9.5 12h6M9.5 15h6" stroke-width="1.4"/>'),
  find: svg('<circle cx="10.5" cy="10.5" r="5.2" stroke-width="1.7"/><path d="M14.4 14.4 19 19" stroke-width="2"/>'),
  menu: svg('<circle cx="12" cy="5.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.6" fill="currentColor" stroke="none"/>'),
};

// ============================================================ 知らせ

let toastT = 0;
function toast(s) {
  const t = $('#toast');
  t.textContent = s;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
hub.onToast = toast;

/** マウスでは title で名前が出る。タッチでは長押しで名前を出す (Android の長押しと同じ) */
function nameOnHold(b, name) {
  let t = 0, shown = false;
  b.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { shown = false; t = setTimeout(() => { shown = true; toast(b.dataset.name || name); }, 500); } });
  const stop = () => clearTimeout(t);
  b.addEventListener('pointerup', stop);
  b.addEventListener('pointerleave', stop);
  b.addEventListener('pointercancel', stop);
  b.addEventListener('click', (e) => { if (shown) { e.stopImmediatePropagation(); e.preventDefault(); shown = false; } }, true);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ============================================================ 窓 (dialog)

const dlg = $('#dlg');
let dlgClose = null;
/** buttons: [{ text, main, danger, act: () => false で閉じない }] */
function dialog(title, body, buttons = [{ text: '閉じる', main: true }], onClose, wide = false) {
  if (dlg.open) dlg.close();
  dlgDone(); // 前の窓の後始末 (close の知らせは次の窓を開いたあとに届くので、ここで済ませる)
  closeBubble(true);
  dlg.classList.toggle('wide', wide);
  document.body.classList.toggle('docked', wide); // 設定は画面の右に寄せて、左に本体が見えるようにする (広い画面だけ。style.css)
  $('#dlgTitle').textContent = title;
  const b = $('#dlgBody');
  b.replaceChildren(...(Array.isArray(body) ? body : [body]));
  const bb = $('#dlgBtns');
  bb.replaceChildren();
  for (const x of buttons) {
    const btn = el('button', { type: 'button', class: (x.main ? 'main' : '') + (x.danger ? ' danger' : '') }, x.text);
    btn.addEventListener('click', () => { if (x.act && x.act() === false) return; dlg.close(); });
    bb.append(btn);
  }
  dlgClose = onClose || null;
  dlg.showModal();
  b.scrollTop = 0;
}
function dlgDone() { const f = dlgClose; dlgClose = null; if (f) f(); }
dlg.addEventListener('close', () => { if (!dlg.open) { document.body.classList.remove('docked'); dlgDone(); } }); // 開いていれば、前の窓の遅れた知らせなので何もしない
const sec = (t) => el('div', { class: 'sec' }, t);
const note = (t) => el('div', { class: 'note' }, t);
const p = (t) => el('p', {}, t);
const rowKV = (h, v) => el('div', { class: 'row' }, el('div', { class: 'h' }, h), el('div', { class: 'v' }, v));
const btn = (t, f, cls = '') => el('button', { type: 'button', class: 'btn ' + cls, onclick: f }, t);

function check(label, on, set) {
  const i = el('input', { type: 'checkbox' });
  i.checked = on;
  i.addEventListener('change', () => { set(i.checked); hub.save(); });
  return el('label', { class: 'ck' }, i, el('span', {}, label));
}
function choice(head, items, sel, set) {
  const name = 'r' + Math.random().toString(36).slice(2);
  const box = el('div', { class: 'radios', role: 'radiogroup', 'aria-label': head });
  items.forEach((t, i) => {
    const r = el('input', { type: 'radio', name });
    r.checked = i === sel;
    r.addEventListener('change', () => { if (r.checked) { set(i); hub.save(); } });
    box.append(el('label', {}, r, t));
  });
  return el('div', { class: 'field' }, el('div', { class: 'h' }, head), box);
}
function slider(head, min, max, step, val, fmt, set) {
  const v = el('span', { class: 'val' }, fmt(val));
  const s = el('input', { type: 'range', min, max, step, value: val, 'aria-label': head });
  s.addEventListener('input', () => { v.textContent = fmt(Number(s.value)); set(Number(s.value)); hub.notifyChanged(); });
  s.addEventListener('change', () => hub.save());
  return el('div', { class: 'field' }, el('div', { class: 'h' }, head, '：', v), s);
}

// ============================================================ ヘッダー

const ARR_OF_SEG = [2, 1, 0]; // 実・縦・横 → 設定の値 (2 実際 / 1 縦 / 0 横)。EXE と同じ順
const H = {};
/**
 * 1 文字のボタン (「隠」・実・縦・横) の字を、箱の真ん中に置く。
 * 字は行の高さで置くと書体ごとに上下へずれるので、字の形 (インク) の上下左右を測って、その真ん中を箱の真ん中に合わせる。
 * ratio: 字の大きさ = 箱の高さ × ratio。箱の大きさや書体が変わったら置き直す
 */
function centerGlyph(b, ch, ratio, weight) {
  const doc = b.ownerDocument, win = doc.defaultView;
  const put = () => {
    const W = b.clientWidth, Hh = b.clientHeight;
    if (!W || !Hh) return;
    const fs = Math.round(Hh * ratio * 100) / 100;
    const c = doc.createElement('canvas').getContext('2d');
    c.font = weight + ' ' + fs + 'px ' + win.getComputedStyle(b).fontFamily;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const m = c.measureText(ch);
    const x = W / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
    const y = Hh / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    b.innerHTML = '<svg class="gl" aria-hidden="true" viewBox="0 0 ' + W + ' ' + Hh + '" style="width:' + W + 'px;height:' + Hh + 'px;display:block;flex:none;overflow:visible;pointer-events:none">'
      + '<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" font-size="' + fs + '"' + (weight >= 700 ? ' font-weight="700"' : '') + ' fill="currentColor">' + ch + '</text></svg>';
  };
  put();
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(put);
  if (win.ResizeObserver) new win.ResizeObserver(put).observe(b);
}
const CHR_RATIO = 0.67 * 34 / 32; // 「隠」は箱 (縁を含む) の 0.67 倍。中の高さ (縁を除く) に対する割合に直す
const SEG_RATIO = 14 / 30, SEG_RATIO_PIP = 13 / 22; // 実・縦・横 (字の大きさは前と同じ: ページ 14px・小窓 13px)

function iconBtn(key, name, f, extra = '') {
  const b = el('button', { type: 'button', class: 'icon ' + extra, title: name, 'aria-label': name });
  if (key === 'hide') centerGlyph(b, '隠', CHR_RATIO, 700);
  else b.innerHTML = ICON[key];
  b.addEventListener('click', f);
  nameOnHold(b, name);
  return b;
}

function buildHeader() {
  const tools = $('#tools');
  H.unlock = iconBtn('unlock', 'Vial のアンロック…', () => { hub.reqUnlock = true; toast('水色の枠のキーを押し続けてください'); }, 'unlock');
  H.conn = iconBtn('plug', '切断する', () => toggleConn());
  if (!hidSupported()) H.conn.hidden = true;
  H.seg = el('div', { class: 'seg', role: 'group', 'aria-label': '並び' });
  H.segBtns = ['実', '縦', '横'].map((t, i) => {
    const name = '並び：' + ARR_NAMES[ARR_OF_SEG[i]];
    const b = el('button', { type: 'button', title: name, 'aria-label': name }, t);
    b.addEventListener('click', () => { hub.arr = ARR_OF_SEG[i]; hub.save(); });
    nameOnHold(b, name);
    H.seg.append(b);
    centerGlyph(b, t, SEG_RATIO, 500);
    return b;
  });
  H.pip = iconBtn('pip', '小窓で表示（配信モード）', () => togglePip());
  if (!('documentPictureInPicture' in window)) H.pip.hidden = true;
  H.hide = iconBtn('hide', '全部隠す', () => { hub.hideAll = !hub.hideAll; hub.save(); });
  H.alias = iconBtn('alias', '別名称のセット', (e) => openMenu(setMenuItems(), e.currentTarget));
  H.rec = iconBtn('rec', '過去のキー配置', (e) => openMenu(recMenuItems(), e.currentTarget));
  H.find = iconBtn('find', 'キー配置から探す（Ctrl+F）', () => toggleFind());
  H.stats = iconBtn('stats', 'よく押すキー', () => toggleStats());
  H.sheet = iconBtn('sheet', '早見表を書き出す', () => showSettings('sheet'));
  H.reload = iconBtn('refresh', 'キー配置を読み直す', () => reloadKeymap());
  // EXE の「全部ヘッダー」の並び: 全部隠す・別名称・過去のキー配置・探す・よく押すキー・早見表・キー配置を読み直す
  H.sep = el('span', { class: 'sep' });
  tools.append(H.unlock, H.conn, H.seg, H.pip, H.sep);
  layoutHeader();
  const right = $('#right');
  H.gear = iconBtn('gear', '設定', () => showSettings());
  H.menu = iconBtn('menu', 'メニュー（右クリックと同じ）', (e) => { e.stopPropagation(); toggleMenu(mainMenuItems(), e.currentTarget); });
  H.menu.setAttribute('aria-haspopup', 'menu');
  right.append(H.gear, H.menu);
}

/** 並べ替えられるボタンを、設定の並びで置き直す (出さない物は消す)。固定の物 (アンロック・並び・小窓) は左、設定・メニューは右のまま */
function layoutHeader() {
  const key = hub.menuOrder.join() + '|' + hub.menuHideHdr.join();
  if (H.laid === key) return;
  H.laid = key;
  const byKey = { hide: H.hide, alias: H.alias, rec: H.rec, find: H.find, stats: H.stats, sheet: H.sheet, reload: H.reload };
  let any = false;
  for (const k of hub.menuOrder) {
    const b = byKey[k], show = hub.menuShown(k, true);
    b.hidden = !show;
    any = any || show;
    $('#tools').append(b);
  }
  H.sep.hidden = !any;
}

function updateHeader() {
  layoutHeader();
  const l = hub.model.link;
  H.unlock.hidden = l !== Link.LOCKED;
  const cn = hub.manualOff ? '再接続する' : '切断する'; // 切断中は赤い斜めの線 (薄くはしない。EXE・Android 版と同じ)
  H.conn.innerHTML = ICON[hub.manualOff ? 'plugOff' : 'plug'];
  H.conn.title = cn; H.conn.dataset.name = cn; H.conn.setAttribute('aria-label', cn);
  H.conn.classList.toggle('off', hub.demo);
  H.hide.classList.toggle('on', hub.hideAll); // オンは橙、オフは普通 (EXE と同じ)
  H.hide.setAttribute('aria-pressed', String(hub.hideAll));
  H.reload.classList.toggle('off', l !== Link.OK);
  const an = '別名称のセット：' + hub.currentSetName();
  H.alias.title = an; H.alias.dataset.name = an; H.alias.setAttribute('aria-label', an);
  H.segBtns.forEach((b, i) => { const on = ARR_OF_SEG[i] === hub.arr; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  H.pip.classList.toggle('on', !!pipWin);
  H.find.classList.toggle('on', !!board?.find);
  H.stats.classList.toggle('on', !!board?.stats);
  H.rec.classList.toggle('on', !!board?.rec);
  const pn = pipWin ? '小窓を閉じる' : '小窓で表示（配信モード）';
  H.pip.title = pn; H.pip.dataset.name = pn; H.pip.setAttribute('aria-label', pn);
}

let shownKey = null;
function refresh() {
  const l = hub.model.link;
  const key = [l, hub.manualOff, hub.hideAll, hub.arr, hub.demo, hub.devicePresent, !!pipWin, hub.currentSetName(), !!board?.find, !!board?.stats, !!board?.rec, hub.menuOrder.join(), hub.menuHideHdr.join()].join('/');
  if (key !== shownKey) {
    shownKey = key;
    const names = { OK: '', DEMO: 'デモ', LOCKED: 'ロック中', UNLOCKING: 'アンロック中', CONNECTING: '読み取り中', OFF: '切断中', NO_WEBHID: '未対応のブラウザ' };
    const s = names[l] !== undefined ? names[l] : '未接続';
    $('#title').textContent = 'GBC24 Viewer' + (s ? '・' + s : '') + (hub.hideAll ? '・隠' : '');
    document.title = 'GBC24 Viewer' + (s ? '（' + s + '）' : '');
    updateHeader();
  }
  sizeBoard();
}

/** 切断する／再接続する: Remap・Vial で書き込む間、GBC24 との通信を止める (ページを開き直すと、つなぐ側に戻る) */
function toggleConn() {
  if (hub.demo) { toast('デモ表示の間は使えません'); return; }
  hub.manualOff = !hub.manualOff;
  kick();
  hub.notifyChanged();
  toast(hub.manualOff ? '切断しました（Remap で書き込めます）' : '再接続します');
}

function reloadKeymap() {
  if (hub.model.link !== Link.OK) { toast('GBC24 とつながっていないので、読み直せません'); return; }
  hub.reqReload = true; kick();
  toast('キー配置を読み直します');
}

// ============================================================ メニュー (右クリック・長押し・⋮ で同じ)

/** 項目: { text, act, check?, radio?, disabled? } / { head } / { sep } */
function mainMenuItems() {
  const canDemo = hub.demo || !hub.devicePresent;
  const items = [];
  if (hub.model.link === Link.LOCKED) items.push({ text: 'Vial のアンロック…', act: () => { hub.reqUnlock = true; toast('水色の枠のキーを押し続けてください'); } }, { sep: true });
  if (hidSupported()) items.push({ text: hub.manualOff ? '再接続する' : '切断する', disabled: hub.demo, act: () => toggleConn() }, { sep: true });
  items.push({ head: '並び' });
  for (const a of [2, 1, 0]) items.push({ text: ARR_NAMES[a], radio: hub.arr === a, act: () => { hub.arr = a; hub.save(); } });
  items.push({ sep: true });
  if ('documentPictureInPicture' in window) items.push({ text: pipWin ? '小窓を閉じる' : '小窓で表示（配信モード）', act: () => togglePip() });
  // 並べ替えられる物: ヘッダーと同じ並びで出す (設定でメニューに出さない物は除く)。見出しの付くまとまり (別名称のセット・過去のキー配置) は線で区切る
  const block = {
    hide: () => [{ text: '全部隠す', check: hub.hideAll, act: () => { hub.hideAll = !hub.hideAll; hub.save(); } }],
    alias: () => [{ head: '別名称のセット' }, ...setMenuItems().filter((x) => !x.head && !x.sep)],
    rec: () => recMenuItems(),
    find: () => [{ text: 'キー配置から探す…（Ctrl+F）', check: !!board?.find, act: () => toggleFind() }],
    stats: () => [{ text: 'よく押すキーを表示', check: !!board?.stats, act: () => toggleStats() }],
    sheet: () => [{ text: '早見表を書き出す…', act: () => showSettings('sheet') }],
    reload: () => [{ text: 'キー配置を読み直す', disabled: hub.model.link !== Link.OK, act: () => reloadKeymap() }],
  };
  const sepOnce = () => { if (items.length && !items[items.length - 1].sep) items.push({ sep: true }); };
  for (const k of hub.menuOrder) {
    if (!hub.menuShown(k, false)) continue;
    const b = block[k]();
    if (b[0].head) { sepOnce(); items.push(...b); items.push({ sep: true }); } else items.push(...b);
  }
  sepOnce();
  if (hidSupported()) items.push({ text: 'GBC24 を選ぶ…', act: () => pickDevice() });
  items.push({ text: canDemo ? 'デモ表示' : 'デモ表示（GBC24 を外すと使えます）', check: hub.demo && !hub.demoTrackball, disabled: !canDemo, act: () => setDemo(false) });
  items.push({ text: 'デモ表示（トラックボール）', check: hub.demo && hub.demoTrackball, disabled: !canDemo, act: () => setDemo(true) });
  items.push({ sep: true }, { text: '設定…', act: () => showSettings() });
  return items;
}

function recMenuItems() {
  const items = [{ head: '過去のキー配置' }];
  hub.recs.slice(0, 15).forEach((r, i) => items.push({ text: recTitle(r), radio: board?.rec === r, act: () => openRec(r) }));
  if (!hub.recs.length) items.push({ text: '（記録はまだありません）', disabled: true, act: () => {} });
  items.push({ text: '今のキー配置を保存…', disabled: !hub.model.keymapValid || hub.model.link === Link.DEMO, act: () => showSettings('recs', true) });
  items.push({ text: '記録の一覧…', act: () => showSettings('recs') });
  return items;
}
const recWhen = (r) => r.time.replace('T', ' ').slice(0, 16);
const recTitle = (r) => recWhen(r) + (r.name ? '　' + r.name : '') + (r.manual ? '' : '（自動）');

function setMenuItems() {
  return [{ head: '別名称のセット' }, ...hub.setNames().map((n, i) => ({ text: n + '（' + hub.setSize(i) + ' 件）', radio: i === hub.currentSet(), act: () => { hub.useSet(i); toast('「' + n + '」を使います'); } })),
    { sep: true }, { text: '別名称の設定…', act: () => showSettings('names') }];
}

let menuFor = null;
function openMenu(items, anchor, x, y) {
  const m = $('#menu');
  m.replaceChildren();
  for (const it of items) {
    if (it.sep) { m.append(el('hr')); continue; }
    if (it.head) { m.append(el('div', { class: 'mhead' }, it.head)); continue; }
    const mark = it.radio !== undefined ? (it.radio ? '●' : '') : (it.check !== undefined ? (it.check ? '✓' : '') : '');
    const role = it.radio !== undefined ? 'menuitemradio' : (it.check !== undefined ? 'menuitemcheckbox' : 'menuitem');
    const b = el('button', { type: 'button', role, disabled: !!it.disabled }, el('span', { class: 'chk' }, mark), it.text);
    if (it.radio !== undefined || it.check !== undefined) b.setAttribute('aria-checked', String(!!(it.radio || it.check)));
    b.addEventListener('click', () => { closeMenu(); it.act(); });
    m.append(b);
  }
  m.hidden = false;
  menuFor = anchor || null;
  const vw = window.innerWidth, vh = window.innerHeight;
  const mw = m.offsetWidth, mh = m.offsetHeight;
  let left, top;
  if (anchor) { const r = anchor.getBoundingClientRect(); left = r.right - mw; top = r.bottom + 4; if (left < 8) left = r.left; }
  else { left = x; top = y; }
  left = Math.max(8, Math.min(left, vw - mw - 8));
  if (top + mh > vh - 8) top = Math.max(8, (anchor ? anchor.getBoundingClientRect().top - mh - 4 : vh - mh - 8));
  m.style.left = left + 'px'; m.style.top = top + 'px';
}
function toggleMenu(items, anchor) { if (!$('#menu').hidden && menuFor === anchor) closeMenu(); else openMenu(items, anchor); }
function closeMenu() { $('#menu').hidden = true; menuFor = null; }
document.addEventListener('pointerdown', (e) => { if (!$('#menu').hidden && !$('#menu').contains(e.target) && !(menuFor && menuFor.contains(e.target))) closeMenu(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#menu').hidden) { closeMenu(); return; }
  if (bubble) { closeBubble(false); return; }
  if (dlg.open) return;
  if (board?.find) closeFind();
  else if (board?.stats) closeStats();
  else if (board?.rec) closeRec();
});
// Ctrl+F (Mac は ⌘F): キー配置から探す
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f' && !dlg.open) { e.preventDefault(); openFind(); }
});
// 本体の絵の上の右クリック (タッチでは長押し) でメニュー
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input, textarea, #bubble, dialog')) return;
  e.preventDefault();
  closeBubble(true);
  openMenu(mainMenuItems(), null, e.clientX, e.clientY);
  if (board) board.cancelTap();
});

function setDemo(tb) {
  const on = !(hub.demo && hub.demoTrackball === tb);
  if (on && !hub.demo && hub.devicePresent) { toast('GBC24 がつながっている間は、デモ表示は使えません'); return; }
  hub.demoTrackball = tb;
  hub.demo = on;
  kick();
  hub.notifyChanged();
}

async function pickDevice() {
  if (!hidSupported()) { showNoWebHid(); return; }
  const d = await requestDevice();
  if (d) { kick(); toast('GBC24 につなぎます'); }
  else showConnectHelp();
}

// ============================================================ キー配置から探す (EXE の帯。本体の上に出す)

/** 帯は 1 つだけ開く (探す・よく押すキー・過去のキー配置) */
function closeBands(except) {
  if (except !== 'find' && board.find) closeFind();
  if (except !== 'stats' && board.stats) closeStats();
  if (except !== 'rec' && board.rec) closeRec();
}
function bandShow(kind, ...kids) {
  const b = $('#band');
  b.dataset.kind = kind;
  b.replaceChildren(...kids);
  b.hidden = false;
  shownKey = null; refresh();
}
function bandHide() { const b = $('#band'); b.hidden = true; b.replaceChildren(); delete b.dataset.kind; shownKey = null; refresh(); }

function openFind() {
  closeBubble(true);
  closeBands('find');
  if (!board.find) {
    board.find = { q: '', cur: -1 };
    const inp = el('input', { type: 'text', id: 'findq', placeholder: '「Ctrl+Z」「戻る」など（キーの名前と別名称で探します）', 'aria-label': 'キー配置から探す', autocomplete: 'off' });
    const res = el('span', { class: 'fres', 'aria-live': 'polite' });
    const x = el('button', { type: 'button', class: 'icon small', title: '閉じる（Esc）', 'aria-label': '探すのをやめる' }, '✕');
    x.addEventListener('click', () => closeFind());
    inp.addEventListener('input', () => { board.find.q = inp.value; board.find.cur = -1; board.invalidate(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); board.findNext(); }
      if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
    });
    bandShow('find', el('span', { class: 'flabel' }, ICON_SPAN('find'), '探す'), inp, res, x);
  }
  $('#findq').focus();
  $('#findq').select();
}
function closeFind() {
  if (!board.find) return;
  board.find = null;
  board.follow = true;
  bandHide();
  board.invalidate();
}

// ---- よく押すキー (帯: 期間・色の見本・合計と、よく押す順の上位 5 つ)
function toggleStats() { if (board.stats) closeStats(); else openStats(); }
function openStats() {
  closeBubble(true);
  closeBands('stats');
  board.stats = { period: 0 };
  const per = el('div', { class: 'radios', role: 'radiogroup', 'aria-label': '期間' });
  ['今日', '7 日', '全部'].forEach((t, i) => {
    const r = el('input', { type: 'radio', name: 'statp' });
    r.checked = i === 0;
    r.addEventListener('change', () => { if (r.checked) { board.stats.period = i; updateStatsBand(); board.invalidate(); } });
    per.append(el('label', {}, r, t));
  });
  const x = el('button', { type: 'button', class: 'icon small', title: '閉じる（Esc）', 'aria-label': 'よく押すキーを閉じる' }, '✕');
  x.addEventListener('click', () => closeStats());
  bandShow('stats', el('span', { class: 'flabel' }, ICON_SPAN('stats'), 'よく押すキー'), per,
    el('span', { class: 'legend' }, '少ない', el('span', { class: 'grad' }), '多い'), el('span', { class: 'ftot' }), x, el('div', { class: 'ftop' }));
  updateStatsBand();
  board.invalidate();
}
function closeStats() { if (!board.stats) return; board.stats = null; bandHide(); board.invalidate(); }
function updateStatsBand() {
  if (!board?.stats) return;
  const sum = hub.statsSum(board.stats.period);
  const tot = sum.reduce((a, b) => a + b, 0);
  $('#band .ftot').textContent = '合計 ' + tot.toLocaleString() + ' 回' + (hub.statsSince ? '（' + hub.statsSince + ' から）' : '') + (hub.statsOn ? '' : '　集計はオフです');
  const m = hub.model;
  const top = sum.map((n, bit) => [n, bit]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 5);
  const box = $('#band .ftop');
  box.replaceChildren();
  if (!top.length) { box.append(el('span', { class: 'note' }, 'まだ回数がありません（GBC24 のキーを押すと数えます。デモ表示は数えません）')); return; }
  const posOf = (bit) => (bit === 40 ? 'ダイヤル 左回転' : bit === 41 ? 'ダイヤル 右回転' : Lb.posText(bit >> 3, bit & 7));
  top.forEach(([n, bit], i) => {
    const kc = m.keymapValid ? codeAtBit(m, Math.min(board.viewShown, m.layerCount - 1), bit) : 0;
    const name = kc > 1 ? (hub.aliasOf(kc)?.replace(/\n/g, ' ') || Lb.keyText(kc)) : posOf(bit);
    box.append(el('span', { class: 'topi' }, el('b', {}, (i + 1) + '. ' + name), el('span', { class: 'note' }, ' ' + posOf(bit)), el('span', { class: 'cntn' }, ' ' + n.toLocaleString() + ' 回')));
  });
}

// ---- 過去のキー配置 (帯: 表示中の記録・今と違うキーの数・今に戻る・違うキーの一覧)
function openRec(r) {
  closeBubble(true);
  closeBands('rec');
  board.rec = r;
  const back = el('button', { type: 'button', class: 'btn' }, '今に戻る');
  back.addEventListener('click', () => closeRec());
  bandShow('rec', el('span', { class: 'flabel' }, ICON_SPAN('rec'), '記録を表示中'), el('span', { class: 'rtitle' }, recWhen(r) + (r.name ? '　' + r.name : '') + (r.memo ? '　' + r.memo : '')),
    el('span', { class: 'ftot' }), back, el('div', { class: 'ftop' }));
  updateRecBand();
  board.invalidate();
}
function closeRec() { if (!board.rec) return; board.rec = null; board.follow = true; bandHide(); board.invalidate(); }
function updateRecBand() {
  if (!board?.rec) return;
  const r = board.rec, m = hub.model;
  if (!m.keymapValid) { $('#band .ftot').textContent = '今のキー配置を読むと、違うキーを比べられます'; $('#band .ftop').replaceChildren(); return; }
  const now = hub.recFromModel(m, false), bits = allBits();
  const diffs = [];
  for (let l = 0; l < Math.max(r.layers, now.layers); l++)
    for (const bit of bits) {
      const a = l < r.layers ? r.km[l][bit] : 0, b = l < now.layers ? now.km[l][bit] : 0;
      if (a !== b) diffs.push([l, bit, a, b]);
    }
  $('#band .ftot').textContent = '今と違うキー ' + diffs.length + ' 個';
  const box = $('#band .ftop');
  box.replaceChildren();
  const posOf = (bit) => (bit === 40 ? 'ダイヤル 左回転' : bit === 41 ? 'ダイヤル 右回転' : Lb.posText(bit >> 3, bit & 7));
  const nm = (kc) => (kc === 0 ? 'なし' : kc === 1 ? '透過' : Lb.keyText(kc));
  for (const [l, bit, a, b] of diffs.slice(0, 40)) box.append(el('div', { class: 'diffi' }, hub.layerTitle(l) + '　' + posOf(bit) + '：', el('b', {}, nm(a)), ' → ', el('b', {}, nm(b))));
  if (diffs.length > 40) box.append(el('div', { class: 'note' }, 'ほか ' + (diffs.length - 40) + ' 個'));
}
function toggleFind() { if (board.find) closeFind(); else openFind(); }
const ICON_SPAN = (k) => { const s = el('span', { class: 'ficon' }); s.innerHTML = ICON[k]; return s; };
/** 帯の結果の文 (描くたびに見直す) */
function updateFindText() {
  if (!board?.find) return;
  const res = $('#band .fres');
  if (!res) return;
  const q = board.find.q.trim();
  const m = hub.model;
  let t = '', warn = false;
  if (!q) t = '';
  else if (!m.keymapValid) t = 'キー配置を読んでから探せます';
  else if (!board.findHits.length) { t = '見つかりません'; warn = true; }
  else {
    t = '全部で ' + board.findHits.length + ' 件（' + Array.from({ length: Math.min(4, m.layerCount) }, (_, l) => l + '：' + board.findCount[l]).join('・') + '）';
    if (board.findHits.length > 1) t += '　Enter で次へ';
  }
  res.textContent = t;
  res.classList.toggle('warn', warn);
}

// ============================================================ 本体の絵 (ページ)

let board;
function sizeBoard() {
  if (!board) return;
  const st = $('#stage');
  const band = $('#band');
  const W = st.clientWidth - 12, Hh = st.clientHeight - 12 - (band.hidden ? 0 : band.offsetHeight + 6);
  if (W <= 0 || Hh <= 0) return;
  const asp = board.aspect();
  let w = W, h = w * asp;
  if (h > Hh) { h = Hh; w = h / asp; }
  const c = $('#board');
  c.style.width = Math.floor(w) + 'px';
  c.style.height = Math.floor(h) + 'px';
  $('#band').style.width = Math.max(Math.floor(w), Math.min(W, 520)) + 'px';
}

// ============================================================ 吹き出し (EXE の通常モードの吹き出し)

function codeWords(m, kc) {
  if (kc === 0x0000) return 'なし（未設定）';
  if (kc === 0x0001) return '透過';
  if (kc >= 0x5700 && kc <= 0x57FF && hub.aliasOf(kc) == null) {
    const t = tdOf(m, kc);
    if (t.valid) {
      const lb = Lb.keyLabel(kc, t);
      let s = lb.top.map((x) => x + '+').join('') + Lb.lineText(lb);
      if (lb.sub.length) s += '（' + lb.sub.join('') + '）';
      return s;
    }
  }
  const a = hub.aliasOf(kc);
  let t = a != null ? a.replace(/\n/g, ' ') : Lb.keyText(kc);
  if (a == null && kc >= 0x2000 && kc <= 0x4FFF && (kc & 0xFF) !== 0)
    t += '（長押し ' + (kc < 0x4000 ? Lb.modWords((kc >> 8) & 0x1F, '+') : 'L' + ((kc >> 8) & 0xF)) + '）';
  return t;
}

function macroWords(m, idx) {
  const out = [];
  const b8 = m.macroBuf;
  let i = 0, n = 0;
  while (i < m.macroLen && n < idx) if (b8[i++] === 0) n++;
  if (n < idx || i >= m.macroLen) return out;
  let text = '';
  const flush = () => { if (text) { out.push('「' + text + '」と打つ'); text = ''; } };
  while (i < m.macroLen && b8[i] !== 0 && out.length < 40) {
    const b = b8[i++];
    if (b === 1 && i < m.macroLen) {
      const act = b8[i++];
      flush();
      if (act >= 1 && act <= 3 && i < m.macroLen) {
        const kc = b8[i++];
        out.push(Lb.keyText(kc) + (act === 1 ? ' を押す' : act === 2 ? ' を押したままにする' : ' を離す'));
      } else if (act === 4 && !m.isVial) { // QMK 版: 待つ時間は数字と「|」(例 100|)
        let num = '';
        while (i < m.macroLen && b8[i] >= 0x30 && b8[i] <= 0x39 && num.length < 4) num += String.fromCharCode(b8[i++]);
        if (i >= m.macroLen || b8[i] !== 0x7C) break;
        i++;
        out.push((Number(num) / 1000).toFixed(2) + ' 秒待つ');
      } else if (act === 4 && i + 1 < m.macroLen) { // Vial 版: 2 バイト
        const ms = (b8[i] - 1) + (b8[i + 1] - 1) * 255;
        i += 2;
        out.push((ms / 1000).toFixed(2) + ' 秒待つ');
      } else if (act >= 5 && act <= 7 && i + 1 < m.macroLen) {
        let kc = b8[i] | (b8[i + 1] << 8);
        if (kc > 0xFF00) kc = (kc & 0xFF) << 8;
        i += 2;
        out.push(Lb.keyText(kc) + (act === 5 ? ' を押す' : act === 6 ? ' を押したままにする' : ' を離す'));
      } else break;
    } else if (b >= 0x20 && b < 0x7F) text += String.fromCharCode(b);
    else if (b === 10) { flush(); out.push('改行を打つ'); }
    else if (b === 9) { flush(); out.push('Tab を打つ'); }
  }
  flush();
  return out;
}

const rawCode = (m, layer, row, col, enc) => { const l = Math.min(layer, m.layerCount - 1); return enc >= 0 ? m.enc[l][enc] : m.keymap[l][row][col]; };

/** キーの内容の書き方 (吹き出しと設定の一覧で同じ) */
function assignText(m, kc) {
  if (kc === 0) return 'なし（未設定）';
  const lb = Lb.keyLabel(kc, tdOf(m, kc));
  let s = lb.top.map((t) => t + '+').join('') + Lb.lineText(lb);
  if (lb.sub.length) s += '（' + lb.sub.join('') + '）';
  return s;
}

/** 別名称の入力欄 (8 文字・2 行。Shift+Enter で改行、Enter で確定、変換中の Enter は確定にしない) */
function aliasInput(initial, onEnter) {
  const ta = el('textarea', { rows: 2, 'aria-label': '別名称', placeholder: '別名称なし（8 文字・2 行まで）' });
  ta.value = initial || '';
  const nt = el('span', { class: 'cnt' });
  const upd = () => {
    const raw = ta.value;
    const r = cleanAlias(raw);
    let fixed = r.text;
    if (raw.endsWith('\n') && !fixed.includes('\n') && fixed) fixed += '\n'; // 入力中は末尾の改行を残す (2 行目を打てるように)
    if (fixed !== raw && r.why) { const pos = ta.selectionStart; ta.value = fixed; ta.selectionStart = ta.selectionEnd = Math.min(pos, fixed.length); }
    nt.className = 'cnt' + (r.why ? ' warn' : '');
    nt.textContent = (r.why ? r.why + '　' : '') + countChars(ta.value) + ' / 8';
  };
  ta.addEventListener('input', (e) => { if (!e.isComposing) upd(); });
  ta.addEventListener('compositionend', upd);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); onEnter?.(); }
  });
  upd();
  return { ta, nt, value: () => cleanAlias(ta.value).text };
}

let bubble = null; // { el, commit }

/** 吹き出しを閉じる。commit = true なら入力した別名称を確定する (外をクリック)。Esc は取り消し */
function closeBubble(commit) {
  if (!bubble) return;
  const b = bubble;
  bubble = null;
  if (commit) b.commit();
  b.el.remove();
}

function showBubble(layer, row, col, enc, rect) {
  closeBubble(true);
  const m = hub.snapshot(false);
  if (!m.keymapValid) { toast('まだキー配置を読んでいません'); return; }
  const lay = Math.min(layer, m.layerCount - 1);
  let from = lay;
  let code = rawCode(m, lay, row, col, enc);
  while (code === 0x0001 && from > 0) code = rawCode(m, --from, row, col, enc);
  const kc = code;
  const bit = enc >= 0 ? 40 + enc : hidBit(row, col);
  const pos = enc >= 0 ? (enc === 1 ? 'ダイヤル 右回転' : 'ダイヤル 左回転') : (row === 4 && col === 2 ? 'ダイヤル 押込' : Lb.posText(row, col));

  const body = el('div', { class: 'bbody' });
  let assign = assignText(m, kc);
  const al = hub.aliasOf(kc);
  if (al) assign = al.replace(/\n/g, ' ') + '（' + assign + '）';
  if (rawCode(m, lay, row, col, enc) === 0x0001) assign += '\n透過（レイヤー' + from + ' のキーが効きます）';
  body.append(rowKV(hub.layerTitle(lay) + ' のキー配置', assign));
  const q = Lb.qmkName(kc);
  body.append(rowKV('キーコード', hex4(kc) + (q ? '・' + q : '')));
  if (kc >= 0x2000 && kc <= 0x4FFF) {
    body.append(rowKV('押したとき', (kc & 0xFF) ? Lb.keyText(kc & 0xFF) : 'なし'));
    body.append(rowKV('長押し', kc < 0x4000 ? Lb.modWords((kc >> 8) & 0x1F, '+') : 'レイヤー' + ((kc >> 8) & 0xF) + '（押している間）'));
  }
  if (kc >= 0x5700 && kc <= 0x57FF) {
    const n = kc & 0xFF;
    let s = TD_NAMES.map((name, i) => name + '：' + (n < m.tdCount ? codeWords(m, m.td[n][i]) : '—')).join('\n');
    if (n < m.tdCount) s += '\n判定の時間 ' + m.td[n][4] + ' ms';
    body.append(rowKV('タップダンス TD ' + n, s));
  }
  if (kc >= 0x7700 && kc <= 0x777F) {
    const steps = macroWords(m, kc & 0xFF);
    if (!steps.length) steps.push((kc & 0xFF) < m.macroCount ? '（空のマクロです）' : '（このファームからは中身を読めません）');
    body.append(rowKV('マクロ M' + (kc & 0x7F), steps.join('\n')));
  }
  const nl = Math.min(m.layerCount, 4);
  body.append(el('details', { class: 'others' }, el('summary', {}, '他のレイヤー'),
    el('div', { class: 'v' }, Array.from({ length: nl }, (_, l) => hub.layerTitle(l) + '　' + codeWords(m, rawCode(m, l, row, col, enc))).join('\n'))));

  // 別名称 (キーコードごと。同じキーコードなら、どのキーでも同じ名前で出る)
  const canAlias = kc !== 0x0000 && kc !== 0x0001;
  let ai = null;
  if (canAlias) {
    ai = aliasInput(hub.aliasOf(kc) || '', () => closeBubble(true));
    body.append(el('div', { class: 'field' }, el('div', { class: 'h' }, '別名称（' + assignText(m, kc) + ' に付ける）'), ai.ta, ai.nt,
      el('div', { class: 'note' }, 'Enter で確定・Shift+Enter で改行・Esc で取り消し')));
  } else body.append(note('未設定・透過には別名称を付けられません'));
  const hid = el('input', { type: 'checkbox' });
  hid.checked = hub.isHid(lay, bit);
  hid.addEventListener('change', () => hub.setHid(lay, bit, hid.checked));
  body.append(el('label', { class: 'ck' }, hid, el('span', {}, 'このキーを隠す（レイヤー' + lay + '）')));

  const close = el('button', { type: 'button', class: 'bclose', 'aria-label': '閉じる', title: '閉じる', onclick: () => closeBubble(true) }, '✕');
  const box = el('div', { id: 'bubble', role: 'dialog', 'aria-label': pos }, el('div', { class: 'bhead' }, el('span', {}, pos), close), body);
  document.body.append(box);
  bubble = { el: box, commit: () => { if (ai) { const v = ai.value(); if ((hub.aliasOf(kc) || '') !== v) hub.setAlias(kc, v); } } };

  // 置き場所: 部品の右 → 左 → 下 → 上。狭い画面 (スマホ) では画面の下に出す
  const vw = window.innerWidth, vh = window.innerHeight;
  if (vw < 600) box.classList.add('sheet');
  else {
    const bw = box.offsetWidth, bh = box.offsetHeight, g = 10;
    let left, top;
    if (rect.right + g + bw <= vw - 8) { left = rect.right + g; top = rect.top; }
    else if (rect.left - g - bw >= 8) { left = rect.left - g - bw; top = rect.top; }
    else { left = rect.left + rect.width / 2 - bw / 2; top = rect.bottom + g; if (top + bh > vh - 8) top = rect.top - g - bh; }
    left = Math.max(8, Math.min(left, vw - bw - 8));
    top = Math.max(8, Math.min(top, vh - bh - 8));
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }
  if (ai && window.matchMedia('(pointer: fine)').matches) ai.ta.focus({ preventScroll: true });
}

// 吹き出しの外を押したら確定して閉じる (本体のキーを押したときは、その吹き出しに替わる)
document.addEventListener('pointerdown', (e) => {
  if (bubble && !bubble.el.contains(e.target) && e.target.id !== 'board') closeBubble(true);
}, true);

// ============================================================ 設定 (EXE の設定画面のタブのうち、ブラウザでできるもの)

let lastTab = 'view';
let tabArg = null;
function showSettings(tab, arg) {
  tabArg = arg ?? null;
  closeMenu();
  const tabs = [
    ['view', '通常の表示'], ['pip', '小窓の表示'], ['color', '色'], ['names', 'レイヤーとキーの名前'], ['menu', 'ボタンの並び'], ['light', '光・ダイヤル・接続'],
    ['recs', '過去のキー配置'], ['sheet', '早見表'], ['stats', 'よく押すキー'], ['about', 'このページについて'],
  ];
  if (tab) lastTab = tab;
  const nav = el('div', { class: 'tabs', role: 'tablist' });
  const pane = el('div', { class: 'pane', role: 'tabpanel' });
  let cleanup = null;
  const open = (k) => {
    cleanup?.(); cleanup = null;
    lastTab = k;
    for (const b of nav.children) { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    pane.replaceChildren();
    cleanup = ({ view: tabView, pip: tabPip, color: tabColor, names: tabNames, menu: tabMenu, light: tabLight, recs: tabRecs, sheet: tabSheet, stats: tabStats, about: tabAbout })[k](pane) || null;
    tabArg = null;
    pane.scrollTop = 0;
    nav.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  for (const [k, t] of tabs) nav.append(el('button', { type: 'button', role: 'tab', 'data-k': k, onclick: () => open(k) }, t));
  dialog('設定', [el('div', { class: 'settings' }, nav, pane)], [{ text: '閉じる', main: true }], () => { cleanup?.(); }, true);
  open(tabs.some((t) => t[0] === lastTab) ? lastTab : 'view');
}

/** 情報欄に出す項目 (PC 版の InfoItems のビット) */
function infoItems(which) {
  const key = which === 'app' ? 'appInfoMask' : 'pipInfoMask';
  const box = el('div', { class: 'field' }, el('div', { class: 'h' }, '出す項目（カッコの中はトラックボール版の項目）'));
  const items = [[2, 'スティック（CPI）'], [4, 'デッドゾーン（自動マウス）'], [6, '斜め入力'], [5, 'キャリブ（設定の保存）'], [3, 'マウス速度（スクロール）']];
  const grid = el('div', { class: 'checks' });
  for (const [bit, t] of items) grid.append(check(t, !!(hub[key] & (1 << bit)), (v) => { hub[key] = v ? hub[key] | (1 << bit) : hub[key] & ~(1 << bit); }));
  box.append(grid);
  return box;
}

function arrChoice() { return choice('並び（ページと小窓で共通）', ['実際の配置', '縦', '横'], [2, 1, 0].indexOf(hub.arr), (i) => { hub.arr = [2, 1, 0][i]; }); }

function tabView(c) {
  c.append(sec('本体'), arrChoice(), check('全部隠す（ページと小窓で共通）', hub.hideAll, (v) => { hub.hideAll = v; }));
  c.append(sec('情報欄'), check('情報欄を出す', hub.appInfo, (v) => { hub.appInfo = v; }), infoItems('app'), check('タップダンスの行（Vial 版のとき）', hub.appTdRow, (v) => { hub.appTdRow = v; }));
  c.append(sec('隠したキー'), check('ページでは隠したキーにも名前を薄く出す', hub.showHiddenNormal, (v) => { hub.showHiddenNormal = v; }));
  const any = hub.anyHidden();
  c.append(el('div', { class: 'brow' }, btn('キーごとに隠したものをすべて戻す', (e) => { hub.hidden = [0, 0, 0, 0]; hub.save(); e.currentTarget.disabled = true; toast('戻しました'); }, any ? '' : 'dim')));
  c.append(note('キーごとに隠すのは、キーを押して出る吹き出しの「このキーを隠す」からです。小窓では、隠したキーの文字を消します。'));
}

/** 「ボタンの並び」タブ: ヘッダーとメニューの並び (同じ並び) と、それぞれに出す物 (EXE の「メニューとホットキー」と同じ考え方) */
function tabMenu(c) {
  c.append(sec('ボタンの並びと出す物'));
  c.append(note('左のつまみを持って上下に動かすと並びが変わります（つまみを選んで ↑↓ キーでも動きます）。上にある物ほど、ヘッダーでは左、メニュー（右クリック・長押し・⋮）では上に出ます。右のチェックを外すと、その物をヘッダー／メニューに出しません。「全部隠す」のヘッダーのチェックは、小窓のヘッダーにも効きます。'));
  c.append(note('アンロック・切断・並び・小窓はヘッダーの左とメニューの上、設定・メニュー（⋮）はヘッダーの右に、いつも出ます。「GBC24 を選ぶ」「デモ表示」「設定」は、メニューの下にいつも出ます。'));
  const list = el('div', { class: 'mlist', role: 'list' });
  const resetB = btn('初めの並びに戻す（全部出す）', () => { hub.menuReset(); hub.save(); draw(); });
  const draw = () => {
    list.replaceChildren(el('div', { class: 'mhead2' }, el('span', {}), el('span', {}), el('span', {}), el('span', {}, 'ヘッダー'), el('span', {}, 'メニュー')));
    hub.menuOrder.forEach((k, idx) => {
      const name = MENU_ITEMS.find((x) => x[0] === k)[1];
      const any = hub.menuShown(k, true) || hub.menuShown(k, false);
      const grip = el('button', { type: 'button', class: 'grip', title: '持って動かす', 'aria-label': name + ' を動かす（↑↓ キーでも動きます）' });
      grip.innerHTML = '<svg viewBox="0 0 12 18" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.6"/><circle cx="9" cy="4" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="14" r="1.6"/><circle cx="9" cy="14" r="1.6"/></g></svg>';
      const row = el('div', { class: 'mrow' + (any ? '' : ' none'), role: 'listitem' }, grip, el('span', { class: 'mnum' }, String(idx + 1)), el('span', { class: 'mname' }, name));
      for (const hdr of [true, false]) {
        const i = el('input', { type: 'checkbox', 'aria-label': name + ' を' + (hdr ? 'ヘッダー' : 'メニュー') + 'に出す' });
        i.checked = hub.menuShown(k, hdr);
        i.addEventListener('change', () => { hub.menuToggle(k, hdr); hub.save(); draw(); });
        row.append(el('label', { class: 'mck' }, i));
      }
      grip.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!d) return;
        e.preventDefault();
        const to = idx + d;
        if (to < 0 || to >= hub.menuOrder.length) return;
        hub.menuMove(idx, to); hub.save(); draw();
        list.querySelectorAll('.grip')[to]?.focus();
      });
      grip.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        const rows = [...list.querySelectorAll('.mrow')], hgt = row.getBoundingClientRect().height, y0 = e.clientY;
        let to = idx;
        row.classList.add('held');
        const move = (ev) => {
          to = Math.max(0, Math.min(rows.length - 1, idx + Math.round((ev.clientY - y0) / hgt)));
          // 持っている行は指に付いて動かし、間の行は 1 行ぶんずらして、落とす場所を見せる
          row.style.transform = 'translateY(' + Math.max(-idx * hgt, Math.min((rows.length - 1 - idx) * hgt, ev.clientY - y0)) + 'px)';
          rows.forEach((r, j) => { if (r !== row) r.style.transform = j > idx && j <= to ? 'translateY(' + -hgt + 'px)' : j < idx && j >= to ? 'translateY(' + hgt + 'px)' : ''; });
        };
        const up = () => {
          grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
          if (to !== idx) { hub.menuMove(idx, to); hub.save(); }
          draw();
        };
        grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
      });
      list.append(row);
    });
    resetB.disabled = hub.menuIsDefault();
  };
  draw();
  c.append(list, el('div', { class: 'brow' }, resetB));
  c.append(note('両方外した物は、ヘッダーにもメニューにも出ません（「キー配置から探す」は Ctrl+F で使えます）。ここでチェックを戻すと、また出ます。'));
}

function tabPip(c) {
  const box = el('div', { class: 'preview' });
  const cv = el('canvas', { 'aria-label': '小窓の見本' });
  box.append(cv);
  c.append(box, note('見本（設定を変えるとすぐ変わります。触っても動きません）'));
  c.append(sec('本体'), arrChoice());
  c.append(sec('背景'), check('グリーンバックにする（OBS のウィンドウキャプチャで緑を抜くとき。緑の色は「色」タブで変えられます）', hub.pipChroma, (v) => { hub.pipChroma = v; }));
  c.append(sec('情報欄'), check('情報欄を出す', hub.pipInfo, (v) => { hub.pipInfo = v; }), infoItems('pip'), check('タップダンスの行（Vial 版のとき）', hub.pipTdRow, (v) => { hub.pipTdRow = v; }));
  c.append(sec('入力の履歴'));
  c.append(check('入力の履歴を出す（本体の右に、直近の操作を縦 1 列で積みます）', hub.pipHistory, (v) => { hub.pipHistory = v; }));
  c.append(slider('出す数', 3, 15, 1, hub.pipHistCount, (v) => v + ' 件', (v) => { hub.pipHistCount = v; }));
  c.append(slider('消えるまで', 1, 30, 1, hub.pipHistSec, (v) => v + ' 秒', (v) => { hub.pipHistSec = v; }));
  c.append(note('同じ入力が続くと「×4」のようにまとめます。全部隠す・隠したキーは、名前の代わりにキーの位置を出します。小窓の大きさは、履歴の列の分だけ横に広がります。'));
  c.append(sec('小窓について'));
  c.append(note('ヘッダーの小窓のボタン（または右クリック「小窓で表示」）で、ほかのアプリより手前に出る小さな窓で出します。EXE の配信モードに当たります。窓の端をドラッグすると大きさが変わります。'));
  c.append(note('小窓は透明にできず、下のアプリへクリックを通すこともできません（ブラウザの決まり）。重ねずに、画面の空いている所に置いてください。このページのタブを閉じると、小窓も閉じます。'));
  if (!('documentPictureInPicture' in window)) c.append(el('div', { class: 'note warn' }, 'このブラウザでは小窓を使えません（PC の Chrome・Edge 116 以降で使えます）。'));
  const pv = new ViewerView(cv, hub, true);
  const fit = () => { const w = box.clientWidth - 12; const h = Math.min(w * pv.aspect(), 240); cv.style.height = Math.round(h) + 'px'; cv.style.width = Math.round(Math.min(w, h / pv.aspect())) + 'px'; pv.invalidate(); };
  hub.addListener(fit);
  requestAnimationFrame(fit);
  return () => { hub.removeListener(fit); pv.destroy(); };
}

function tabNames(c) {
  c.append(sec('文字'));
  c.append(choice('記号キーの刻印', ['自動', 'JIS', 'US'], hub.symbolMode, (v) => { hub.symbolMode = v; }));
  const lay = el('div', { class: 'grid2' });
  for (let i = 0; i < 4; i++) {
    const ed = el('input', { type: 'text', placeholder: 'レイヤー' + i, 'aria-label': 'レイヤー ' + i + ' の名前' });
    ed.value = hub.layerNames[i];
    const cnt = el('span', { class: 'cnt' }, countChars(ed.value) + ' / 8');
    const commit = () => { const v = cleanName(ed.value, 8); if (v !== hub.layerNames[i]) { hub.layerNames[i] = v; hub.save(); } ed.value = v; cnt.textContent = countChars(v) + ' / 8'; };
    ed.addEventListener('input', () => { const n = countChars(ed.value); cnt.textContent = n + ' / 8'; cnt.classList.toggle('warn', n > 8); });
    ed.addEventListener('change', commit);
    ed.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commit(); } });
    cnt.classList.add('inline');
    lay.append(el('label', { class: 'h' }, 'レイヤー ' + i), ed, cnt);
  }
  c.append(el('div', { class: 'field' }, el('div', { class: 'h' }, 'レイヤーの名前（8 文字まで。空にすると「レイヤー0」のように出ます）'), lay));

  c.append(sec('別名称'));
  const setsBox = el('div');
  const listBox = el('div');
  c.append(setsBox, check('別名称のキーに元の名前も小さく出す', hub.showOrig, (v) => { hub.showOrig = v; }), listBox);
  const drawSets = () => {
    setsBox.replaceChildren();
    const sel = el('select', { 'aria-label': '使うセット' });
    hub.setNames().forEach((n, i) => { const o = el('option', { value: i }, n + '（' + hub.setSize(i) + ' 件）'); o.selected = i === hub.currentSet(); sel.append(o); });
    sel.addEventListener('change', () => { hub.useSet(Number(sel.value)); drawSets(); drawList(); });
    const name = el('input', { type: 'text', 'aria-label': 'セットの名前' });
    name.value = hub.currentSetName();
    const ncnt = el('span', { class: 'cnt' });
    const nupd = () => { const n = cleanSetName(name.value); const bad = hub.setNameProblem(n, hub.currentSet()); ncnt.className = 'cnt' + (bad && n !== hub.currentSetName() ? ' warn' : ''); ncnt.textContent = (bad && n !== hub.currentSetName() ? bad + '　' : '') + countChars(name.value) + ' / 16'; };
    const rename = () => { const n = cleanSetName(name.value); if (n === hub.currentSetName()) return; const bad = hub.setNameProblem(n, hub.currentSet()); if (bad) { nupd(); return; } hub.renameSet(hub.currentSet(), n); drawSets(); toast('名前を変えました'); };
    name.addEventListener('input', nupd);
    name.addEventListener('change', rename);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); rename(); } });
    nupd();
    const del = btn('削除', (e) => {
      const b = e.currentTarget;
      if (!b.classList.contains('confirm')) { b.classList.add('confirm', 'danger'); b.textContent = '本当に削除する（別名称 ' + hub.aliasCount() + ' 件も消えます）'; return; }
      hub.deleteSet(hub.currentSet()); drawSets(); drawList();
    }, hub.setNames().length <= 1 ? 'dim' : '');
    if (hub.setNames().length <= 1) del.disabled = true;
    setsBox.append(el('div', { class: 'field' }, el('div', { class: 'h' }, '使うセット'), sel),
      el('div', { class: 'field' }, el('div', { class: 'h' }, 'セットの名前（16 文字まで）'), name, ncnt),
      el('div', { class: 'brow' },
        btn('追加', () => { hub.addSet(copyName('新しいセット'), false); drawSets(); drawList(); }),
        btn('複製', () => { hub.addSet(copyName(hub.currentSetName()), true); drawSets(); drawList(); }),
        del));
  };
  const drawList = () => {
    listBox.replaceChildren();
    const m = hub.snapshot(false);
    const entries = [...hub.cur().a.entries()].sort((a, b) => a[0] - b[0]);
    const tbl = el('div', { class: 'alist' });
    if (!entries.length) tbl.append(note('このセットには、まだ別名称がありません。'));
    for (const [kc, name] of entries) {
      const ai = aliasInput(name, () => ai.ta.blur());
      ai.ta.rows = 1;
      ai.ta.addEventListener('change', () => { const v = ai.value(); if (v !== (hub.aliasOf(kc) || '')) { hub.setAlias(kc, v); if (!v) drawList(); } });
      const x = el('button', { type: 'button', class: 'icon small', title: '削除', 'aria-label': assignText(m, kc) + ' の別名称を削除' }, '✕');
      x.addEventListener('click', () => { hub.setAlias(kc, ''); drawList(); drawSets(); });
      tbl.append(el('div', { class: 'arow' }, el('div', { class: 'acode' }, assignText(m, kc), el('div', { class: 'note' }, hex4(kc))), el('div', {}, ai.ta, ai.nt), x));
    }
    // 追加: 今のキー配置から選ぶ
    const codes = new Set();
    if (m.keymapValid) for (let l = 0; l < Math.min(m.layerCount, 4); l++) {
      for (const row of m.keymap[l]) for (const k of row) if (k > 1) codes.add(k);
      for (const k of m.enc[l]) if (k > 1) codes.add(k);
    }
    for (const [kc] of entries) codes.delete(kc);
    const add = el('div', { class: 'field' }, el('div', { class: 'h' }, '別名称を追加'));
    if (!codes.size) add.append(note(m.keymapValid ? '今のキー配置には、別名称のないキーが残っていません。' : 'GBC24 とつなぐと、今のキー配置から選んで追加できます。キーを押して出る吹き出しからも付けられます。'));
    else {
      const sel = el('select', { 'aria-label': '別名称を付けるキー' });
      [...codes].sort((a, b) => a - b).forEach((kc) => sel.append(el('option', { value: kc }, assignText(m, kc) + '（' + hex4(kc) + '）')));
      const ai = aliasInput('', () => doAdd());
      ai.ta.rows = 1;
      const doAdd = () => { const v = ai.value(); if (!v) { ai.ta.focus(); return; } hub.setAlias(Number(sel.value), v); drawList(); drawSets(); };
      add.append(sel, ai.ta, ai.nt, el('div', { class: 'brow' }, btn('追加', doAdd)));
    }
    listBox.append(el('div', { class: 'field' }, el('div', { class: 'h' }, 'このセットの別名称（' + entries.length + ' 件。Shift+Enter で改行）'), tbl), add);
  };
  drawSets(); drawList();
}

/** 複製の名前: 「クリスタ用2」のように空いている番号を付ける (16 文字を超えるときは末尾を削る) */
function copyName(base) {
  if (hub.setNameProblem(base, -1) == null) return base;
  for (let n = 2; n < 1000; n++) {
    const suf = String(n);
    let b = base;
    while (countChars(b + suf) > 16 && b.length > 0) b = [...b].slice(0, -1).join('');
    if (hub.setNameProblem(b + suf, -1) == null) return b + suf;
  }
  return base;
}

function tabLight(c) {
  const sec2 = (v) => (v / 1000).toFixed(2) + ' 秒';
  c.append(sec('光が消えるまで'));
  c.append(slider('キーの光が消えるまで', 50, 3000, 50, hub.keyFadeMs, sec2, (v) => { hub.keyFadeMs = v; }));
  c.append(slider('ダイヤルの色が消えるまで', 50, 3000, 50, hub.dialFadeMs, sec2, (v) => { hub.dialFadeMs = v; }));
  c.append(sec('ダイヤル'));
  c.append(check('針を出す', hub.dialNeedle, (v) => { hub.dialNeedle = v; }), check('続けて回した回数（×4 など）を出す', hub.dialCount, (v) => { hub.dialCount = v; }),
    check('回す向きを反対に見せる（左右が逆に光るとき）', hub.dialInvert, (v) => { hub.dialInvert = v; }));
  c.append(sec('接続'));
  c.append(choice('読み取りの頻度', ['高（4ms ごと）', '中（8ms ごと）', '低（16ms ごと）'], hub.readRate, (v) => { hub.readRate = v; }));
  if (hub.deviceCount > 1) {
    const sel = el('select', { 'aria-label': '表示する GBC24' });
    for (let i = 0; i < hub.deviceCount; i++) { const o = el('option', { value: i }, (i + 1) + ' 台目'); o.selected = i === Math.min(hub.devIndex, hub.deviceCount - 1); sel.append(o); }
    sel.addEventListener('change', () => { hub.devIndex = Number(sel.value); hub.reqReopen = true; hub.save(); kick(); toast((hub.devIndex + 1) + ' 台目の GBC24 を出します'); });
    c.append(el('div', { class: 'field' }, el('div', { class: 'h' }, '表示する GBC24（' + hub.deviceCount + ' 台つながっています。つないだ順に 1 台目・2 台目と数えます）'), sel));
  }
  const b = el('div', { class: 'brow' }, btn('キー配置を読み直す', () => reloadKeymap()));
  if (hidSupported()) b.append(btn('GBC24 を選ぶ…', () => { dlg.close(); pickDevice(); }));
  c.append(b);
  if ('wakeLock' in navigator) c.append(sec('画面'), check('表示している間は画面を消さない', hub.keepScreenOn, (v) => { hub.keepScreenOn = v; applyWake(); }));
}

function tabColor(c) {
  c.append(note('ページと小窓の本体の色です（ヘッダー・メニュー・吹き出しは変わりません）。'));
  const grid = el('div', { class: 'colors' });
  const prev = el('canvas', { 'aria-label': '色の見本' });
  for (const [k, name] of COLOR_NAMES) {
    const inp = el('input', { type: 'color', value: hub.colors[k], 'aria-label': name });
    const code = el('span', { class: 'note' }, hub.colors[k]);
    inp.addEventListener('input', () => { hub.colors[k] = inp.value.toUpperCase(); code.textContent = hub.colors[k]; hub.notifyChanged(); });
    inp.addEventListener('change', () => hub.save());
    grid.append(el('label', { class: 'h' }, name), inp, code);
  }
  c.append(grid);
  const box = el('div', { class: 'preview' }, prev);
  c.append(sec('見本'), box);
  const pv = new ViewerView(prev, hub, false);
  const fit = () => { const w = box.clientWidth - 12; const h = Math.min(w * pv.aspect(), 220); prev.style.height = Math.round(h) + 'px'; prev.style.width = Math.round(Math.min(w, h / pv.aspect())) + 'px'; pv.invalidate(); };
  hub.addListener(fit);
  requestAnimationFrame(fit);
  c.append(el('div', { class: 'brow' }, btn('初期設定に戻す', (e) => {
    const b = e.currentTarget;
    if (!b.classList.contains('confirm')) { b.classList.add('confirm', 'danger'); b.textContent = '色をすべて初期設定に戻す（もう一度押す）'; return; }
    hub.colors = Object.assign({}, DEF_COLORS); hub.save(); showSettings('color');
  })));
  return () => { hub.removeListener(fit); pv.destroy(); };
}

function tabRecs(c) {
  const m = hub.model;
  c.append(note('接続してキー配置を読んだとき、前の記録と違えば自動で記録します（自動の記録は新しい 50 件まで）。名前を付けて手動で残すこともできます。記録は見るだけで、キー配置の変更は Remap・Vial で行います。'));
  // 今のキー配置を保存
  const name = el('input', { type: 'text', placeholder: '名前（20 文字まで）', 'aria-label': '記録の名前' });
  const memo = el('input', { type: 'text', placeholder: 'メモ（100 文字まで）', 'aria-label': '記録のメモ' });
  const can = m.keymapValid && m.link !== Link.DEMO;
  const save = btn('今のキー配置を保存', () => {
    hub.recSaveNow(hub.model, cleanName(name.value, 20), cleanName(memo.value, 100));
    toast('今のキー配置を保存しました'); showSettings('recs');
  }, can ? '' : 'dim');
  save.disabled = !can;
  c.append(sec('今のキー配置を保存'), name, memo, el('div', { class: 'brow' }, save));
  if (!can) c.append(note(m.link === Link.DEMO ? 'デモ表示のキー配置は保存しません。' : 'GBC24 とつないでキー配置を読むと保存できます。'));
  if (tabArg === true && can) setTimeout(() => name.focus(), 50);
  // 記録の一覧
  c.append(sec('記録の一覧（' + hub.recs.length + ' 件）'));
  const now = m.keymapValid ? hub.recFromModel(m, false) : null;
  const bits = allBits();
  const list = el('div', { class: 'alist' });
  if (!hub.recs.length) list.append(note('まだ記録はありません。'));
  hub.recs.forEach((r) => {
    const fw = (r.vial ? 'Vial' : 'QMK') + '・' + (r.pointing === P.PT_TRACKBALL ? 'トラックボール' : 'ジョイスティック') + '・' + (r.mcu === 1 ? 'RP2040' : 'ATmega32U4');
    const dn = now ? (r.layers ? bitsDiff(r, now, bits) : 0) : null;
    const show = btn('表示', () => { dlg.close(); openRec(r); });
    const edit = btn('名前・メモ', () => {
      const n2 = el('input', { type: 'text', 'aria-label': '名前' }); n2.value = r.name;
      const m2 = el('input', { type: 'text', 'aria-label': 'メモ' }); m2.value = r.memo;
      row.replaceChildren(el('div', {}, n2, m2, el('div', { class: 'brow' }, btn('決定', () => { r.name = cleanName(n2.value, 20); r.memo = cleanName(m2.value, 100); hub.recsSave(); hub.notifyChanged(); showSettings('recs'); }), btn('やめる', () => showSettings('recs')))));
      n2.focus();
    });
    const del = btn('削除', (e) => {
      const b = e.currentTarget;
      if (!b.classList.contains('confirm')) { b.classList.add('confirm', 'danger'); b.textContent = '本当に削除する'; return; }
      if (board.rec === r) closeRec();
      hub.recs = hub.recs.filter((x) => x !== r); hub.recsSave(); hub.notifyChanged(); showSettings('recs');
    });
    const row = el('div', { class: 'rrow' },
      el('div', {}, el('b', {}, r.name || recWhen(r)), r.manual ? null : el('span', { class: 'note' }, '（自動）'),
        el('div', { class: 'note' }, recWhen(r) + '・' + fw + (dn != null ? '・今と違うキー ' + dn + ' 個' : '')), r.memo ? el('div', { class: 'note' }, r.memo) : null),
      el('div', { class: 'brow' }, show, edit, del));
    list.append(row);
  });
  c.append(list);
}
function bitsDiff(a, b, bits) {
  let n = 0;
  for (let l = 0; l < Math.max(a.layers, b.layers); l++) for (const bit of bits) n += (l < a.layers ? a.km[l][bit] : 0) !== (l < b.layers ? b.km[l][bit] : 0);
  return n;
}

let sheetOpt = null;
function tabSheet(c) {
  if (!sheetOpt) sheetOpt = { layers: [true, true, true, true], arr: hub.arr, white: false, fmt: 0 };
  const o = sheetOpt;
  c.append(note('4 レイヤー分のキー配置と別名称を、A4 の 1 枚に 2 × 2 で並べます（横は A4 横、縦・実際の配置は A4 縦）。全部隠すは効かず、隠したキーは「通常の表示」の設定に合わせます。'));
  const lay = el('div', { class: 'checks' });
  for (let l = 0; l < 4; l++) {
    const i = el('input', { type: 'checkbox' }); i.checked = o.layers[l];
    i.addEventListener('change', () => { o.layers[l] = i.checked; draw(); });
    lay.append(el('label', { class: 'ck' }, i, el('span', {}, hub.layerTitle(l))));
  }
  c.append(el('div', { class: 'field' }, el('div', { class: 'h' }, '入れるレイヤー'), lay));
  const ch = (head, items, sel, set) => {
    const box = el('div', { class: 'radios' });
    const nm = 'r' + Math.random().toString(36).slice(2);
    items.forEach((t, i) => { const r = el('input', { type: 'radio', name: nm }); r.checked = i === sel; r.addEventListener('change', () => { if (r.checked) { set(i); draw(); } }); box.append(el('label', {}, r, t)); });
    return el('div', { class: 'field' }, el('div', { class: 'h' }, head), box);
  };
  c.append(ch('並び', ['実際の配置', '縦', '横'], [2, 1, 0].indexOf(o.arr), (i) => { o.arr = [2, 1, 0][i]; }));
  c.append(ch('下地', ['今の色', '白（印刷向け）'], o.white ? 1 : 0, (i) => { o.white = i === 1; }));
  c.append(ch('形式', ['PNG（A4・300dpi）', 'PDF（印刷の画面で「PDF に保存」を選びます）'], o.fmt, (i) => { o.fmt = i; }));
  const cv = el('canvas', { 'aria-label': '早見表のプレビュー' });
  const box = el('div', { class: 'preview sheetpv' }, cv);
  c.append(sec('プレビュー'), box);
  const out = btn('書き出す…', () => exportSheet(o), 'main2');
  c.append(el('div', { class: 'brow' }, out));
  if (!hub.model.keymapValid) c.append(note('GBC24 とつないでキー配置を読むと書き出せます。'));
  function draw() {
    const pg = sheetPage(o.arr), sc = Math.min((box.clientWidth - 12) / pg.w, 300 / pg.h);
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(pg.w * sc * dpr); cv.height = Math.round(pg.h * sc * dpr);
    cv.style.width = Math.round(pg.w * sc) + 'px'; cv.style.height = Math.round(pg.h * sc) + 'px';
    const g = cv.getContext('2d');
    g.setTransform(sc * dpr, 0, 0, sc * dpr, 0, 0);
    drawSheet(g, hub, hub.snapshot(false), sheetArgs(o));
  }
  requestAnimationFrame(draw);
}
function sheetArgs(o) { return { layers: o.layers, arr: o.arr, white: o.white, setName: hub.currentSetName(), date: dayKey(), version: APP_VERSION }; }
async function exportSheet(o) {
  const m = hub.snapshot(false);
  if (!m.keymapValid) { toast('GBC24 とつないでキー配置を読むと書き出せます'); return; }
  const pg = sheetPage(o.arr);
  const cv = document.createElement('canvas');
  cv.width = pg.w; cv.height = pg.h;
  drawSheet(cv.getContext('2d'), hub, m, sheetArgs(o));
  const base = 'GBC24_早見表_' + cleanSetName(hub.currentSetName()) + '_' + dayKey();
  if (o.fmt === 0) {
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    download(blob, base + '.png');
    toast('書き出しました：' + base + '.png');
    return;
  }
  // PDF: A4 の 1 ページだけを印刷の画面に出す (「PDF に保存」を選ぶ)
  const url = cv.toDataURL('image/png');
  const fr = el('iframe', { style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0', 'aria-hidden': 'true' });
  document.body.append(fr);
  const land = o.arr === 0;
  fr.srcdoc = '<!DOCTYPE html><html><head><title>' + base + '</title><style>@page{size:A4 ' + (land ? 'landscape' : 'portrait') + ';margin:0}html,body{margin:0}img{display:block;width:' + (land ? '297mm' : '210mm') + ';height:' + (land ? '210mm' : '297mm') + '}</style></head><body><img src="' + url + '"></body></html>';
  fr.onload = () => { setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { toast('印刷の画面を開けませんでした'); } setTimeout(() => fr.remove(), 60000); }, 100); };
}
function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function tabStats(c) {
  c.append(note('キーを押した回数を、日ごとの数だけ記録します（押した順番や文字の並びは記録しないので、打った文章は分かりません）。ヘッダーの「よく押すキー」で、多いキーほど濃いオレンジで見せます。'));
  c.append(check('集計する', hub.statsOn, (v) => { hub.statsOn = v; }));
  c.append(sec('これまでの集計'));
  const tot = hub.statsSum(2).reduce((a, b) => a + b, 0);
  c.append(el('div', {}, hub.statsSince ? hub.statsSince + ' から 合計 ' + tot.toLocaleString() + ' 回' : 'まだ集計はありません。'));
  const clr = btn('集計を消す', (e) => {
    const b = e.currentTarget;
    if (!b.classList.contains('confirm')) { b.classList.add('confirm', 'danger'); b.textContent = 'これまでの集計（' + (hub.statsSince || '—') + ' から）をすべて消す'; return; }
    hub.statsClear(); toast('集計を消しました'); showSettings('stats');
  }, hub.statsSince ? '' : 'dim');
  if (!hub.statsSince) clr.disabled = true;
  c.append(el('div', { class: 'brow' }, clr));
}

function tabAbout(c) {
  const m = hub.snapshot(false);
  let fw = '—';
  if (m.info.valid && m.link !== Link.DEMO) {
    const z = (n) => String(n).padStart(2, '0');
    fw = (m.isVial ? 'Vial' : 'QMK') + '・' + (m.info.pointing === P.PT_TRACKBALL ? 'トラックボール' : 'ジョイスティック') + '・' + (m.info.mcu === 1 ? 'RP2040' : 'ATmega32U4')
      + '\nビルド 20' + z(m.info.year) + '-' + z(m.info.month) + '-' + z(m.info.day) + ' ' + z(m.info.hour) + ':' + z(m.info.minute) + '・取り決め 版 ' + m.info.version;
  }
  c.append(rowKV('版', APP_VERSION), rowKV('接続中のファーム', fw));
  if (m.link === Link.OK) c.append(rowKV('読み取り', '毎秒 ' + Math.round(m.pollHz) + ' 回'));
  c.append(sec('設定の書き出し・読み込み'));
  c.append(note('PC 版と同じ形のファイル（.gbc24viewer）です。PC 版・別のブラウザとのあいだで、別名称・隠したキー・レイヤーの名前・表示の設定・色を持ち運べます（Android 版は、読み込みだけできます）。'));
  const wd = el('input', { type: 'checkbox' });
  c.append(el('label', { class: 'ck' }, wd, el('span', {}, '過去のキー配置と集計も入れる')));
  c.append(el('div', { class: 'brow' }, btn('設定を書き出す…', () => doExport(wd.checked)), btn('設定を読み込む…', () => pickImport())));
  const bk = hub.backupInfo();
  const rb = btn('読み込む前に戻す', () => {
    dialog('読み込む前に戻す', [p(bk + ' に読み込む前の設定に戻します。今の設定は消えます。')], [{ text: 'やめる' }, { text: '戻す', main: true, act: () => {
      hub.restoreBackup().then((r) => { if (r.error) dialog('戻せませんでした', [p(r.error)]); else { dialog('戻しました', [p('読み込む前の設定に戻しました。')]); } });
    } }]);
  }, bk ? '' : 'dim');
  if (!bk) rb.disabled = true;
  c.append(el('div', { class: 'brow' }, rb), note(bk ? '読み込む前の設定（' + bk + '）が残っています。' : '設定を読み込むと、読み込む前の設定を 1 つ残します。'));
  c.append(note('PC 版で読み込むときは、PC 版の窓の位置など、ブラウザ版にない設定は初めの値に戻ります（PC 版の読み込みは全部を置き換えるため）。'));
  c.append(note('設定は、このブラウザの中に保存します（ほかの PC やブラウザとは分かれます）。'));
  c.append(sec('困ったとき'));
  c.append(el('div', { class: 'brow' }, btn('使い方をもう一度見る', () => showGuide()), btn('つなぎ方を確かめる', () => showConnectHelp()), btn('診断情報をコピー', () => copyDiag())));
  c.append(note('うまく動かないときは「診断情報をコピー」を押して、知らせるときに貼ってください（別名称やキー配置は入りません）。'));
  c.append(el('a', { class: 'link', href: MANUAL_URL, target: '_blank', rel: 'noopener' }, '説明書（ブラウザ版）を開く'));
  c.append(sec('ライセンス'));
  c.append(el('div', { class: 'v pre' }, 'GBC24 Viewer（PC 版 Viewer/Source をブラウザ用に移植したもの）：CC BY-NC-SA 4.0（GBC24 のリポジトリと同じ）\nNoto Sans JP（使う字だけに絞ったもの）：SIL Open Font License 1.1'));
  c.append(el('a', { class: 'link', href: 'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.ja', target: '_blank', rel: 'noopener' }, 'CC BY-NC-SA 4.0 を開く'));
  c.append(el('a', { class: 'link', href: 'LICENSE.txt', target: '_blank', rel: 'noopener' }, 'ライセンスの全文（LICENSE.txt）'));
  c.append(el('a', { class: 'link', href: 'THIRD-PARTY-NOTICES.txt', target: '_blank', rel: 'noopener' }, '第三者のライセンス（フォント）'));
}

// ---- 設定の書き出し・読み込み

function doExport(withData) {
  const { data, name } = hub.exportPc(withData);
  download(new Blob([data], { type: 'application/octet-stream' }), name);
  toast('書き出しました：' + name);
}

/** 診断情報 (ブラウザ・接続・ファーム・読み取り・最近のエラー)。別名称やキー配置は入れない */
function diagText() {
  const m = hub.model;
  const z = (n) => String(n).padStart(2, '0');
  const L = ['GBC24 Viewer（ブラウザ版）' + APP_VERSION, 'ブラウザ：' + navigator.userAgent,
    'WebHID：' + (hidSupported() ? 'あり' : 'なし') + '・小窓：' + ('documentPictureInPicture' in window ? 'あり' : 'なし') + '・画面の倍率：' + (window.devicePixelRatio || 1),
    '接続の状態：' + m.link + (hub.demo ? '（デモ）' : '') + '・許可した GBC24：' + hub.deviceCount + ' 台' + (hub.deviceCount > 1 ? '（' + (hub.devIndex + 1) + ' 台目を表示）' : '')];
  if (m.info.valid) L.push('ファーム：' + (m.isVial ? 'Vial' : 'QMK') + '・' + (m.info.mcu === 1 ? 'RP2040' : 'ATmega32U4') + '・' + (m.info.pointing === P.PT_TRACKBALL ? 'トラックボール' : 'ジョイスティック')
    + '・20' + z(m.info.year) + '-' + z(m.info.month) + '-' + z(m.info.day) + '・取り決め 版 ' + m.info.version);
  L.push('キー配置：' + (m.keymapValid ? 'レイヤー ' + m.layerCount + '・タップダンス ' + m.tdCount + '・マクロ ' + m.macroCount : 'まだ読んでいません'));
  L.push('読み取り：毎秒 ' + Math.round(m.pollHz) + ' 回（頻度の設定 ' + ['高', '中', '低'][hub.readRate] + '）・ページ：' + document.visibilityState + (pipWin ? '・小窓を表示中' : ''));
  L.push('最近のエラー：' + (hub.errors.length ? '' : 'なし'));
  for (const e of hub.errors.slice(-10)) L.push('  ' + e);
  return L.join('\n');
}
async function copyDiag() {
  const t = diagText();
  try { await navigator.clipboard.writeText(t); toast('診断情報をコピーしました'); }
  catch (e) { dialog('診断情報', [note('下の文を選んでコピーしてください。'), el('textarea', { readonly: true, style: 'height:12em' }, t)]); }
}


function pickImport() {
  const f = el('input', { type: 'file', accept: '.gbc24viewer,.json,.zip,application/json,application/zip' });
  f.addEventListener('change', async () => {
    const file = f.files[0];
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) { toast('ファイルが大きすぎます'); return; }
    const data = new Uint8Array(await file.arrayBuffer());
    const info = await hub.inspectPc(data);
    if (info.error) { dialog('読み込めませんでした', [p(info.error), p('今の設定は変えていません。')]); return; }
    const run = (withData) => hub.importPc(data, withData).then((r) => {
          if (r.error) { dialog('読み込めませんでした', [p(r.error), p('今の設定は変えていません。')]); return; }
          const lines = [];
          if (r.sets > 0) lines.push('別名称のセット ' + r.sets + ' 個（別名称 ' + r.aliases + ' 件）');
          if (r.hidden) lines.push('隠したキー');
          if (r.layers) lines.push('レイヤーの名前');
          if (r.view) lines.push('表示の設定・色');
          if (r.data) lines.push('過去のキー配置と集計');
          lines.push('読み込む前の設定は、「このページについて」の「読み込む前に戻す」で戻せます。');
          dialog('読み込みました', lines.map((x) => p(x)));
        });
    dialog('設定を読み込む', [p('今の別名称のセット・隠したキー・レイヤーの名前・表示の設定・色を、このファイルの中身で置き換えます（足し合わせません）。'), p('置き換える前の設定は残しておき、「読み込む前に戻す」で戻せます。')], [
      { text: 'やめる' },
      { text: '読み込む', main: true, act: () => {
        if (!info.hasData) { run(false); return; }
        setTimeout(() => dialog('過去のキー配置と集計', [p('このファイルには過去のキー配置と集計も入っています。過去のキー配置と集計も読み込みますか？（今のものと置き換えます）')],
          [{ text: 'いいえ', act: () => { run(false); } }, { text: 'はい', main: true, act: () => { run(true); } }]), 0);
      } },
    ]);
  });
  f.click();
}

// ============================================================ 小窓 (Document Picture-in-Picture。EXE の配信モードに当たる)

let pipWin = null, pipView = null;

async function togglePip() {
  if (pipWin) { pipWin.close(); return; }
  if (!('documentPictureInPicture' in window)) { toast('このブラウザでは小窓を使えません'); return; }
  closeBubble(true);
  const w = hub.pipW > 0 ? hub.pipW : 520;
  const probe = new ViewerView(document.createElement('canvas'), hub, true);
  const asp = probe.aspect();
  probe.destroy();
  let win;
  try { win = await documentPictureInPicture.requestWindow({ width: w, height: Math.round(w * asp) + 30 }); }
  catch (e) { toast('小窓を開けませんでした'); return; }
  pipWin = win;
  const d = win.document;
  d.title = 'GBC24 Viewer';
  for (const s of document.querySelectorAll('link[rel=stylesheet]')) d.head.append(el('link', { rel: 'stylesheet', href: s.href }));
  d.head.append(Object.assign(d.createElement('style'), { textContent:
    'body{margin:0;background:#16181B;overflow:hidden;display:flex;flex-direction:column;height:100vh}' +
    '#pbar{height:30px;flex:none;display:flex;gap:4px;align-items:center;padding:2px 6px;background:#16181B;transition:opacity .2s}' +
    '#pbar.hid{opacity:0}#pbar .icon{--s:26px}' + // 箱を 26px に。絵と「隠」の大きさは --s から決まる (ヘッダーと同じ割合: 絵 1.08 倍・字 0.67 倍)
    '#pbar .seg{height:26px}#pbar .seg button{width:26px}#pc{flex:1;min-height:0;width:100%;display:block}' }));
  const bar = d.createElement('div');
  bar.id = 'pbar';
  const seg = d.createElement('div');
  seg.className = 'seg';
  const segBtns = ['実', '縦', '横'].map((t, i) => {
    const b = d.createElement('button');
    b.type = 'button'; b.textContent = t; b.title = '並び：' + ARR_NAMES[ARR_OF_SEG[i]];
    b.addEventListener('click', () => { hub.arr = ARR_OF_SEG[i]; hub.save(); });
    seg.append(b);
    centerGlyph(b, t, SEG_RATIO_PIP, 500);
    return b;
  });
  const hideB = d.createElement('button');
  hideB.type = 'button'; hideB.className = 'icon'; hideB.title = '全部隠す';
  hideB.addEventListener('click', () => { hub.hideAll = !hub.hideAll; hub.save(); });
  bar.append(seg, hideB);
  centerGlyph(hideB, '隠', CHR_RATIO, 700);
  const cv = d.createElement('canvas');
  cv.id = 'pc';
  d.body.append(bar, cv);
  pipView = new ViewerView(cv, hub, true, win); // 小窓ではキーを押しても吹き出しは出さない (EXE の配信モードのロック中と同じ)
  d.addEventListener('contextmenu', (e) => e.preventDefault());
  const sync = () => {
    segBtns.forEach((b, i) => b.classList.toggle('on', ARR_OF_SEG[i] === hub.arr));
    hideB.classList.toggle('on', hub.hideAll);
    hideB.hidden = !hub.menuShown('hide', true); // 設定「ボタンの並び」でヘッダーから外した物は、小窓のヘッダーにも出さない
    // グリーンバックのときは、ヘッダーが消えた所も緑にする (ヘッダーの暗い帯は、出ている間だけ)
    d.body.style.background = hub.pipChroma ? (hub.colors.ChromaKey || '#00FF00') : '#16181B';
  };
  sync();
  hub.addListener(sync);
  // ヘッダーは 3 秒触らなければ薄く消す (場所は空けたまま)
  let hb = 0;
  const poke = () => { bar.classList.remove('hid'); clearTimeout(hb); hb = setTimeout(() => bar.classList.add('hid'), 3000); };
  d.addEventListener('pointermove', poke);
  d.addEventListener('pointerdown', poke);
  poke();
  win.addEventListener('resize', () => { hub.pipW = win.innerWidth; saveSoon(); });
  win.addEventListener('pagehide', () => {
    hub.removeListener(sync);
    pipView?.destroy();
    pipView = null; pipWin = null;
    shownKey = null;
    refresh();
  });
  shownKey = null;
  refresh();
}

let saveT = 0;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(() => hub.save(), 600); }

// ============================================================ 案内

function showConnectHelp() {
  const ol = el('ol', { class: 'steps' },
    el('li', {}, el('b', {}, 'ブラウザ'), '：PC の Chrome か Edge で開いていますか？ Firefox・Safari・スマホのブラウザでは、まだつなげません。'),
    el('li', {}, el('b', {}, 'ケーブル'), '：データ転送ができるケーブルですか？ 充電専用のケーブルでは動きません。'),
    el('li', {}, el('b', {}, '選ぶ窓'), '：「GBC24 を選ぶ」で出る窓に GBC24 があれば、選んで「接続」を押します。出てこないときは、ファームウェアが入力表示に対応していないかもしれません。'),
    el('li', {}, el('b', {}, 'ほかのアプリ'), '：PC 版の GBC24 Viewer・VIA・Vial を同時に開いていても使えますが、うまくいかないときは閉じてみてください。'));
  dialog('つなぎ方を確かめる', [p('上から順に確かめてください。'), ol], [{ text: '閉じる' }, ...(hidSupported() ? [{ text: 'GBC24 を選ぶ…', main: true, act: () => { pickDevice(); } }] : [])]);
}

function showNoWebHid() {
  dialog('このブラウザではつなげません', [
    p('GBC24 とつなぐには、ブラウザの WebHID という機能を使います。今は PC（Windows・macOS・Linux・Chromebook）の Chrome か Edge だけが対応しています。'),
    p('このブラウザでも、右上の「⋮」→「デモ表示」で見た目は確かめられます。'),
  ]);
}

function showGuide() {
  const ol = el('ol', { class: 'steps' },
    el('li', {}, 'GBC24 を USB でつなぎ、画面の「ここを押すと、GBC24 を選ぶ窓が出ます」を押します。出た窓で GBC24 を選んで「接続」を押します（初めの 1 回だけ。次からは開くだけでつながります）。'),
    el('li', {}, 'キーを押すと、画面の同じ場所のキーがオレンジに光ります。画面のキーをクリック（タップ）すると吹き出しが出て、詳しい情報を見たり、別名称を付けたり、キーを隠したりできます。'),
    el('li', {}, '右クリック（タッチは長押し）か、右上の「⋮」でメニューが出ます。設定は右上の歯車からです。'),
    el('li', {}, 'クリスタと一緒に使うときは、ヘッダーの小窓のボタンを押します。ほかのアプリより手前に出る小さな窓で出ます（EXE の配信モードに当たります）。'),
    el('li', {}, 'キーを探すときは Ctrl+F（または虫めがねのボタン）。小窓では、設定の「小窓の表示」で入力の履歴も出せます。'),
    el('li', {}, 'PC 版の GBC24 Viewer の別名称を使いたいときは、PC 版で書き出した設定を、設定の「このページについて」→「設定を読み込む…」から読み込めます。'));
  const done = () => { if (!hub.guideShown) { hub.guideShown = true; hub.save(); } };
  const man = el('a', { class: 'link', href: MANUAL_URL, target: '_blank', rel: 'noopener' }, '詳しい使い方は、説明書（ブラウザ版）を開く');
  dialog('GBC24 Viewer（ブラウザ版）の使い方', [ol, man], [{ text: '閉じる', main: true, act: done }], done);
}

// ============================================================ 画面を消さない

let wake = null;
async function applyWake() {
  if (!('wakeLock' in navigator)) return;
  try {
    if (hub.keepScreenOn && document.visibilityState === 'visible') { if (!wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } }
    else if (wake) { await wake.release(); wake = null; }
  } catch (e) { wake = null; }
}
document.addEventListener('visibilitychange', applyWake);

// ============================================================ 始め

// 最近のエラーを残す (診断情報に出す)
window.addEventListener('error', (e) => hub.logError(e.message + (e.filename ? '（' + e.filename.split('/').pop() + ':' + e.lineno + '）' : '')));
window.addEventListener('unhandledrejection', (e) => hub.logError('Promise: ' + (e.reason?.message || e.reason)));

async function main() {
  await loadFonts(new URL('../', import.meta.url).href);
  buildHeader();
  board = new ViewerView($('#board'), hub, false);
  board.onPart = (l, r, c, e, rect) => showBubble(l, r, c, e, rect);
  board.onMiss = () => closeBubble(true);
  board.afterDraw = () => updateFindText();
  window.gbc24 = { hub, board, get pip() { return pipView; } }; // 調べもの用 (開発者ツールから見る)
  board.onHelp = () => { if (hub.model.link === Link.NO_WEBHID) showNoWebHid(); else pickDevice(); };
  hub.addListener(refresh);
  // キー配置を読んだら、前の記録と違えば自動で記録する。帯の中身も新しくする (読み取りのたびには直さない)
  let bandT = 0;
  hub.addListener(() => {
    hub.recAuto(hub.model, allBits());
    if ((board.stats || board.rec) && !bandT) bandT = setTimeout(() => { bandT = 0; updateStatsBand(); updateRecBand(); }, 400);
  });
  // よく押すキー: 通信が数えた回数を 1 秒ごとに日ごとの集計へ足し、10 秒ごとに保存
  setInterval(() => hub.statsPump(), 1000);
  setInterval(() => hub.statsSave(), 10000);
  window.addEventListener('pagehide', () => { hub.statsPump(); hub.statsSave(); });
  new ResizeObserver(() => sizeBoard()).observe($('#stage'));
  if (!hidSupported()) hub.model.link = Link.NO_WEBHID;
  refresh();
  applyWake();
  run();
  if (!hub.guideShown) showGuide();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
main();
