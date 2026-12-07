/* MangaThai: ตัวเรียก AI (Claude / รูปแบบ OpenAI) และตัวช่วยกรองคำ ใช้ร่วมกัน
 * แหล่งเดียวใช้ร่วมกันทั้งเว็บแอปและส่วนขยาย ห้ามแก้สำเนาใน docs/ หรือ extension/ โดยตรง
 * แก้ที่ shared/aicall.js แล้วรัน `node tools/sync-shared.js` (CI ตรวจว่าตรงกัน) */
'use strict';

class AiErr extends Error {
  constructor(msg, kind) { super(msg); this.kind = kind; }   // kind: quota busy key model net other
}

function label(ep) { return provider(ep.provider).name.replace(/ \(.*\)$/, '') + ' ' + ep.model; }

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

async function callClaude(ep, sys, user, b64, temp, meta) {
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
    const cj = JSON.parse(txt), cu = cj.usage;
    if (meta && cu) meta.usage = { i: (cu.input_tokens || 0) + (cu.cache_creation_input_tokens || 0) + (cu.cache_read_input_tokens || 0), o: cu.output_tokens || 0 };
    return (cj.content || []).filter((p) => p.type === 'text').map((p) => p.text).join('');
  }
  throw new AiErr('Claude ตอบกลับผิดพลาด', 'other');
}

async function callOpenAi(ep, sys, user, b64, temp, meta) {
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
    const oj = JSON.parse(txt), m = oj.choices[0].message.content;
    if (meta && oj.usage) meta.usage = { i: oj.usage.prompt_tokens || 0, o: oj.usage.completion_tokens || 0 };
    return Array.isArray(m) ? m.map((p) => p.text || '').join('') : (m || '');
  }
  throw new AiErr(label(ep) + ' ตอบกลับผิดพลาด', 'other');
}

function parseJson(raw) {
  let t = (raw || '').trim().replace(/^```[a-zA-Z]*/, '').replace(/```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new AiErr('อ่านคำตอบ AI ไม่ได้', 'other');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new AiErr('อ่านคำตอบ AI ไม่ได้', 'other'); }
}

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

function epKey(ep) { return ep.provider + '/' + ep.model + '/' + (ep.key || '').slice(-6); }
