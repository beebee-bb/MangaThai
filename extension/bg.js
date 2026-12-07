/* MangaThai — background service worker: โหลดคอนฟิก, เรียก AI แปล, ดึงรูปข้ามโดเมน */
'use strict';
importScripts('catalog.js', 'aicall.js', 'engine.js');

// บันทึกโทเคนที่ AI รายงานกลับมา (วันนี้ + ทั้งหมด ต่อ ค่าย|รุ่น) ต่อคิวเพื่อไม่ให้เขียนทับกันตอนแปลหลายรูปพร้อมกัน
let usageQ = Promise.resolve();
function dayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
self.mttUsageHook = (ep, u) => {
  usageQ = usageQ.then(async () => {
    const st = (await chrome.storage.local.get('usage')).usage || {};
    if (st.day !== dayStr()) { st.day = dayStr(); st.today = {}; }
    st.today = st.today || {}; st.total = st.total || {};
    const k = ep.provider + '|' + ep.model;
    for (const b of [st.today, st.total]) { const r = b[k] || (b[k] = { n: 0, i: 0, o: 0 }); r.n++; r.i += u.i; r.o += u.o; }
    await chrome.storage.local.set({ usage: st });
  }).catch(() => {});
};

const PIDS = ['gemini', 'openai', 'claude', 'openrouter', 'deepseek', 'groq', 'xai', 'custom'];

// คีย์ค่าตั้งค่าทั้งหมด (ไม่รวมแคชผลแปลและสถิติ จะได้ไม่ต้องอ่านก้อนใหญ่ทุกครั้ง)
const SETTING_KEYS = ['keys', 'provider', 'failover', 'genre', 'strict', 'sfx', 'fab', 'style', 'font', 'auto', 'notes', 'gloss', 'banned', 'replace']
  .concat(PIDS.map(id => 'key_' + id), PIDS.map(id => 'model_' + id), PIDS.map(id => 'base_' + id));

// แคชผลแปลต่อภาพ: ภาพเดิม + ตั้งค่าเดิม = ไม่ต้องเรียก AI ซ้ำ (ไม่เสียเงิน/โควตาซ้ำ) เก็บล่าสุด 200 ภาพ
const CACHE_MAX = 200;
function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function cacheKey(b64, cfg) {
  return 'c:' + fnv(b64) + b64.length.toString(36) + ':' + fnv([cfg.genre, cfg.style, cfg.strict ? 1 : 0, cfg.sfx === false ? 0 : 1, cfg.gloss || '', cfg.banned == null ? '' : cfg.banned, cfg.replace == null ? '' : cfg.replace].join('|'));
}
let cacheQ = Promise.resolve();
function cachePut(k, data) {
  cacheQ = cacheQ.then(async () => {
    const idx = (await chrome.storage.local.get('cacheIdx')).cacheIdx || [];
    const next = idx.filter(x => x !== k); next.push(k);
    const drop = next.length > CACHE_MAX ? next.splice(0, next.length - CACHE_MAX) : [];
    await chrome.storage.local.set({ [k]: data, cacheIdx: next });
    if (drop.length) await chrome.storage.local.remove(drop);
  }).catch(() => {});
}
function cacheHitCount() {
  usageQ = usageQ.then(async () => {
    const st = (await chrome.storage.local.get('usage')).usage || {};
    st.cache = (st.cache || 0) + 1;
    await chrome.storage.local.set({ usage: st });
  }).catch(() => {});
}

async function loadCfg() {
  const s = await chrome.storage.local.get(SETTING_KEYS);
  const keys = {}, models = {}, bases = {};
  for (const id of PIDS) {
    keys[id] = s['key_' + id] || '';
    models[id] = s['model_' + id] || '';
    bases[id] = s['base_' + id] || '';
  }
  // คีย์หลายอัน เรียงลำดับ [{k, p}] (ย้ายจากรุ่นเก่าที่เก็บคีย์แยกตามค่าย)
  let pool = Array.isArray(s.keys) ? s.keys : null;
  if (!pool) {
    const prim = s.provider || 'gemini';
    pool = [prim].concat(PIDS.filter(id => id !== prim)).map(id => ({ k: (keys[id] || '').trim(), p: id })).filter(e => e.k);
  }
  return {
    pool,
    provider: s.provider || 'gemini',
    failover: s.failover !== false,
    keys, models, bases,
    genre: s.genre || 'auto',
    strict: !!s.strict,
    sfx: s.sfx !== false,
    fab: s.fab !== false,
    style: s.style || 'natural',
    font: s.font || 'itim',
    auto: !!s.auto,
    notes: s.notes || '',
    gloss: s.gloss || '',
    banned: s.banned ? s.banned : null,      // null = ใช้ตามแนวเรื่อง
    replace: s.replace ? s.replace : null
  };
}

// ดึงรูป -> base64 (ไม่มี prefix) ใช้ host_permissions เลี่ยง CORS
async function fetchB64(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('โหลดรูปไม่ได้ (' + r.status + ')');
  const buf = await r.arrayBuffer();
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    try {
      if (msg.type === 'getcfg') { reply({ ok: true, cfg: await loadCfg() }); return; }
      if (msg.type === 'fetchImg') { reply({ ok: true, b64: await fetchB64(msg.url) }); return; }
      if (msg.type === 'translate') {
        const cfg = await loadCfg();
        if (msg.notes != null) cfg.notes = msg.notes;
        if (msg.gloss != null) cfg.gloss = msg.gloss;
        if (msg.recent) cfg.recent = msg.recent;
        const ck = cacheKey(msg.b64, cfg);
        const hit = (await chrome.storage.local.get(ck))[ck];
        if (hit) { cacheHitCount(); reply({ ok: true, data: hit, cached: true }); return; }
        const data = await translateImage(msg.b64, cfg);
        if (data && Array.isArray(data.lines) && data.lines.length) cachePut(ck, data);
        // เก็บ notes ล่าสุดไว้ (ต่อเนื้อเรื่อง)
        if (data.notes) chrome.storage.local.set({ notes: data.notes });
        reply({ ok: true, data });
        return;
      }
      reply({ ok: false, err: 'unknown' });
    } catch (e) {
      reply({ ok: false, err: (e && e.message) || String(e), kind: e && e.kind });
    }
  })();
  return true;   // async reply
});

// คลิกไอคอนส่วนขยาย = สั่ง content แปลหน้าปัจจุบัน
chrome.action.onClicked.addListener((tab) => {
  if (tab && tab.id) chrome.tabs.sendMessage(tab.id, { type: 'translatePage' }).catch(() => {});
});
