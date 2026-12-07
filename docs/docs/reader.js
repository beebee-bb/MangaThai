// MangaThai: หน้าอ่าน เปิดตอน (ลิงก์/ภาพ/CBZ) แก้คำแปล บันทึก/ส่งออก
'use strict';

const natural = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

// ====================================================================== สถานะหน้า
function setBadge(p) {
  if (!p.badge) return;
  const b = p.badge;
  b.className = 'badge';
  const t = { load: 'กำลังโหลดภาพ…', wait: 'รอแปล', work: 'กำลังแปล…', ok: '', idle: 'ยังไม่แปล' }[p.status];
  if (p.status === 'ok') b.classList.add('ok');
  if (p.status === 'err') { b.classList.add('err'); b.textContent = 'แปลไม่ได้: ' + (p.err || '') + ' (แตะเพื่อลองใหม่)'; }
  else b.textContent = t || '';
}
function showPage(p) {
  if (!p.img || !p.url) return;
  p.img.src = (!S.showOrig && p.out) ? p.out : p.url;
}
function updateInfo() {
  const n = S.pages.length, ok = S.pages.filter((p) => p.status === 'ok').length;
  const work = S.running + S.queue.length;
  $('info').textContent = n ? ('แปลแล้ว ' + ok + '/' + n + (work ? ' · กำลังทำ ' + work : '')) : '';
  const busy = work > 0;
  if (busy !== !!S.busy) {
    S.busy = busy;
    if (!busy && n && ok === n) { mReact('success', 2600); say('แปลครบทั้งตอนแล้ว! ✦'); }
    else mSync();
  }
}
function onPageError() { mReact('error', 2400); }

// ====================================================================== หน้าอ่าน
let io = null, saveT = 0;
function applyViewSettings() {
  const mode = ls.get('mode', 'v');
  $('pages').className = mode;
  const pw = Number(ls.get('pw', 900));
  $('reader').style.setProperty('--pw', pw === 100 ? '100%' : pw + 'px');
}
function updatePg() {
  const n = S.pages.length;
  $('pgText').textContent = n ? (Math.min(S.cur, n - 1) + 1) + '/' + n : '0/0';
  $('pgRange').max = Math.max(1, n);
  $('pgRange').value = Math.min(S.cur, Math.max(0, n - 1)) + 1;
}
function curOffset() {
  if (ls.get('mode', 'v') !== 'v') return 0;
  const q = S.pages[S.cur];
  if (!q || !q.el) return 0;
  return Math.max(0, Math.min(1, ($('pages').scrollTop - q.el.offsetTop) / Math.max(1, q.el.offsetHeight)));
}
function saveProgress() {
  if (!S.chapterUrl || !S.pages.length) return;
  const all = ls.get('prog', {}) || {};
  all[S.chapterUrl] = { pg: Math.min(S.cur, S.pages.length - 1), off: curOffset(), n: S.pages.length, at: Date.now() };
  const ks = Object.keys(all);
  if (ks.length > 60) ks.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, ks.length - 60).forEach((k) => delete all[k]);
  ls.set('prog', all);
}
function observePages() {
  if (io) io.disconnect();
  const mode = ls.get('mode', 'v');
  io = new IntersectionObserver((ents) => {
    ents.forEach((en) => { if (en.isIntersecting) { S.cur = Number(en.target.dataset.i) || 0; updatePg(); } });
  }, { root: $('pages'), rootMargin: mode === 'v' ? '-45% 0px -45% 0px' : '0px -45% 0px -45%', threshold: 0 });
  S.pages.forEach((p) => { if (p.el) io.observe(p.el); });
}
function scrollToPage(i) {
  const p = S.pages[Math.max(0, Math.min(S.pages.length - 1, i))];
  if (!p || !p.el) return;
  if (ls.get('mode', 'v') === 'v') $('pages').scrollTo({ top: p.el.offsetTop });
  else p.el.scrollIntoView({ inline: 'start', block: 'nearest' });
}
function tryRestore() {
  const r = S.restore;
  if (!r || !S.pages.length) return;
  const last = Math.min(r.pg, S.pages.length - 1);
  for (let i = 0; i <= last; i++) {
    const q = S.pages[i];
    if (!q || q.status === 'load' || (q.img && q.url && !(q.img.complete && q.img.naturalWidth))) return;   // รอให้ภาพก่อนหน้าโหลดครบ ความสูงจะได้ไม่เปลี่ยน
  }
  S.restore = null;
  const q = S.pages[last];
  if (ls.get('mode', 'v') === 'v') $('pages').scrollTop = q.el.offsetTop + (r.off || 0) * q.el.offsetHeight;
  else scrollToPage(last);
}

function buildReader() {
  const box = $('pages');
  box.innerHTML = '';
  S.cur = 0;
  S.pages.forEach((p) => {
    const d = document.createElement('div');
    d.className = 'page';
    d.dataset.i = p.i;
    const img = document.createElement('img');
    img.alt = 'หน้า ' + (p.i + 1);
    img.decoding = 'async';
    img.draggable = false;
    img.addEventListener('load', tryRestore);
    if (p.url) img.src = (!S.showOrig && p.out) ? p.out : p.url;
    const b = document.createElement('span');
    b.className = 'badge';
    b.addEventListener('click', (e) => { e.stopPropagation(); if (p.status === 'err') enqueue(p); });
    d.append(img, b);
    box.appendChild(d);
    Object.assign(p, { el: d, img, badge: b });
    setBadge(p);
  });
  const end = document.createElement('div');
  end.className = 'end';
  end.innerHTML = '<p>จบตอนนี้แล้ว ✦</p>';
  if (S.nextUrl) {
    const nb = document.createElement('button');
    nb.className = 'primary';
    nb.textContent = 'ตอนถัดไป ›';
    nb.onclick = (e) => { e.stopPropagation(); openLink(S.nextUrl); };
    end.appendChild(nb);
  }
  const bk = document.createElement('button');
  bk.className = 'ghost';
  bk.textContent = 'กลับหน้าแรก';
  bk.onclick = (e) => { e.stopPropagation(); history.back(); };
  end.appendChild(bk);
  box.appendChild(end);
  box.scrollTo(0, 0);
  observePages();
  updatePg();
  updateInfo();
}

function openReader() {
  $('reader').classList.remove('hidden', 'full');
  document.body.classList.add('reading');
  if (!history.state || !history.state.read) history.pushState({ read: 1 }, '', '#read');
  applyViewSettings();
  buildReader();
  acquireWake();
  mSync();
}
function closeReader() {
  saveProgress();
  stopAuto();
  releaseWake();
  stopQueue();
  $('reader').classList.add('hidden');
  document.body.classList.remove('reading');
  renderHistory(); renderLibrary(); renderStats();
  mSync();
}
window.addEventListener('popstate', () => { if (!$('reader').classList.contains('hidden')) closeReader(); });

// ---------------------------------------------------------------- จอไม่ดับ
let wake = null;
async function acquireWake() {
  if (!ls.get('wake', true) || !('wakeLock' in navigator) || wake) return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch (e) { wake = null; }
}
function releaseWake() { if (wake) { try { wake.release(); } catch (e) { /* ไม่เป็นไร */ } wake = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('reader').classList.contains('hidden')) acquireWake(); });

// ---------------------------------------------------------------- เลื่อนอัตโนมัติ
let autoRaf = 0, autoLast = 0, autoPos = 0;
function stopAuto() {
  if (autoRaf) cancelAnimationFrame(autoRaf);
  autoRaf = 0;
  $('btnAuto').classList.remove('on');
  $('btnAuto').textContent = '▶';
}
function startAuto() {
  if (ls.get('mode', 'v') !== 'v') { toast('เลื่อนอัตโนมัติใช้ได้ในโหมดเลื่อนยาวแนวตั้ง'); return; }
  const box = $('pages');
  autoPos = box.scrollTop; autoLast = 0;
  $('btnAuto').classList.add('on');
  $('btnAuto').textContent = '⏸';
  $('reader').classList.add('full');
  const tick = (t) => {
    if (!autoRaf) return;
    if (autoLast) {
      if (Math.abs(box.scrollTop - autoPos) > 3) autoPos = box.scrollTop;      // ผู้ใช้เลื่อนเอง
      autoPos += Number(ls.get('speed', 80)) * (t - autoLast) / 1000;
      box.scrollTop = autoPos;
      if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) { stopAuto(); $('reader').classList.remove('full'); return; }
    }
    autoLast = t;
    autoRaf = requestAnimationFrame(tick);
  };
  autoRaf = requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- แตะ/คลิก/แป้นพิมพ์
function pageStep(dir) {      // dir = +1 ไปทางขวา/ลง
  const box = $('pages'), mode = ls.get('mode', 'v');
  if (mode === 'v') box.scrollBy({ top: dir * box.clientHeight * 0.85, behavior: 'smooth' });
  else box.scrollBy({ left: dir * box.clientWidth, behavior: 'smooth' });
}
$('pages').addEventListener('click', (e) => {
  if (S.longFired) { S.longFired = false; return; }
  if (autoRaf) { stopAuto(); return; }
  const mode = ls.get('mode', 'v');
  const x = e.clientX / window.innerWidth;
  if (mode !== 'v' && (x < 0.3 || x > 0.7)) { pageStep(x > 0.7 ? 1 : -1); return; }
  $('reader').classList.toggle('full');     // แตะกลางจอ = ซ่อน/แสดงแถบเมนู
});
['wheel', 'touchstart'].forEach((ev) => $('pages').addEventListener(ev, () => { S.restore = null; if (autoRaf && ev === 'wheel') stopAuto(); }, { passive: true }));
$('pages').addEventListener('scroll', () => { clearTimeout(saveT); saveT = setTimeout(saveProgress, 700); }, { passive: true });
$('pgRange').addEventListener('input', () => { S.restore = null; scrollToPage(Number($('pgRange').value) - 1); });

document.addEventListener('keydown', (e) => {
  if ($('reader').classList.contains('hidden') || document.querySelector('dialog[open]')) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''))) return;
  const mode = ls.get('mode', 'v');
  let used = true;
  switch (e.key) {
    case 'ArrowRight': pageStep(1); break;
    case 'ArrowLeft': pageStep(-1); break;
    case 'ArrowDown': case 'PageDown': case ' ': { const fwd = mode === 'hr' ? -1 : 1; pageStep(e.key === ' ' && e.shiftKey ? -fwd : fwd); break; }
    case 'ArrowUp': case 'PageUp': pageStep(mode === 'hr' ? 1 : -1); break;
    case 'Home': scrollToPage(0); break;
    case 'End': scrollToPage(S.pages.length - 1); break;
    case 'o': case 'O': $('btnOrig').click(); break;
    case 'a': case 'A': $('btnAuto').click(); break;
    case 'f': case 'F': if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); break;
    case 'Escape': history.back(); break;
    default: used = false;
  }
  if (used) e.preventDefault();
});

// ---------------------------------------------------------------- แก้คำแปลช่องเดียว (กดค้าง / ดับเบิลคลิก)
let editing = null;
function hitEdit(x, y, target) {
  const el = target && target.closest ? target.closest('.page') : null;
  const p = el && S.pages.find((q) => q.el === el);
  if (!p || !p.lines || S.showOrig || !p.img || !p.W) return false;
  const r = p.img.getBoundingClientRect();
  const fx = (x - r.left) / r.width, fy = (y - r.top) / r.height;
  if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return false;
  const px = fx * p.W, py = fy * p.H;
  let best = -1, area = Infinity;
  p.lines.forEach((l, i) => {
    const b = l.hit || { x: l.x0, y: l.y0, w: l.x1 - l.x0, h: l.y1 - l.y0 };
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h && b.w * b.h < area) { area = b.w * b.h; best = i; }
  });
  if (best < 0) return false;
  openEdit(p, best);
  return true;
}
(function holdEdit() {
  const box = $('pages');
  let t = 0, sx = 0, sy = 0, target = null;
  const cancel = () => clearTimeout(t);
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    sx = e.clientX; sy = e.clientY; target = e.target;
    clearTimeout(t);
    t = setTimeout(() => { if (hitEdit(sx, sy, target)) S.longFired = true; }, 600);
  });
  box.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  ['pointerup', 'pointercancel', 'scroll'].forEach((ev) => box.addEventListener(ev, cancel, { passive: true }));
  box.addEventListener('contextmenu', (e) => e.preventDefault());
  box.addEventListener('dblclick', (e) => { hitEdit(e.clientX, e.clientY, e.target); });
})();

function openEdit(p, i) {
  const l = p.lines[i];
  editing = { p, i };
  $('eSrc').textContent = l.src ? 'ต้นฉบับ: ' + l.src : 'ข้อความนี้ไม่มีต้นฉบับ';
  $('eWho').textContent = l.who ? 'ใครพูด: ' + l.who : '';
  $('eText').value = l.th;
  $('eGloss').checked = false;
  $('eGlossBox').classList.toggle('hidden', !l.src || l.src.length > 40);
  $('eReset').classList.toggle('hidden', !l.ai || l.ai === l.th);
  p.el.classList.add('editing');
  $('dlgEdit').showModal();
  setTimeout(() => $('eText').focus(), 50);
}
function closeEdit() {
  if (editing) editing.p.el.classList.remove('editing');
  editing = null;
  if ($('dlgEdit').open) $('dlgEdit').close();
}
async function saveEdit(reset) {
  if (!editing) return;
  const { p, i } = editing, l = p.lines[i];
  const txt = reset ? l.ai : $('eText').value.trim();
  if (!txt) { toast('คำแปลว่างไม่ได้'); return; }
  if (!l.ai) l.ai = l.th;
  l.th = txt; l.edited = true;
  if (!reset && $('eGloss').checked && l.src) {
    const sk = seriesKey(), cur = ls.get('gloss:' + sk, '');
    const line = l.src.trim() + ' = ' + txt;
    if (!cur.split('\n').includes(line)) { ls.set('gloss:' + sk, (cur ? cur.replace(/\s+$/, '') + '\n' : '') + line); ls.set('seriesAt:' + sk, Date.now()); }
    toast('จำเป็นคำเฉพาะของเรื่องนี้แล้ว');
  }
  closeEdit();
  await rerenderPage(p);
  saveLinesCache(p);
}

// ====================================================================== เปิดตอนใหม่
function newChapter(pages, chapterUrl, nextUrl, title) {
  S.gen++;
  S.pages.forEach((p) => { if (p.url && p.url.startsWith('blob:')) URL.revokeObjectURL(p.url); if (p.out) URL.revokeObjectURL(p.out); });
  S.queue = [];
  S.pages = pages;
  S.chapterUrl = chapterUrl || '';
  S.nextUrl = nextUrl || '';
  S.chapterTitle = title || '';
  S.showOrig = false;
  S.restore = null;
  S.longFired = false;
  $('btnOrig').textContent = '👁';
  openReader();
}

async function filesToList(files) {
  const out = [];
  for (const f of Array.from(files || [])) {
    if (/\.(cbz|zip)$/i.test(f.name) || /zip/.test(f.type || '')) {
      try { out.push(...await readZipImages(await f.arrayBuffer())); } catch (e) { toast(f.name + ': ' + e.message, 7000); }
    } else if ((f.type || '').startsWith('image/') || IMG_EXT.test(f.name)) {
      out.push({ name: f.name, blob: f });
    }
  }
  return out.sort(natural);
}

function loadBlobs(list) {
  if (!list.length) { toast('ไม่พบภาพที่เปิดได้'); return; }
  list = list.slice().sort(natural);
  const pages = list.map((f, i) => ({ i, name: f.name, blob: f.blob, url: URL.createObjectURL(f.blob), status: 'idle' }));
  newChapter(pages, '', '', $('title').value.trim());
  if ($('autoGo').checked) translateAll(false);
}

// ====================================================================== เปิดตอนจากลิงก์ (ผ่านตัวกลาง)
async function proxyGet(params) {
  const base = ls.get('proxy', '').trim();
  if (!base) throw new Error('ยังไม่ได้ตั้งค่าตัวกลางดึงภาพ (กด ⚙)');
  const u = new URL(base);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const key = ls.get('proxyKey', '').trim();
  if (key) u.searchParams.set('key', key);
  let r;
  try { r = await fetch(u.toString()); } catch (e) { throw new Error('ติดต่อตัวกลางไม่ได้ (ตรวจลิงก์ /exec และสิทธิ์ "ทุกคน")'); }
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('ตัวกลางตอบกลับผิดรูปแบบ (ลองทำให้ใช้งานได้ใหม่)'); }
  if (!j.ok) throw new Error(j.error || 'ตัวกลางดึงไม่ได้');
  return j;
}

const LAZY = ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-url', 'data-echo', 'data-cfsrc', 'src'];
const JUNK = /(logo|avatar|icon|banner|sprite|emoji|favicon|loading|spinner|placeholder|\/ads?\/|button)/i;

function extractImages(doc, html, base) {
  const out = [], seen = {};
  const add = (u) => {
    if (!u) return;
    u = u.trim();
    if (!u || /^data:/i.test(u) || /\.(svg|gif)(\?|$)/i.test(u) || JUNK.test(u)) return;
    try { u = new URL(u, base).href; } catch (e) { return; }
    if (!/^https?:/.test(u) || seen[u]) return;
    seen[u] = 1;
    out.push(u);
  };
  doc.querySelectorAll('img').forEach((img) => {
    let u = '';
    for (const a of LAZY) { const v = img.getAttribute(a); if (v && !/^data:/i.test(v.trim())) { u = v; break; } }
    if (!u) { const ss = img.getAttribute('data-srcset') || img.getAttribute('srcset'); if (ss) u = ss.trim().split(/\s+/)[0]; }
    const w = parseInt(img.getAttribute('width') || '0', 10), h = parseInt(img.getAttribute('height') || '0', 10);
    if ((w && w < 200) || (h && h < 150)) return;
    add(u);
  });
  if (out.length < 3) {
    // บางเว็บเก็บรายการภาพไว้ในสคริปต์
    const re = /https?:\\?\/\\?\/[^"'\s<>()]+?\.(?:jpe?g|png|webp)(?:\?[^"'\s<>()]*)?/gi;
    (html.match(re) || []).forEach((m) => add(m.replace(/\\\//g, '/')));
  }
  return out;
}

function findNext(doc, base) {
  const rel = doc.querySelector('a[rel~="next"][href]');
  const abs = (h) => { try { return new URL(h, base).href; } catch (e) { return ''; } };
  if (rel) return abs(rel.getAttribute('href'));
  const re = /(next|ถัดไป|ต่อไป|ตอนต่อ|下一|下一章|下一话|下一話|다음|次へ|次の話)/i, bad = /(prev|ก่อน|ย้อน|上一|이전|前の)/i;
  const here = base.split('#')[0];
  for (const a of doc.querySelectorAll('a[href]')) {
    const t = (a.textContent || '') + ' ' + (a.getAttribute('title') || '') + ' ' + (a.getAttribute('class') || '') + ' ' +
      (a.id || '') + ' ' + (a.getAttribute('aria-label') || '');
    if (!re.test(t) || bad.test(t)) continue;
    const h = abs(a.getAttribute('href'));
    if (/^https?:/.test(h) && h.split('#')[0] !== here) return h;
  }
  return '';
}

function seriesTitle(t, fallback) {
  let s = (t || '').split(/\s[-|–—·]\s/)[0].trim();
  s = s.replace(/\s*(chapter|ch\.?|ตอนที่|ตอน|ep\.?|episode)\s*\d+.*$/i, '').trim();
  return s || (t || '').trim() || fallback;
}

async function openLink(url) {
  url = (url || '').trim();
  if (!/^https?:\/\//i.test(url)) { toast('ลิงก์ต้องขึ้นต้นด้วย http'); return; }
  if (!ls.get('proxy', '').trim()) {
    toast('ต้องตั้งค่า "ตัวกลางดึงภาพ" ก่อนจึงเปิดจากลิงก์ได้ หรือใช้วิธีเลือกภาพจากเครื่อง', 6000);
    openSettings('data');
    return;
  }
  $('url').value = url;
  toast('กำลังเปิดหน้าเว็บ…', 20000);
  let urls, next, pageTitle = '';
  try {
    const j = await proxyGet({ action: 'page', url });
    const doc = new DOMParser().parseFromString(j.html, 'text/html');
    urls = extractImages(doc, j.html, url);
    next = findNext(doc, url);
    pageTitle = (doc.title || '').trim();
  } catch (e) {
    toast('เปิดไม่ได้: ' + e.message, 7000);
    return;
  }
  if (!urls.length) { toast('ไม่เจอภาพการ์ตูนในหน้านี้ (เว็บนี้อาจโหลดภาพด้วยสคริปต์) ลองแคปหน้าจอแล้วเลือกภาพแทน', 7000); return; }
  const pages = urls.map((u, i) => ({ i, name: u, src: u, status: 'load' }));
  newChapter(pages, url, next, pageTitle);
  addHistory(url, pageTitle);
  libUpsert(seriesKeyFromUrl(url), url, seriesTitle(pageTitle, seriesKeyFromUrl(url)));
  const pr = (ls.get('prog', {}) || {})[url];
  if (pr && (pr.pg > 0 || pr.off > 0.02)) { S.restore = { pg: pr.pg, off: pr.off || 0 }; say('จะพาไปจุดที่อ่านค้างไว้นะ', 3000); }
  toast('เจอ ' + urls.length + ' ภาพ กำลังโหลด…');
  const gen = S.gen;
  let idx = 0;
  const worker = async () => {
    while (idx < pages.length && gen === S.gen) {
      const p = pages[idx++];
      try {
        const j = await proxyGet({ action: 'img', url: p.src, ref: url });
        const blob = await (await fetch('data:' + (j.mime || 'image/jpeg') + ';base64,' + j.b64)).blob();
        const bmp = await createImageBitmap(blob);
        const small = bmp.width < 300 || bmp.height < 200;
        bmp.close();
        if (gen !== S.gen) return;
        if (small) {        // ภาพเล็ก (ไอคอน/โฆษณา) ไม่ใช่หน้าการ์ตูน
          p.status = 'skip';
          if (p.el) p.el.remove();
          continue;
        }
        Object.assign(p, { blob, url: URL.createObjectURL(blob), status: 'idle' });
        showPage(p);
        setBadge(p);
        if ($('autoGo').checked && aiReady()) enqueue(p);
      } catch (e) {
        p.status = 'err';
        p.err = 'โหลดภาพไม่ได้';
        setBadge(p);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (gen !== S.gen) return;
  S.pages = S.pages.filter((p) => p.status !== 'skip');
  S.pages.forEach((p, i) => { p.i = i; if (p.el) p.el.dataset.i = i; });
  observePages();
  updatePg();
  updateInfo();
  tryRestore();
  if ($('autoGo').checked && !aiReady()) toast('โหลดภาพครบแล้ว ใส่คีย์ AI (⚙) แล้วกด ⚡ เพื่อแปล', 6000);
}

// ====================================================================== บันทึก / ส่งออก
function chapterName() {
  const t = (S.chapterTitle || $('title').value || 'MangaThai').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60);
  return t || 'MangaThai';
}
function pageBlob(p) { return p.outBlob || p.blob; }
function extOf(b) { return b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg'; }
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}
async function saveCbz() {
  const pages = S.pages.filter((p) => pageBlob(p));
  if (!pages.length) { toast('ยังไม่มีภาพให้บันทึก'); return; }
  toast('กำลังรวมไฟล์ CBZ…', 15000);
  const width = String(pages.length).length < 3 ? 3 : String(pages.length).length;
  const files = [];
  for (const [n, p] of pages.entries()) {
    const b = pageBlob(p);
    files.push({ name: String(n + 1).padStart(width, '0') + '.' + extOf(b), data: new Uint8Array(await b.arrayBuffer()) });
  }
  download(makeZip(files), chapterName() + '.cbz');
  toast('บันทึกเป็น ' + chapterName() + '.cbz แล้ว');
}
async function saveImages() {
  const done = S.pages.filter((p) => p.outBlob);
  if (!done.length) { toast('ยังไม่มีภาพที่แปลเสร็จ'); return; }
  const name = chapterName();
  const files = done.map((p) => new File([p.outBlob], name + ' ' + String(p.i + 1).padStart(3, '0') + '.jpg', { type: 'image/jpeg' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) { download(f, f.name); await sleep(350); }
}
function openSaveDialog() {
  const n = S.pages.length, ok = S.pages.filter((p) => p.outBlob).length;
  if (!n) { toast('ยังไม่ได้เปิดตอนไหน'); return; }
  $('svInfo').textContent = 'แปลแล้ว ' + ok + ' จาก ' + n + ' ภาพ (ภาพที่ยังไม่แปลจะใช้ต้นฉบับใน CBZ)';
  $('dlgSave').showModal();
}

// ====================================================================== รับภาพ/ลิงก์ที่แชร์มาจากแอปอื่น
async function receiveShared() {
  const q = new URLSearchParams(location.search);
  if (q.get('url')) { history.replaceState(null, '', location.pathname); openLink(q.get('url')); return; }
  if (!q.has('shared') || !('caches' in window)) return;
  history.replaceState(null, '', location.pathname);
  try {
    const c = await caches.open('mtt-share');
    const mr = await c.match('./share/meta');
    if (!mr) return;
    const meta = await mr.json();
    const list = [];
    for (let i = 0; i < meta.n; i++) {
      const r = await c.match('./share/' + i);
      if (r) list.push({ name: decodeURIComponent(r.headers.get('X-Name') || ('ภาพ ' + (i + 1))), blob: await r.blob() });
    }
    for (const k of await c.keys()) await c.delete(k);
    if (list.length) { loadBlobs(list); return; }
    const link = ((meta.url || '') + ' ' + (meta.text || '')).match(/https?:\/\/\S+/);
    if (link) openLink(link[0]);
  } catch (e) { toast('รับของที่แชร์มาไม่ได้'); }
}
