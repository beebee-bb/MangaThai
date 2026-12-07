// MangaThai: แปลหนึ่งหน้า คิวงาน แคชคำแปล (IndexedDB) และสถิติ
// ใช้ฟังก์ชันหน้าจอจาก app.js: toast, setBadge, showPage, updateInfo, openSettings, onPageDone
'use strict';

// ====================================================================== แคชคำแปลถาวร
// เก็บ "คำแปลของแต่ละภาพ" (ไม่ใช่ภาพที่วาดแล้ว) ผูกกับเนื้อภาพ + แนวเรื่อง/สไตล์/กฎคำ/คำเฉพาะ
// เปิดตอนเดิมซ้ำจึงไม่เรียก AI อีก (ไม่เสียโควต้า) และเปลี่ยนฟอนต์/ขนาดตัวอักษรได้โดยไม่ต้องแปลใหม่
const CACHE_STORE = 'tr';
let dbp = null;
function dbOpen() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const rq = indexedDB.open('mangathai', 1);
      rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(CACHE_STORE)) rq.result.createObjectStore(CACHE_STORE); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    } catch (e) { res(null); }
  });
  return dbp;
}
async function idbDo(mode, fn) {
  const db = await dbOpen();
  if (!db) return undefined;
  return new Promise((res) => {
    try {
      const tx = db.transaction(CACHE_STORE, mode);
      const st = tx.objectStore(CACHE_STORE);
      const rq = fn(st);
      tx.oncomplete = () => res(rq ? rq.result : undefined);
      tx.onerror = tx.onabort = () => res(undefined);
    } catch (e) { res(undefined); }
  });
}
const cacheGet = (k) => idbDo('readonly', (s) => s.get(k));
const cachePut = (k, v) => idbDo('readwrite', (s) => s.put(v, k));
const cacheCount = () => idbDo('readonly', (s) => s.count());
const cacheClear = () => idbDo('readwrite', (s) => s.clear());
async function cachePrune(max, days) {
  const db = await dbOpen();
  if (!db) return;
  const rows = [];
  await new Promise((res) => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      tx.objectStore(CACHE_STORE).openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (c) { rows.push([c.key, (c.value && c.value.at) || 0]); c.continue(); }
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => res();
    } catch (e) { res(); }
  });
  rows.sort((a, b) => b[1] - a[1]);
  const old = Date.now() - days * 86400e3;
  const del = rows.filter((r, i) => i >= max || r[1] < old).map((r) => r[0]);
  if (del.length) await idbDo('readwrite', (s) => { del.forEach((k) => s.delete(k)); });
}

async function blobHash(blob) {
  try {
    if (self.crypto && crypto.subtle) {
      const d = await crypto.subtle.digest('SHA-1', await blob.arrayBuffer());
      return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* ไม่ใช่ https */ }
  return 'n' + blob.size + '-' + (blob.name || '');
}
function strHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
function cacheTag() {
  const g = curGenre(), strict = ls.get('strict', false);
  let t = 'v1|' + g + '|' + ls.get('style', 'natural');
  if (strict) t += '|s' + strHash(bannedFor(g) + '#' + replaceFor(g));
  if (g === 'custom') t += '|c' + strHash(ls.get('customGuide', ''));
  return t;
}

// ====================================================================== สถิติการใช้งาน
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function loadStats() {
  const st = ls.get('stats', {});
  if (st.day !== todayStr()) { st.day = todayStr(); st.today = { img: 0, cache: 0, ai: {} }; }
  st.today = st.today || { img: 0, cache: 0, ai: {} };
  st.total = st.total || { img: 0, cache: 0, ai: {} };
  return st;
}
/** kind: 'img' แปล 1 ภาพด้วย AI | 'cache' ใช้คำแปลที่จำไว้ | 'ai' เรียก AI 1 ครั้ง (prov = ค่าย) */
function stat(kind, prov) {
  const st = loadStats();
  for (const b of [st.today, st.total]) {
    if (kind === 'ai') b.ai[prov] = (b.ai[prov] || 0) + 1;
    else b[kind] = (b[kind] || 0) + 1;
  }
  ls.set('stats', st);
}

/** บันทึกโทเคนที่ใช้จริงจากคำตอบของ AI ต่อ "ค่าย|รุ่น" (วันนี้ + ทั้งหมด) */
function usageStat(ep, u) {
  if (!u) return;
  const st = loadStats(), key = ep.provider + '|' + ep.model;
  for (const b of [st.today, st.total]) {
    b.tok = b.tok || {};
    const r = b.tok[key] || (b.tok[key] = { n: 0, i: 0, o: 0 });
    r.n++; r.i += u.i; r.o += u.o;
  }
  ls.set('stats', st);
  if (typeof renderStats === 'function') renderStats();
}

// ====================================================================== แปลหนึ่งหน้า
function chunksOf(W, H) {
  const ch = Math.round(W * 1.5);
  if (H <= ch * 1.25) return [{ y0: 0, y1: H, from: 0, to: H }];
  const ov = Math.round(ch * 0.15), out = [];
  let y = 0;
  for (;;) {
    const end = Math.min(H, y + ch);
    out.push({ y0: y, y1: end, from: y === 0 ? 0 : y + ov / 2, to: end >= H ? H : end - ov / 2 });
    if (end >= H) break;
    y = end - ov;
  }
  return out;
}

function chunkJpeg(bmp, c) {
  const W = bmp.width, h = c.y1 - c.y0;
  const sc = Math.min(1, 1600 / Math.max(W, h));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(W * sc));
  cv.height = Math.max(1, Math.round(h * sc));
  cv.getContext('2d').drawImage(bmp, 0, c.y0, W, h, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.85).split(',')[1];
}

/** ให้ AI หาตัวอักษร + แปลทั้งหน้า คืน lines [{x0,x1,y0,y1,src,who,th,sfx}] หรือ null ถ้าเปลี่ยนตอนไปแล้ว */
async function aiLines(bmp, gen, sk) {
  const W = bmp.width, H = bmp.height;
  const g = curGenre(), strict = ls.get('strict', false);
  const style = STYLES.find((s) => s[0] === ls.get('style', 'natural')) || STYLES[0];
  const temp = style[0] === 'free' ? 0.95 : style[0] === 'balanced' ? 0.4 : 0.75;
  const chunks = chunksOf(W, H);
  const all = [];

  for (let ci = 0; ci < chunks.length; ci++) {
    if (gen !== S.gen) return null;
    const c = chunks[ci];
    let u = 'Translation style: ' + style[2] + '\n';
    u += 'Genre / style guide (Thai): ' + genreGuide(g) + '\n';
    if (strict) u += strictRule(g) + '\n';
    const gloss = ls.get('gloss:' + sk, '').trim();
    if (gloss) u += 'Glossary - always use these (original = Thai):\n' + gloss + '\n';
    u += 'Story notes so far: ' + (ls.get('notes:' + sk, '').trim() || '(none yet)') + '\n';
    if (S.recent.length) u += 'Previous dialogue (for continuity; do not translate again):\n' + S.recent.join('\n') + '\n';
    if (chunks.length > 1) u += 'This image is part ' + (ci + 1) + ' of ' + chunks.length + ' of one tall page; text cut at the top or bottom edge must still be included.\n';
    u += 'Find all text in this image and translate it.';
    const sys = strict ? SYSTEM + '\n' + strictRule(g) : SYSTEM;

    const { json, ep, usage } = await askAi(sys, u, chunkJpeg(bmp, c), temp, (m) => toast(m));
    stat('ai', ep.provider);
    usageStat(ep, usage);
    const lines = Array.isArray(json.lines) ? json.lines : [];
    const ch = c.y1 - c.y0;
    const got = [];
    for (const l of lines) {
      const b = l.box || l.box_2d;
      if (!Array.isArray(b) || b.length !== 4 || !l.th || !String(l.th).trim()) continue;
      let [y0, x0, y1, x1] = b.map(Number);
      if ([y0, x0, y1, x1].some((v) => !isFinite(v))) continue;
      if (y1 < y0) [y0, y1] = [y1, y0];
      if (x1 < x0) [x0, x1] = [x1, x0];
      const box = { x0: x0 / 1000 * W, x1: x1 / 1000 * W, y0: c.y0 + y0 / 1000 * ch, y1: c.y0 + y1 / 1000 * ch };
      const cy = (box.y0 + box.y1) / 2;
      if (cy < c.from || cy >= c.to) continue;     // ส่วนซ้อนของภาพยาว อีกช่วงจะแปลให้
      got.push(Object.assign(box, { src: String(l.src || ''), who: String(l.who || ''), th: String(l.th).trim(), sfx: !!l.sfx }));
    }

    // บังคับสำนวน: บรรทัดที่ยังมีคำต้องห้าม ส่งให้ AI แก้อีกรอบ (ไม่ส่งภาพ)
    if (strict && got.length) {
      const bad = got.map((x, i) => [i, x]).filter(([, x]) => findBanned(x.th, bannedFor(g)).length);
      if (bad.length) {
        let r = 'Genre / style guide (Thai): ' + genreGuide(g) + '\n' + strictRule(g) + '\n' +
          'These Thai comic lines break the rule. Rewrite each so it keeps the meaning and emotion but follows the genre register ' +
          'and avoids the forbidden words. (Forbidden letters inside other words, e.g. ผม meaning hair, คุณธรรม, ขอบคุณ, ข้าว, ข้าง, are fine.)\n';
        for (const [i, x] of bad) r += '[' + i + '] ' + (x.who ? '(' + x.who + ') ' : '') + 'source: ' + x.src + ' | current Thai: ' + x.th + '\n';
        r += 'Reply with JSON only: {"lines": [{"id": 0, "th": "..."}]}';
        try {
          const fix = await callAi(ep, 'You are a Thai comic editor who enforces a consistent register.', r, null, 0.4);
          for (const l of (parseJson(fix).lines || [])) {
            const x = got[Number(l.id)];
            if (x && l.th && String(l.th).trim()) x.th = String(l.th).trim();
          }
        } catch (e) { /* แก้ไม่ได้ก็ใช้กฎเปลี่ยนคำต่อ */ }
      }
    }
    if (strict) got.forEach((x) => { x.th = applyReplace(x.th, replaceFor(g)); });

    for (const x of got) {
      S.recent.push((x.who ? '(' + x.who + ') ' : '') + x.src + ' => ' + x.th);
      while (S.recent.length > 16) S.recent.shift();
    }
    if (json.notes && String(json.notes).trim()) { ls.set('notes:' + sk, String(json.notes).trim()); ls.set('seriesAt:' + sk, Date.now()); }
    all.push(...got);
  }
  return all;
}

async function translatePage(p, gen) {
  p.status = 'work';
  setBadge(p);
  const sk = seriesKey();
  if (!p.hash) p.hash = await blobHash(p.blob);
  const ck = p.hash + '|' + cacheTag();
  const hit = p.noCache ? null : await cacheGet(ck);
  p.noCache = false;
  if (gen !== S.gen) return;
  const bmp = await createImageBitmap(p.blob);
  p.W = bmp.width; p.H = bmp.height;
  let lines, fromCache = false;
  try {
    if (hit && hit.W === bmp.width && hit.H === bmp.height && Array.isArray(hit.lines)) { lines = hit.lines; fromCache = true; }
    else {
      lines = await aiLines(bmp, gen, sk);
      if (!lines) return;
    }
    if (gen !== S.gen) return;
    await render(p, lines, bmp);
    if (!fromCache) cachePut(ck, { lines, W: bmp.width, H: bmp.height, at: Date.now() });
    else cachePut(ck, Object.assign({}, hit, { at: Date.now() }));
  } finally {
    bmp.close();           // คืนหน่วยความจำ (ตอนยาวๆ มีหลายสิบภาพ)
  }
  stat(fromCache ? 'cache' : 'img');
  p.lines = lines;
  p.ck = ck;
  p.status = 'ok';
  setBadge(p);
  showPage(p);
  if (typeof onPageDone === 'function') onPageDone(p, fromCache);
}

/** วาดหน้านี้ใหม่จากคำแปลเดิม (หลังแก้ข้อความ หรือเปลี่ยนฟอนต์/ขนาด) ไม่เรียก AI */
async function rerenderPage(p) {
  if (!p.lines || !p.blob) return;
  const bmp = await createImageBitmap(p.blob);
  try { await render(p, p.lines, bmp); } finally { bmp.close(); }
  showPage(p);
}
let rerenderBusy = false;
async function rerenderAll() {
  if (rerenderBusy) return;
  rerenderBusy = true;
  try {
    for (const p of S.pages.slice()) { if (p.lines) { try { await rerenderPage(p); } catch (e) { /* ข้ามหน้านี้ */ } } }
  } finally { rerenderBusy = false; }
}
/** บันทึกข้อความที่ผู้ใช้แก้ลงแคช ครั้งหน้าเปิดภาพนี้ได้คำที่แก้แล้ว */
function saveLinesCache(p) {
  if (!p.ck || !p.lines) return;
  cachePut(p.ck, { lines: p.lines.map((l) => { const c = Object.assign({}, l); delete c.hit; return c; }), W: p.W || 0, H: p.H || 0, at: Date.now() });
}

// ====================================================================== คิวงาน (แปลหน้าใกล้ที่กำลังดูก่อน)
function maxRun() { return Math.max(1, Math.min(4, Number(ls.get('conc', 2)) || 2)); }
function pickNext() {
  let best = -1, bs = Infinity;
  S.queue.forEach((p, idx) => {
    const d = p.i - S.cur;
    const sc = d >= 0 ? d : -d + 1000;      // หน้าถัดไปก่อน แล้วค่อยย้อนกลับ
    if (sc < bs) { bs = sc; best = idx; }
  });
  return best < 0 ? null : S.queue.splice(best, 1)[0];
}
function enqueue(p) {
  if (p.status === 'work' || S.queue.includes(p)) return;
  p.status = 'wait';
  setBadge(p);
  S.queue.push(p);
  pump();
}
function stopQueue(msg) {
  S.queue.forEach((p) => { if (p.status === 'wait') { p.status = 'idle'; setBadge(p); } });
  S.queue = [];
  if (msg) toast(msg, 7000);
}
function pump() {
  while (S.running < maxRun() && S.queue.length) {
    const p = pickNext(), gen = S.gen;
    if (!p) break;
    S.running++;
    translatePage(p, gen).catch((e) => {
      if (gen !== S.gen) return;
      p.status = 'err';
      p.err = e && e.message ? e.message : String(e);
      setBadge(p);
      if (typeof onPageError === 'function') onPageError(p, e);
      // คีย์ผิดทุกอัน หรือโควต้าหมดทุกอัน: หยุดคิว ไม่ต้องยิงต่อให้เสียเวลา
      if (e && (e.kind === 'key' || e.kind === 'quota')) stopQueue('หยุดแปลชั่วคราว: ' + p.err + ' (เพิ่มคีย์สำรองได้ใน ⚙ ตั้งค่า AI)');
      else toast('ภาพที่ ' + (p.i + 1) + ': ' + p.err);
    }).finally(() => {
      S.running--;
      updateInfo();
      pump();
    });
  }
  updateInfo();
}
function translateAll(force) {
  if (!aiReady()) { toast('ใส่คีย์ AI ก่อน (กด ⚙) เว็บแอปต้องใช้ AI อ่านตัวอักษรในภาพ'); openSettings('ai'); return; }
  const list = S.pages.filter((p) => p.blob && (force || p.status !== 'ok'));
  if (!list.length) {
    if (S.pages.some((p) => p.status === 'ok') && confirm('ทุกภาพแปลแล้ว ต้องการแปลใหม่ทั้งตอน (ใช้สำนวน/การตั้งค่าล่าสุด) ไหม?')) {
      S.recent = [];
      translateAll(true);
    }
    return;
  }
  list.forEach((p) => { if (force) { p.status = 'idle'; p.noCache = true; } enqueue(p); });
  toast('กำลังแปล ' + list.length + ' ภาพ…');
}
