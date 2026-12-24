// GBC24 3Dビューア：GBC24 の入力（押したキー・スティック・ダイヤル）を 3D に映す
// 通信は GBC24 Viewer（ブラウザ版）の部品をそのまま使う
import * as P from './gbc24_viewer/js/proto.js';
import { HidLink, requestDevice, hidSupported } from './gbc24_viewer/js/hid.js';
import { ARR } from './gbc24_viewer/js/geom.js';

const G = window.GBC3D;
const row = document.getElementById('live');

// ---- 見た目の決まり
const C_PRESS = 0xFFB000;   // 押したキー・押し込み（Viewer の「押した色」と同じ）
const C_TURN = 0x50BEFF;    // スティックを倒した・ダイヤルを回した（Viewer の「回した色」と同じ）
const C_SCROLL = 0x3DBE6E;  // トラックボールでスクロールしている
const KEY_DEPTH = 3.0;      // キーが沈む深さ (mm)
const PUSH_DEPTH = 1.2;     // スティック・ダイヤルの押し込みで沈む深さ (mm)
const STICK_MAX = 18 * Math.PI / 180; // スティックをいっぱいに倒したときの傾き
const BALL_Y = 9.43, BALL_R = 13.35;  // スティックの根元の丸い部分 (球の一部) の、中心の高さと半径 (mm)。中心を支点にして傾ける
const DIAL_STEP = 15 * Math.PI / 180; // ダイヤル 1 クリックで回る角度（Viewer の針と同じ）
const MIN_LIT = 90;         // 短く押しても、これだけの間は押した表示を残す (ms)
const PITCH = 19.05;        // キーの間隔 (mm)

// ============================================================ 通信

const link = new HidLink();
const now = () => performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (...v) => { const b = new Uint8Array(32); v.forEach((x, i) => { b[i] = x & 0xFF; }); return b; };
const s16 = (v) => ((v & 0xFFFF) << 16) >> 16;

async function cmd(c) {
  if (!(await link.write(q(P.ID0, P.ID1, c)))) return { reply: P.Reply.BAD, resp: null };
  for (let i = 0; i < 4; i++) {
    const r = await link.read(250);
    if (r === -1) return { reply: P.Reply.BAD, resp: null };
    if (r && P.classify(r, c) !== P.Reply.BAD) return { reply: P.classify(r, c), resp: r };
  }
  return { reply: P.Reply.BAD, resp: null };
}

// 3D に渡す今の入力
const live = {
  on: false,                       // 入力を表示しているか
  st: P.newState(),
  cfg: P.newConfig(),
  litAt: new Array(P.ROWS * 8).fill(0), // キーごとの、最後に押されていた時刻
  dial: 0,                         // ダイヤルの角度 (rad)。右回りが +
  dialAt: 0,                       // 最後に回した時刻
  tbDx: 0, tbDy: 0, tbAt: 0,       // トラックボールの動き
};

let running = false;

async function session(d) {
  if (!(await link.open(d))) { setStatus('idle', 'GBC24 を開けませんでした。ほかのページやアプリで使っていたら閉じてください'); return; }
  setStatus('busy');
  link.drain();
  const ir = await cmd(P.CMD_INFO);
  if (ir.reply === P.Reply.UNSUPPORTED) { await link.close(); setStatus('idle', 'このファームウェアは入力の表示に対応していません。ファームウェアを更新してください'); return; }
  if (ir.reply === P.Reply.OK && ir.resp[3] > P.VIEWER_PROTO) { await link.close(); setStatus('idle', 'ファームウェアが新しく、このページでは読めません。ページを読み込み直してください'); return; }
  if (ir.reply === P.Reply.BAD) { await link.close(); setStatus('idle', 'GBC24 から返事がありません。USB ケーブルを挿し直してください'); return; }

  let first = true, lastCw = 0, lastCcw = 0, lastTx = 0, lastTy = 0, tCfg = 0, locked = null;
  live.on = true;
  enterLive();
  setStatus('on');
  while (running && link.isOpen()) {
    const t = now();
    if (t - tCfg >= 500) {
      tCfg = t;
      const cr = await cmd(P.CMD_CONFIG);
      if (cr.reply === P.Reply.BAD) break;
      if (cr.reply === P.Reply.OK) live.cfg = P.parseConfig(cr.resp);
    }
    const { reply, resp } = await cmd(P.CMD_STATE);
    if (reply === P.Reply.BAD) break;
    const isLocked = reply === P.Reply.LOCKED || reply === P.Reply.BUSY;
    if (isLocked !== locked) { locked = isLocked; setStatus('on', isLocked ? 'GBC24 がロックされているため、入力を読めません。GBC24 Viewer か Vial でロックを解除してください' : ''); }
    if (isLocked) { live.st = P.newState(); first = true; await sleep(100); continue; }
    const s = P.parseState(resp);
    if (first) { lastCw = s.encCw; lastCcw = s.encCcw; lastTx = s.tbTotalX; lastTy = s.tbTotalY; first = false; }
    const dCw = (s.encCw - lastCw) & 0xFF, dCcw = (s.encCcw - lastCcw) & 0xFF;
    if (dCw || dCcw) { live.dial += (dCw - dCcw) * DIAL_STEP; live.dialAt = t; }
    const dx = s16(s.tbTotalX - lastTx), dy = s16(s.tbTotalY - lastTy);
    if (dx || dy) { live.tbDx += dx; live.tbDy += dy; live.tbAt = t; }
    lastCw = s.encCw; lastCcw = s.encCcw; lastTx = s.tbTotalX; lastTy = s.tbTotalY;
    for (let r = 0; r < P.ROWS; r++) for (let c = 0; c < 8; c++) if (s.matrix[r] & (1 << c)) live.litAt[r * 8 + c] = t;
    live.st = s;
    await sleep(8);
  }
  live.on = false;
  await link.close();
  if (running) setStatus('idle', 'GBC24 との接続が切れました');
}

async function connect() {
  const d = await requestDevice();
  if (!d) return;
  running = true;
  await session(d);
  running = false;
  if (mode !== 'idle') setStatus('idle');
  leaveLive();
  resetPose();
}

async function disconnect() {
  running = false;
  await link.close();
}

// ============================================================ つないでいる間の表示

// つないでいる間は、視点はフリー、キースイッチとキーキャップを付けた状態に固定する。
// 操作部は GBC24 から自動で決める (トラックボールなら 25mm / 34mm だけ選べる)。ノブと色は自由に選べる。
const rowOf = (id) => document.getElementById(id);
// .row は display:flex なので、hidden 属性では消えない。style で出し入れする
const showRow = (id, on) => { rowOf(id).style.display = on ? '' : 'none'; };
function unitButtons() { return [...rowOf('units').querySelectorAll('button')]; }
let livePointing = -1;

/**
 * #live で開いたときは、入力を映すのに使わないものを出さない。
 * 残すのは、ノブ (外すは選べない)・入力・色の行だけ。つなぐ前、つないでいる間、切ったあとで同じ画面になる。
 * 操作部の行は、トラックボールをつないでいる間だけ出す (setPointing)
 */
function liveScreen() {
  const st = G.state;
  ['shots', 'opts', 'units'].forEach((id) => showRow(id, false)); // 視点・表示・操作部の行
  st.parts = false;            // 番号と名前、右側の説明一覧
  rowOf('note').hidden = true; // 3D の下の説明文
  [...rowOf('knobs').querySelectorAll('button')].forEach((b) => { if (b.textContent === '外す') b.hidden = true; });
  unitButtons().forEach((b) => { if (b.textContent === 'ジョイスティック') b.hidden = true; });
  // 下の注意書きは、最後の 1 行 (アクセス計測のお知らせ) だけ残す
  const foot = document.querySelector('.foot');
  if (foot) foot.textContent = foot.lastChild.textContent;
  document.documentElement.classList.remove('live'); // 読み込み中だけ隠すための印 (gbc24_3d_viewer.html)
  G.apply();
}

function enterLive() {
  const st = G.state;
  Object.assign(st, { parts: false, sw: true, caps: true, palm: false, kit: false, deliv: false, dim: false, cmp: false });
  showRow('units', false); // 種類が分かるまで隠す
  livePointing = -1;
  G.free();
  G.apply();
}

function setPointing(pt) {
  if (pt === livePointing || pt === P.PT_NONE) return;
  livePointing = pt;
  const tb = pt === P.PT_TRACKBALL;
  G.state.tb = tb;
  showRow('units', tb);
  G.apply();
}

function leaveLive() {
  showRow('units', false);
  livePointing = -1;
  G.apply();
}

// ============================================================ パネル（入力の行）

let btn = null, msg = null, mode = 'idle';

function setStatus(m, text) {
  mode = m;
  if (!btn) return;
  btn.textContent = m === 'idle' ? 'GBC24 をつなぐ' : (m === 'busy' ? 'つないでいます…' : '切る');
  btn.setAttribute('aria-pressed', m === 'on' ? 'true' : 'false');
  btn.disabled = m === 'busy';
  if (text !== undefined) msg.textContent = text;
  else msg.textContent = m === 'on' ? '押したキー、スティック、ダイヤルを表示しています' : '';
}

function buildRow() {
  if (!row || !G || !hidSupported()) return false; // WebHID が使えないブラウザでは出さない
  btn = document.createElement('button');
  btn.type = 'button';
  btn.addEventListener('click', () => { if (mode === 'on') disconnect(); else if (mode === 'idle') connect(); });
  msg = document.createElement('span');
  msg.className = 'lab2';
  msg.style.whiteSpace = 'nowrap';
  row.appendChild(btn);
  row.appendChild(msg);
  row.style.display = '';
  setStatus('idle');
  return true;
}

// ============================================================ 3D の部品

const T = G && G.THREE;
let rig = null; // つないだときに一度だけ作る

/** mesh を、group(頂点の番号) ごとの mesh に分ける。材質は 1 つずつ複製する */
function splitMesh(mesh, groupOf, count) {
  const pos = mesh.geometry.getAttribute('position').array;
  const idx = mesh.geometry.getIndex().array;
  const tris = Array.from({ length: count }, () => []);
  for (let i = 0; i < idx.length; i += 3) {
    const g = groupOf(idx[i]);
    if (g >= 0) tris[g].push(idx[i], idx[i + 1], idx[i + 2]);
  }
  return tris.map((t) => {
    if (!t.length) return null;
    const map = new Map(), p = [], ix = [];
    for (const v of t) {
      if (!map.has(v)) { map.set(v, p.length / 3); p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); }
      ix.push(map.get(v));
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, mesh.material.clone());
    m.name = mesh.name; m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.visible = mesh.visible;
    m.userData = Object.assign({}, mesh.userData);
    return m;
  });
}

/** 頂点のつながりごとに番号を付ける (つながっていない塊 = 部品 1 個) */
function components(mesh) {
  const n = mesh.geometry.getAttribute('position').count, idx = mesh.geometry.getIndex().array;
  const par = new Int32Array(n).map((_, i) => i);
  const f = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = f(idx[i]); par[f(idx[i + 1])] = a; par[f(idx[i + 2])] = a; }
  const id = new Map(), of = new Int32Array(n);
  for (let v = 0; v < n; v++) { const r = f(v); if (!id.has(r)) id.set(r, id.size); of[v] = id.get(r); }
  const pos = mesh.geometry.getAttribute('position').array;
  const sum = Array.from({ length: id.size }, () => [0, 0, 0, 0]);
  for (let v = 0; v < n; v++) { const s = sum[of[v]]; s[0] += pos[v * 3]; s[1] += pos[v * 3 + 1]; s[2] += pos[v * 3 + 2]; s[3]++; }
  return { of, count: id.size, center: sum.map((s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]) };
}

/** 一つの tag の中の、名前が name の mesh を、新しい mesh たちに入れ替える */
function replaceMesh(tag, old, parts) {
  const list = G.byTag[tag];
  const at = list.indexOf(old);
  list.splice(at, 1, ...parts);
  G.scene.remove(old);
  parts.forEach((m) => G.scene.add(m));
}

/**
 * スティックの根元の丸い部分を、同じ球のまま下へ延ばす。
 * 元の形は縁が短く、倒すと縁が持ち上がって、カバーの穴から中の部品が見えてしまう。
 * 延ばした部分はカバーの下に隠れていて、倒したときだけ穴に出てくる。
 * 同じ mesh に足すので、色・質感・光り方は元の丸い部分と同じになる
 */
function extendBall(mesh, cx, cz) {
  const g = mesh.geometry, pos = g.getAttribute('position'), n = pos.count;
  // 色と質感は、丸い部分のいちばん外側の頂点から写す
  let edge = 0, er = 0;
  for (let i = 0; i < n; i++) {
    if (pos.getY(i) > BALL_Y + BALL_R) continue;
    const d = Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz);
    if (d > er) { er = d; edge = i; }
  }
  const SEG = 96, RING = 12, A0 = 44 * Math.PI / 180, A1 = 78 * Math.PI / 180; // 真上から測った角度。元の縁は約 49°
  const R = BALL_R - 0.03; // 重なる所は、元の面のすぐ下に入れる
  const p = [], nm = [], ix = [];
  for (let j = 0; j <= RING; j++) {
    const a = A0 + (A1 - A0) * j / RING, sa = Math.sin(a), ca = Math.cos(a);
    for (let i = 0; i < SEG; i++) {
      const b = i / SEG * Math.PI * 2, x = sa * Math.cos(b), z = sa * Math.sin(b);
      p.push(cx + x * R, BALL_Y + ca * R, cz + z * R); nm.push(x, ca, z);
      if (j < RING) {
        const v = n + j * SEG + i, w = n + j * SEG + (i + 1) % SEG;
        ix.push(v, w, v + SEG, w, w + SEG, v + SEG);
      }
    }
  }
  const m = p.length / 3, geo = new T.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const at = g.getAttribute(name), k = at.itemSize, out = new Float32Array((n + m) * k);
    out.set(at.array.subarray(0, n * k));
    if (name === 'position') out.set(p, n * k);
    else if (name === 'normal') out.set(nm, n * k);
    else for (let i = 0; i < m; i++) for (let c = 0; c < k; c++) out[(n + i) * k + c] = at.array[edge * k + c];
    // 元の縁は、裏側の面と平均された向きで光って継ぎ目が線に見えるので、球の向きにそろえる
    if (name === 'normal') for (let i = 0; i < n; i++) {
      const x = pos.getX(i) - cx, y = pos.getY(i) - BALL_Y, z = pos.getZ(i) - cz, d = Math.hypot(x, y, z);
      if (Math.abs(d - BALL_R) < 0.03 && Math.hypot(x, z) > 7) { out[i * 3] = x / d; out[i * 3 + 1] = y / d; out[i * 3 + 2] = z / d; }
    }
    geo.setAttribute(name, new T.BufferAttribute(out, k));
  }
  const old = g.getIndex().array, idx = new Uint32Array(old.length + ix.length);
  idx.set(old); idx.set(ix, old.length);
  geo.setIndex(new T.BufferAttribute(idx, 1));
  mesh.geometry = geo;
  g.dispose();
}

/**
 * カバーの穴の縁と、スティックの丸い部分のすき間 (約 0.6mm) をふさぐ内壁。
 * 縁の裏からまっすぐ下ろす。下の端は、押し込んだときも丸い部分の中に入る。
 * 材質はカバーと同じものを使うので、色を選び直すと一緒に変わる
 */
function addHoleWall(cover, cx, cz) {
  const R = 9.7, TOP = 20.45, BOTTOM = 16.5, SEG = 96; // 穴の半径は 8.4、縁の裏の高さは 20.4
  const p = [], nm = [], ix = [];
  for (let i = 0; i < SEG; i++) {
    const b = i / SEG * Math.PI * 2, x = Math.cos(b), z = Math.sin(b), v = i * 2, w = (i + 1) % SEG * 2;
    p.push(cx + x * R, TOP, cz + z * R, cx + x * R, BOTTOM, cz + z * R);
    nm.push(-x, 0, -z, -x, 0, -z);
    ix.push(v, v + 1, w, w, v + 1, w + 1); // 内側が表
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nm), 3));
  g.setIndex(ix);
  const m = new T.Mesh(g, cover.material);
  m.name = 'joy_hole_wall'; m.receiveShadow = true;
  G.scene.add(m); G.byTag.joy.push(m); // ジョイスティックのときだけ出る
}

function findMesh(name) { let r = null; G.scene.traverse((m) => { if (m.isMesh && m.name === name && !r) r = m; }); return r; }

function buildRig() {
  const keys = ARR[2].keys; // 実際の配置 (U)。row / col を持つ
  // --- キーキャップを 1 個ずつに分け、キー (row, col) に結び付ける
  const capMesh = findMesh('keycaps');
  const cc = components(capMesh);
  // 左奥のキー (row 0 / col 0) を基準に、配置図の位置を 3D の位置 (x, z) に直す
  let ref = 0;
  cc.center.forEach((c, i) => { const r = cc.center[ref]; if (c[2] < r[2] - 1 || (Math.abs(c[2] - r[2]) <= 1 && c[0] < r[0])) ref = i; });
  const k0 = keys.find((k) => k.r === 0 && k.c === 0);
  const ox = cc.center[ref][0] - (k0.x + k0.w / 2) * PITCH, oz = cc.center[ref][2] - (k0.y + k0.h / 2) * PITCH;
  const want = keys.map((k) => [ox + (k.x + k.w / 2) * PITCH, oz + (k.y + k.h / 2) * PITCH]);
  // 近い順に、キャップとキーを 1 対 1 で結ぶ
  const pairs = [];
  cc.center.forEach((c, i) => want.forEach((w, j) => pairs.push([Math.hypot(c[0] - w[0], c[2] - w[1]), i, j])));
  pairs.sort((a, b) => a[0] - b[0]);
  const capKey = new Array(cc.count).fill(-1), used = new Set();
  for (const [, i, j] of pairs) if (capKey[i] < 0 && !used.has(j)) { capKey[i] = j; used.add(j); }
  const caps = splitMesh(capMesh, (v) => capKey[cc.of[v]], keys.length);
  replaceMesh('caps', capMesh, caps.filter(Boolean));
  const capCenter = new Array(keys.length);
  cc.center.forEach((c, i) => { if (capKey[i] >= 0) capCenter[capKey[i]] = c; });

  // --- 軸 (stem) も、いちばん近いキーごとにまとめる
  // キースイッチの外側 (housing) も同じように分ける (キーキャップがないときに光らせる)
  const byKey = (name) => {
    const mesh = findMesh(name);
    if (!mesh) return [];
    const sc = components(mesh);
    const near = sc.center.map((c) => { let b = -1, bd = 1e9; capCenter.forEach((k, j) => { if (!k) return; const d = Math.hypot(c[0] - k[0], c[2] - k[2]); if (d < bd) { bd = d; b = j; } }); return b; });
    const parts = splitMesh(mesh, (v) => near[sc.of[v]], keys.length);
    replaceMesh('sw', mesh, parts.filter(Boolean));
    return parts;
  };
  const stems = byKey('stems');
  const housings = byKey('switches');

  // --- キースイッチもキーキャップもないときに、プレートの上に出す印
  const plate = findMesh('plate_key');
  plate.geometry.computeBoundingBox();
  const plateTop = plate.geometry.boundingBox.max.y;
  const markMat = new T.MeshBasicMaterial({ color: new T.Color(C_PRESS).convertSRGBToLinear(), transparent: true, opacity: 0.9, depthWrite: false });
  const marks = keys.map((k, j) => {
    const c = capCenter[j]; if (!c) return null;
    const m = new T.Mesh(new T.BoxGeometry(14, 0.6, 14), markMat);
    m.position.set(c[0], plateTop + 0.4, c[2]); m.visible = false; m.renderOrder = 5;
    G.scene.add(m);
    return m;
  });

  // 塗り直し (色の選択) で色が戻るので、押した色は emissive で付ける
  const keyParts = keys.map((k, j) => ({ r: k.r, c: k.c, cap: caps[j], stem: stems[j] || null, sw: housings[j] || null, mark: marks[j], depth: 0 }));

  // --- スティック：支点で傾ける
  const joy = findMesh('joystick');
  extendBall(joy, G.meta.joy[0], -G.meta.joy[1]);
  addHoleWall(findMesh('joy_cover'), G.meta.joy[0], -G.meta.joy[1]);
  const joyPivot = new T.Vector3(G.meta.joy[0], BALL_Y, -G.meta.joy[1]); // 丸い部分の中心。倒しても穴とのすき間が変わらない

  // --- トラックボール：転がした向きに矢印を出す
  const tbTop = (s) => G.meta.tbtop[s];
  const arrow = new T.ArrowHelper(new T.Vector3(1, 0, 0), new T.Vector3(), 30, new T.Color(C_TURN).getHex(), 9, 7);
  arrow.visible = false;
  arrow.traverse((o) => { if (o.material) { o.material.depthTest = false; o.material.transparent = true; } o.renderOrder = 11; });
  G.scene.add(arrow);

  G.apply(); // 分けた部品の見え方と色を、今の表示に合わせる
  // --- ダイヤルの軸：押し込んだときにノブと一緒に沈める (ノブだけ沈めると軸が突き抜けて見える)
  const encMesh = findMesh('enc_body');
  let encShaft = null;
  if (encMesh) {
    const ec = components(encMesh);
    let top = 0;
    ec.center.forEach((c, i) => { if (c[1] > ec.center[top][1]) top = i; });
    const parts = splitMesh(encMesh, (v) => (ec.of[v] === top ? 1 : 0), 2);
    const tag = Object.keys(G.byTag).find((k) => G.byTag[k].includes(encMesh));
    replaceMesh(tag, encMesh, parts.filter(Boolean));
    encShaft = parts[1];
  }

  return { keyParts, joy, joyPivot, arrow, encShaft, tbTop, encC: new T.Vector3(G.meta.enc[0], 0, -G.meta.enc[1]),
    sx: 0, sy: 0, push: 0, dpush: 0, dial: 0, flash: 0 };
}

// ---- 毎フレーム
const tmpQ = T ? new T.Quaternion() : null, tmpE = T ? new T.Euler() : null, tmpV = T ? new T.Vector3() : null;
const cPress = T ? new T.Color(C_PRESS).convertSRGBToLinear() : null, cTurn = T ? new T.Color(C_TURN).convertSRGBToLinear() : null;
const BLACK = T ? new T.Color(0, 0, 0) : null;

/** 光らせる。元の色を暗くしてから光る色を出すので、白やうすい色の部品でも、黒い部品と同じ色に見える */
function glow(mesh, color, k) {
  if (!mesh) return;
  mesh.material.emissive.copy(BLACK).lerp(color, k);
  const ud = mesh.userData, mt = mesh.material, c = mt.color, t = Math.min(1, k / 0.6);
  // 光っている間に色を選び直したら、新しい色を元の色にする
  if (!ud.glowBase) { ud.glowBase = c.clone(); ud.glowSet = c.clone(); ud.glowR0 = ud.glowR = mt.roughness; }
  else { if (!c.equals(ud.glowSet)) ud.glowBase.copy(c); if (mt.roughness !== ud.glowR) ud.glowR0 = mt.roughness; }
  c.copy(ud.glowBase).lerp(BLACK, t);
  ud.glowSet.copy(c);
  if (mt.roughness !== undefined) mt.roughness = ud.glowR = ud.glowR0 + (1 - ud.glowR0) * t; // 照り返しで色がうすくならないようにする
}

/** 色そのものを押した色に寄せる (明るい色の部品は emissive では目立たないため) */
function tint(mesh, color, k) {
  if (!mesh) return;
  const ud = mesh.userData, c = mesh.material.color;
  if (!ud.tinted) { if (!ud.base) ud.base = c.clone(); else ud.base.copy(c); }
  if (k <= 0.001) { if (ud.tinted) { c.copy(ud.base); ud.tinted = false; } return; }
  c.copy(ud.base).lerp(color, k);
  ud.tinted = true;
}

/** 部品を回転させる：中心 c の回りに q だけ回し、さらに dy だけ下げる */
function pose(mesh, c, quat, dy) {
  mesh.quaternion.copy(quat);
  tmpV.copy(c).applyQuaternion(quat);
  mesh.position.set(c.x - tmpV.x, c.y - tmpV.y - dy, c.z - tmpV.z);
}

let lastFrame = 0;
/** 1 フレーム (60fps) あたり a だけ近づける、を描く速さによらず同じにする */
let fps = (a) => a;

function frame() {
  const tf = now(), dt = lastFrame ? Math.min(tf - lastFrame, 100) : 16.7;
  lastFrame = tf;
  fps = (a) => 1 - Math.pow(1 - a, dt / 16.7);
  if (!live.on && !rig) return;
  if (live.on && !rig) rig = buildRig();
  if (!live.on) return;
  const st = G.state, s = live.st, t = now();
  setPointing(s.pointing);
  const kit = st.kit;
  // キー
  for (const k of rig.keyParts) {
    const bit = k.r * 8 + k.c;
    const down = !kit && ((s.matrix[k.r] & (1 << k.c)) !== 0 || t - live.litAt[bit] < MIN_LIT) && live.litAt[bit] > 0;
    const target = down ? KEY_DEPTH : 0;
    k.depth += (target - k.depth) * fps(down ? 0.6 : 0.35);
    if (Math.abs(k.depth - target) < 0.02) k.depth = target;
    const lit = k.depth / KEY_DEPTH;
    if (k.cap) { k.cap.position.y = -k.depth; glow(k.cap, cPress, lit * 0.85); }
    if (k.stem) { k.stem.position.y = -k.depth; glow(k.stem, cPress, lit * 0.85); }
    if (k.sw) tint(k.sw, cPress, st.caps ? 0 : lit);
    if (k.mark) k.mark.visible = down && !st.sw && !kit;
  }
  // スティック
  const cfg = live.cfg;
  let nx = 0, ny = 0, dz = 0.54;
  if (s.pointing === P.PT_JOYSTICK) {
    if (cfg.valid) {
      nx = P.joyNorm(s.joyRawX, cfg.centerX, cfg.spanXn, cfg.spanXp);
      ny = P.joyNorm(s.joyRawY, cfg.centerY, cfg.spanYn, cfg.spanYp);
      dz = (s.joyMode === 0 ? cfg.dzDigital : (s.joyMode === 1 ? cfg.dzMouse : cfg.dzAnalog)) / 100;
    }
    const mag = Math.hypot(nx, ny);
    if (mag > 1) { nx /= mag; ny /= mag; }
  }
  rig.sx += (nx - rig.sx) * fps(0.5); rig.sy += (ny - rig.sy) * fps(0.5);
  const stickPush = !kit && ((s.matrix[4] & 0x08) !== 0 || t - live.litAt[4 * 8 + 3] < MIN_LIT);
  rig.push += ((stickPush ? PUSH_DEPTH : 0) - rig.push) * fps(0.5);
  // 奥へ倒す (ny が +) と上端が奥 (-z) へ、右へ倒す (nx が +) と上端が右 (+x) へ
  tmpE.set(-rig.sy * STICK_MAX, 0, -rig.sx * STICK_MAX);
  if (kit) tmpQ.identity(); else tmpQ.setFromEuler(tmpE);
  pose(rig.joy, rig.joyPivot, tmpQ, kit ? 0 : rig.push);
  const tilted = Math.hypot(rig.sx, rig.sy) > dz || P.dirMask(s.version, s.joyDir) !== 0;
  if (rig.push > 0.05) glow(rig.joy, cPress, rig.push / PUSH_DEPTH * 0.85);
  else glow(rig.joy, cTurn, tilted ? 0.7 : 0);
  // ダイヤル (いま付けているノブ)
  rig.dial += (live.dial - rig.dial) * fps(0.35);
  const dialPush = !kit && ((s.matrix[4] & 0x04) !== 0 || t - live.litAt[4 * 8 + 2] < MIN_LIT);
  rig.dpush += ((dialPush ? PUSH_DEPTH : 0) - rig.dpush) * fps(0.5);
  const turning = t - live.dialAt < 250 || Math.abs(live.dial - rig.dial) > 0.01;
  const knobs = st.knob && st.knob !== 'none' && !kit ? (G.byTag['knob_' + st.knob] || []) : [];
  // 右回り (上から見て時計回り) は y 軸の回りに - の向き
  tmpQ.setFromAxisAngle(tmpV.set(0, 1, 0), -rig.dial);
  const qd = tmpQ.clone();
  if (rig.encShaft) rig.encShaft.position.y = -rig.dpush;
  for (const m of knobs) {
    pose(m, rig.encC, qd, rig.dpush);
    if (rig.dpush > 0.05) glow(m, cPress, rig.dpush / PUSH_DEPTH * 0.85);
    else glow(m, cTurn, turning ? 0.6 : 0);
  }
  // いま付けていないノブ (一式を並べる表示など) は、回していない向きに戻す
  for (const n of ['cyl', 'slim', 'step', 'bowl']) for (const m of (G.byTag['knob_' + n] || [])) {
    if (knobs.includes(m) || (m.quaternion.w === 1 && m.material.emissive.r === 0 && m.material.emissive.g === 0)) continue;
    m.quaternion.identity(); glow(m, cPress, 0);
    if (!kit) m.position.set(0, 0, 0);
  }
  // トラックボール
  const tbOn = st.tb && !kit && s.pointing === P.PT_TRACKBALL;
  const rolling = tbOn && t - live.tbAt < 300;
  if (rolling && (live.tbDx || live.tbDy)) {
    const len = Math.hypot(live.tbDx, live.tbDy);
    const size = st.tbs === '34' ? '34' : '25';
    rig.arrow.position.set(G.meta.tb[0], rig.tbTop(size) + 4, -G.meta.tb[1]);
    rig.arrow.setDirection(tmpV.set(-live.tbDx / len, 0, live.tbDy / len)); // カーソルと同じ向き (横はセンサーの値と逆)
    rig.arrow.setColor(s.tbScroll ? C_SCROLL : C_TURN); // スクロール中は色を変える
    live.tbDx *= 0.5; live.tbDy *= 0.5;
  }
  rig.arrow.visible = rolling;
}

/** 切ったときに、動かした部品を元の位置に戻す */
function resetPose() {
  if (!rig) return;
  for (const k of rig.keyParts) {
    k.depth = 0;
    if (k.cap) { k.cap.position.y = 0; glow(k.cap, cPress, 0); }
    if (k.stem) { k.stem.position.y = 0; glow(k.stem, cPress, 0); }
    if (k.sw) tint(k.sw, cPress, 0);
    if (k.mark) k.mark.visible = false;
  }
  rig.joy.quaternion.identity(); rig.joy.position.set(0, 0, 0); glow(rig.joy, cPress, 0);
  ['cyl', 'slim', 'step', 'bowl'].forEach((n) => (G.byTag['knob_' + n] || []).forEach((m) => { m.quaternion.identity(); glow(m, cPress, 0); }));
  rig.arrow.visible = false;
  if (rig.encShaft) rig.encShaft.position.y = 0;
  live.dial = 0; rig.dial = 0; rig.sx = rig.sy = 0; rig.push = rig.dpush = 0;
  G.apply(); // ノブの位置は今の表示に合わせて置き直す
}

// 裏機能：URL の最後に #live を付けて開いたときだけ「入力」の行を出す
if (location.hash === '#live' && buildRow()) { liveScreen(); G.onFrame = frame; }

// 動作確認用：#livetest で開くと、window.gbc3dFeed(state, cfg) で入力を流し込める
if (G && location.hash === '#livetest') {
  window.gbc3dFeed = (s, cfg) => {
    const t = now();
    const st = Object.assign(P.newState(), s);
    if (cfg) live.cfg = Object.assign(P.newConfig(), cfg, { valid: true });
    for (let r = 0; r < P.ROWS; r++) for (let c = 0; c < 8; c++) if (st.matrix[r] & (1 << c)) live.litAt[r * 8 + c] = t;
    live.st = st;
    if (!live.on) { live.on = true; enterLive(); }
    if (s.dialClicks) { live.dial += s.dialClicks * DIAL_STEP; live.dialAt = t; }
    if (s.tb) { live.tbDx += s.tb[0]; live.tbDy += s.tb[1]; live.tbAt = t; }
  };
  window.gbc3dStop = () => { live.on = false; leaveLive(); resetPose(); };
  liveScreen();
  G.onFrame = frame;
}
