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
function words(list) { return (list || '').split(/[\s,]+/).filter(Boolean); }

function mask(s, keep, except) {
  let out = s;
  for (const w of PROTECT) {
    if (except.includes(w) || !out.includes(w)) continue;
    out = out.split(w).join('' + String.fromCharCode(0xE100 + keep.length) + '');
    keep.push(w);
  }
  return out;
}
function unmask(s, keep) {
  let out = s;
  keep.forEach((w, i) => { out = out.split('' + String.fromCharCode(0xE100 + i) + '').join(w); });
  return out;
}
function findBanned(th, list) {
  if (!th) return [];
  const ws = words(list);
  const m = mask(th, [], ws);
  return ws.filter((w) => m.includes(w));
}
function applyReplace(th, rules) {
  if (!th || !rules || !rules.trim()) return th;
  const pairs = [];
  for (const line of rules.split('\n')) {
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const a = line.slice(0, eq).trim(), b = line.slice(eq + 1).trim();
    if (a) pairs.push([a, b]);
  }
  if (!pairs.length) return th;
  pairs.sort((x, y) => y[0].length - x[0].length);
  const keep = [];
  let s = mask(th, keep, pairs.map((p) => p[0]));
  const done = [];
  for (const [a, b] of pairs) {
    if (!s.includes(a)) continue;
    s = s.split(a).join('' + String.fromCharCode(0xE100 + done.length) + '');
    done.push(b);
  }
  done.forEach((b, i) => { s = s.split('' + String.fromCharCode(0xE100 + i) + '').join(b); });
  s = s.split('เจ้าเจ้า').join('เจ้า').split('ขอรับขอรับ').join('ขอรับ');
  return unmask(s, keep);
}


// ====================================================================== AI หลายค่าย (คีย์หลายอัน เรียงลำดับได้)
class AiErr extends Error {
  constructor(msg, kind) { super(msg); this.kind = kind; }   // kind: quota busy key model net other
}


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
function epKey(ep) { return ep.provider + '/' + ep.model + '/' + (ep.key || '').slice(-6); }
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
function label(ep) { return provider(ep.provider).name.replace(/ \(.*\)$/, '') + ' ' + ep.model; }
async function post(url, headers, body) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body) });
  } catch (e) {
    throw new AiErr('เชื่อมต่อไม่ได้ (เน็ตหลุด หรือค่ายนี้ไม่ให้เรียกจากเว็บ)', 'net');
  }
  return [r.status, await r.text()];
}

function check(ep, code, txt) {
  if (code === 200) return;
  const low = txt.toLowerCase();
  const who = provider(ep.provider).name.replace(/ \(.*\)$/, '');
  if (code === 429 || code === 402) {
    const daily = code === 402 || low.includes('per day') || txt.includes('PerDay') || low.includes('insufficient_quota') ||
      low.includes('credit') || low.includes('billing');
    throw new AiErr(daily ? who + ' ใช้ครบโควต้า/เครดิตหมด' : who + ' ส่งถี่เกินไป', daily ? 'quota' : 'busy');
  }
  if (code === 529 || code === 503 || code === 502) throw new AiErr(who + ' ระบบไม่ว่าง', 'busy');
  if (code === 401 || code === 403 || (code === 400 && (txt.includes('API_KEY') || low.includes('api key'))))
    throw new AiErr('คีย์ ' + who + ' ไม่ถูกต้อง', 'key');
  if (code === 404) throw new AiErr('ไม่พบโมเดล ' + ep.model + ' ของ ' + who, 'model');
  if (code === 400 && (low.includes('image') || low.includes('vision'))) throw new AiErr('รุ่น ' + ep.model + ' ดูภาพไม่ได้', 'model');
  throw new AiErr(who + ' ตอบกลับ ' + code, 'other');
}

async function callGemini(ep, sys, user, b64, temp) {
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
  const c = j.candidates && j.candidates[0] && j.candidates[0].content;
  if (!c) throw new AiErr('Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)', 'other');
  return c.parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

async function callClaude(ep, sys, user, b64, temp) {
  let useTemp = true;
  for (let a = 0; a < 2; a++) {
    const content = [];
    if (b64) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } });
    content.push({ type: 'text', text: user });
    const body = { model: ep.model, max_tokens: 4096, system: sys, messages: [{ role: 'user', content }] };
    if (useTemp) body.temperature = Math.min(1, temp);
    const [code, txt] = await post('https://api.anthropic.com/v1/messages', {
      'x-api-key': ep.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'
    }, body);
    if (code === 400 && useTemp && txt.includes('temperature')) { useTemp = false; continue; }
    check(ep, code, txt);
    return (JSON.parse(txt).content || []).filter((p) => p.type === 'text').map((p) => p.text).join('');
  }
  throw new AiErr('Claude ตอบกลับผิดพลาด', 'other');
}

async function callOpenAi(ep, sys, user, b64, temp) {
  if (!ep.base) throw new AiErr('ยังไม่ได้ใส่ที่อยู่ API', 'key');
  let useTemp = true, useJson = true;
  for (let a = 0; a < 3; a++) {
    const content = [{ type: 'text', text: user }];
    if (b64) content.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } });
    const body = { model: ep.model, messages: [{ role: 'system', content: sys }, { role: 'user', content }] };
    if (useTemp) body.temperature = temp;
    if (useJson) body.response_format = { type: 'json_object' };
    const h = {};
    if (ep.key) h.Authorization = 'Bearer ' + ep.key;
    if (ep.provider === 'openrouter') h['X-Title'] = 'MangaThai';
    const [code, txt] = await post(ep.base.replace(/\/$/, '') + '/chat/completions', h, body);
    if (code === 400 || code === 422) {
      const low = txt.toLowerCase();
      if (useTemp && low.includes('temperature')) { useTemp = false; continue; }
      if (useJson && (low.includes('response_format') || low.includes('json'))) { useJson = false; continue; }
    }
    check(ep, code, txt);
    const m = JSON.parse(txt).choices[0].message.content;
    return Array.isArray(m) ? m.map((p) => p.text || '').join('') : (m || '');
  }
  throw new AiErr(label(ep) + ' ตอบกลับผิดพลาด', 'other');
}


function callAi(ep, sys, user, b64, temp) {
  if (ep.provider === 'gemini') return callGemini(ep, sys, user, b64, temp);
  if (ep.provider === 'claude') return callClaude(ep, sys, user, b64, temp);
  return callOpenAi(ep, sys, user, b64, temp);
}
function parseJson(raw) {
  let t = (raw || '').trim().replace(/^```[a-zA-Z]*/, '').replace(/```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new AiErr('อ่านคำตอบ AI ไม่ได้', 'other');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new AiErr('อ่านคำตอบ AI ไม่ได้', 'other'); }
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
        const json = parseJson(await callAi(ep, sys, user, b64, temp));
        if (ep !== eps[0] && last && onNotice) onNotice('ตัวหลักใช้ไม่ได้ (' + last.message + ') ตอนนี้แปลด้วย ' + label(ep));
        return { json, ep };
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

