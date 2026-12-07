/* MangaThai — background service worker: โหลดคอนฟิก, เรียก AI แปล, ดึงรูปข้ามโดเมน */
'use strict';
importScripts('engine.js');

const PIDS = ['gemini', 'openai', 'claude', 'openrouter', 'deepseek', 'groq', 'xai', 'custom'];

async function loadCfg() {
  const s = await chrome.storage.local.get(null);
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
    gloss: s.gloss || ''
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
        const data = await translateImage(msg.b64, cfg);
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
