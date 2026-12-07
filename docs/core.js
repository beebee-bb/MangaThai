// MangaThai: ตัวช่วย กฎคำ และการเรียก AI หลายค่าย (ไม่ยุ่งกับหน้าจอ)
'use strict';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ls = {
  get(k, d) { try { const v = localStorage.getItem('mtt:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mtt:' + k, JSON.stringify(v)); } catch (e) { /* เต็ม */ } },
  del(k) { try { localStorage.removeItem('mtt:' + k); } catch (e) { /* ไม่เป็นไร */ } }
};

const S = {
  pages: [],          // {i, name, blob, url, out, outBlob, lines, status, el, img, badge}
  chapterUrl: '', nextUrl: '', chapterTitle: '',
  showOrig: false,
  queue: [], running: 0,
  cur: 0,             // หน้าที่กำลังดูอยู่ (แปลหน้าใกล้ๆ ก่อน)
  recent: [],         // บทพูดล่าสุด ให้แปลต่อเนื่อง
  paused: {},         // คีย์/รุ่นที่พักไว้ชั่วคราว
  gen: 0              // เปลี่ยนเมื่อเปิดตอนใหม่ ใช้ทิ้งงานเก่า
};

function genre(code) { return GENRES.find((g) => g.code === code) || GENRES[0]; }
function curGenre() { return ls.get('genre', 'auto'); }
function bannedFor(g) { return ls.get('banned:' + g, genre(g).banned); }
function replaceFor(g) { return ls.get('replace:' + g, genre(g).replace); }
function provider(id) { return PROVIDERS.find((p) => p.id === id) || PROVIDERS[0]; }

function seriesKeyFromUrl(u) {
  try {
    const url = new URL(u);
    const parts = [url.host];
    for (const s of url.pathname.split('/')) {
      if (!s) continue;
      if (/(chapter|ch|ep|episode|ตอน)[-_]?\d+/i.test(s) || /^\d+$/.test(s)) break;
      parts.push(s);
      if (parts.length === 3) break;
    }
    return parts.join('/');
  } catch (e) { return 'ทั่วไป'; }
}
function seriesKey() {
  const t = ($('title') && $('title').value || '').trim();
  if (t) return 'title:' + t;
  return S.chapterUrl ? seriesKeyFromUrl(S.chapterUrl) : 'ทั่วไป';
}

// ====================================================================== กฎคำ
// ====================================================================== AI หลายค่าย (คีย์หลายอัน เรียงลำดับได้)
/** รายการคีย์เรียงตามลำดับที่จะลอง: [{k, p}]  p = ค่ายที่เลือกเอง (ว่าง = ตรวจจากรูปแบบคีย์) */
function keyPool() {
  let pool = ls.get('keys', null);
  if (!Array.isArray(pool)) {
    // ย้ายจากรุ่นเก่า (คีย์แยกตามค่าย)
    pool = [];
    const prim = ls.get('provider', 'gemini');
    const order = [prim].concat(PROVIDERS.map((p) => p.id).filter((id) => id !== prim));
    for (const id of order) {
      const k = (ls.get('key:' + id, '') || '').trim();
      if (k) pool.push({ k, p: id });
    }
    if (!pool.length && ls.get('base:custom', '') && ls.get('model:custom', '')) pool.push({ k: '', p: 'custom' });
    ls.set('keys', pool);
  }
  return pool;
}
function poolProvider(e) { return e.p || detectProvider(e.k) || 'custom'; }
function usableEntry(e) {
  const id = poolProvider(e);
  if (id === 'custom') return !!ls.get('base:custom', '').trim() && !!ls.get('model:custom', '').trim();
  return !!(e.k || '').trim();
}
function aiReady() {
  if (!ls.get('aiOn', true)) return false;
  return keyPool().some(usableEntry);
}
function endpoints() {
  const out = [], seen = {};
  const failover = ls.get('failover', true);
  for (const e of keyPool()) {
    if (!usableEntry(e)) continue;
    const id = poolProvider(e), pv = provider(id);
    const base = { provider: id, key: (e.k || '').trim(), model: (e.m || '').trim() || ls.get('model:' + id, '').trim() || pv.model,
      base: ls.get('base:' + id, '').trim() || pv.base };
    const list = [base];
    if (id === 'gemini' && !e.m && base.model !== GEMINI_LITE) list.push(Object.assign({}, base, { model: GEMINI_LITE }));
    for (const ep of list) {
      const k = epKey(ep);
      if (seen[k] || (S.paused[k] || 0) > Date.now()) continue;
      seen[k] = 1;
      out.push(ep);
    }
    if (!failover && out.length) break;
  }
  return out;
}
async function post(url, headers, body) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body) });
  } catch (e) {
    throw new AiErr('เชื่อมต่อไม่ได้ (เน็ตหลุด หรือค่ายนี้ไม่ให้เรียกจากเว็บ)', 'net');
  }
  return [r.status, await r.text()];
}

async function callGemini(ep, sys, user, b64, temp, meta) {
  const parts = [];
  if (b64) parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
  parts.push({ text: user });
  const body = {
    systemInstruction: { parts: [{ text: sys }] },
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: temp, responseMimeType: 'application/json' }
  };
  const [code, txt] = await post('https://generativelanguage.googleapis.com/v1beta/models/' + ep.model + ':generateContent',
    { 'x-goog-api-key': ep.key }, body);
  check(ep, code, txt);
  const j = JSON.parse(txt);
  const um = j.usageMetadata;
  if (meta && um) meta.usage = { i: um.promptTokenCount || 0, o: (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0) };   // โทเคนที่ใช้คิดก็คิดเงินเป็นขาออก
  const c = j.candidates && j.candidates[0] && j.candidates[0].content;
  if (!c) throw new AiErr('Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)', 'other');
  return c.parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

function callAi(ep, sys, user, b64, temp, meta) {
  if (ep.provider === 'gemini') return callGemini(ep, sys, user, b64, temp, meta);
  if (ep.provider === 'claude') return callClaude(ep, sys, user, b64, temp, meta);
  return callOpenAi(ep, sys, user, b64, temp, meta);
}
/** ลองทีละค่ายตามลำดับ คืน {json, ep} */

/** ลองทีละคีย์ตามลำดับ คืน {json, ep} คีย์ที่โควต้าหมด/ผิดจะถูกพักไว้ แล้วข้ามไปคีย์ถัดไป */
async function askAi(sys, user, b64, temp, onNotice) {
  const eps = endpoints();
  if (!eps.length) throw new AiErr('ยังไม่ได้ใส่คีย์ AI (กด ⚙)', 'key');
  let last = null;
  for (const ep of eps) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const meta = {};
        const json = parseJson(await callAi(ep, sys, user, b64, temp, meta));
        if (ep !== eps[0] && last && onNotice) onNotice('ตัวหลักใช้ไม่ได้ (' + last.message + ') ตอนนี้แปลด้วย ' + label(ep));
        return { json, ep, usage: meta.usage || null };
      } catch (e) {
        last = e instanceof AiErr ? e : new AiErr(String(e.message || e), 'other');
        const k = epKey(ep);
        if (last.kind === 'busy' && attempt === 0) { if (onNotice) onNotice(last.message + ' รอสักครู่แล้วลองใหม่…'); await sleep(15000); continue; }
        if (last.kind === 'quota') S.paused[k] = Date.now() + 3600e3;
        if (last.kind === 'key' || last.kind === 'model') S.paused[k] = Date.now() + 600e3;
        break;
      }
    }
  }
  throw last;
}

function genreGuide(code) {
  if (code === 'custom') return ls.get('customGuide', '').trim() || GENRES[0].guide;
  return genre(code).guide;
}
function strictRule(code) {
  const g = genre(code), banned = bannedFor(code);
  let r = 'HARD RULE - follow the genre guide strictly for EVERY line and every character (narration and sound effects too). ';
  if (g.note) r += g.note + ' ';
  if (banned.trim()) r += 'FORBIDDEN words (never output them as pronouns or particles): ' + banned.trim() + '.';
  return r;
}

