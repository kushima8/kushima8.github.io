// 待ち時間。ページが裏に回るとブラウザは setTimeout を 1 秒ごとまで遅らせるので、
// 別スレッド (Worker) の時計で起こしてもらう (小窓を出してクリスタを触っている間も読み取りを続けるため)
let w = null, seq = 0;
const pend = new Map();
try {
  const src = 'onmessage=e=>{const[i,ms]=e.data;setTimeout(()=>postMessage(i),ms)}';
  w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  w.onmessage = (e) => { const f = pend.get(e.data); if (f) { pend.delete(e.data); f(); } };
} catch (e) { w = null; }

export function sleep(ms) {
  if (!w) return new Promise((r) => setTimeout(r, ms));
  return new Promise((r) => { const i = ++seq; pend.set(i, r); w.postMessage([i, ms]); });
}
