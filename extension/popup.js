/* MangaThai popup — ตั้งค่าและสั่งแปล (ใช้ GENRES/PROVIDERS/STYLES จาก engine.js) */
'use strict';
var FONT_OPTS = [
  ['itim', 'การ์ตูน (Itim)'], ['mali', 'ลายมือ (Mali)'], ['default', 'มาตรฐาน'],
  ['sarabun', 'อ่านง่าย (Sarabun)'], ['kanit', 'โมเดิร์นหนา (Kanit)'], ['mitr', 'นุ่ม (Mitr)'],
  ['charm', 'ลายมือจีน (Charmonman)']
];
var $ = function (id) { return document.getElementById(id); };
function opt(sel, val, txt) { var o = document.createElement('option'); o.value = val; o.textContent = txt; sel.appendChild(o); }

GENRES.forEach(function (g) { opt($('genre'), g.code, g.name); });
STYLES.forEach(function (s) { opt($('style'), s[0], s[1]); });
FONT_OPTS.forEach(function (f) { opt($('font'), f[0], f[1]); });

var store = {}, keys = [];

// อ่านเฉพาะค่าตั้งค่า (ไม่ดึงแคชผลแปลและสถิติมาด้วย) และตอนบันทึกก็เขียนเฉพาะค่าเหล่านี้ ไม่เขียนทับตัวนับการใช้
var SETTING_KEYS = ['keys', 'provider', 'failover', 'genre', 'strict', 'sfx', 'fab', 'style', 'font', 'auto', 'notes', 'gloss', 'banned', 'replace']
  .concat(PROVIDERS.map(function (p) { return 'key_' + p.id; }), PROVIDERS.map(function (p) { return 'model_' + p.id; }), PROVIDERS.map(function (p) { return 'base_' + p.id; }));
chrome.storage.local.get(SETTING_KEYS, function (s) {
  store = s || {};
  $('genre').value = s.genre || 'auto';
  $('style').value = s.style || 'natural';
  $('font').value = s.font || 'itim';
  $('strict').checked = !!s.strict;
  $('sfx').checked = s.sfx !== false;
  $('failover').checked = s.failover !== false;
  $('auto').checked = !!s.auto;
  $('fab').checked = s.fab !== false;
  $('notes').value = s.notes || '';
  $('gloss').value = s.gloss || '';
  $('banned').value = s.banned || '';
  $('replace').value = s.replace || '';
  if (s.gloss || s.banned || s.replace) $('gloss').closest('details').open = true;
  // คีย์หลายอัน (ย้ายจากรุ่นเก่าที่เก็บแยกตามค่าย)
  if (Array.isArray(s.keys)) keys = s.keys.map(function (e) { return { k: e.k || '', p: e.p || '', m: e.m || '' }; });
  else {
    var prim = s.provider || 'gemini';
    [prim].concat(PROVIDERS.map(function (p) { return p.id; }).filter(function (id) { return id !== prim; })).forEach(function (id) {
      if ((s['key_' + id] || '').trim()) keys.push({ k: s['key_' + id].trim(), p: id });
    });
  }
  if (!keys.length) keys.push({ k: '', p: '' });
  drawKeys();
});

function tagFor(e) {
  var id = e.p || detectProvider(e.k);
  if (!(e.k || '').trim()) return ['ยังไม่ได้ใส่คีย์', ''];
  if (!id) return ['ไม่รู้จักรูปแบบคีย์ เลือกค่ายเอง', 'bad'];
  var pv = PROVIDERS.find(function (p) { return p.id === id; });
  return ['✓ ' + pv.name.replace(/ \(.*\)$/, '') + (e.p ? ' (เลือกเอง)' : ''), 'ok'];
}
function drawKeys() {
  var box = $('keyRows');
  box.textContent = '';
  keys.forEach(function (e, i) {
    var row = document.createElement('div'); row.className = 'keyrow';
    var n = document.createElement('span'); n.className = 'n'; n.textContent = i + 1; n.title = i === 0 ? 'คีย์หลัก' : 'คีย์สำรอง';
    var input = document.createElement('input'); input.type = 'password'; input.autocomplete = 'off'; input.spellcheck = false;
    input.placeholder = i === 0 ? 'API Key หลัก' : 'API Key สำรอง'; input.value = e.k;
    var tag = document.createElement('div');
    function upd() { var t = tagFor(e); tag.className = 'tag ' + t[1]; tag.textContent = t[0]; }
    input.addEventListener('input', function () { e.k = input.value.trim(); upd(); });
    var sel = document.createElement('select'); sel.title = 'ค่ายของคีย์นี้';
    opt(sel, '', 'อัตโนมัติ');
    PROVIDERS.forEach(function (p) { opt(sel, p.id, p.name.replace(/ \(.*\)$/, '')); });
    sel.value = e.p || '';
    sel.addEventListener('change', function () { e.p = sel.value; upd(); });
    function btn(txt, title, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.title = title; b.addEventListener('click', fn); return b; }
    row.appendChild(n); row.appendChild(input); row.appendChild(sel);
    row.appendChild(btn('👁', 'แสดง/ซ่อนคีย์', function () { input.type = input.type === 'password' ? 'text' : 'password'; }));
    row.appendChild(btn('↑', 'เลื่อนขึ้น (ลองก่อน)', function () { if (i > 0) { var t = keys[i - 1]; keys[i - 1] = keys[i]; keys[i] = t; drawKeys(); } }));
    row.appendChild(btn('×', 'ลบ', function () { keys.splice(i, 1); if (!keys.length) keys.push({ k: '', p: '', m: '' }); drawKeys(); }));
    upd();
    row.appendChild(tag);
    var mi = document.createElement('input'); mi.type = 'text'; mi.autocomplete = 'off'; mi.spellcheck = false; mi.className = 'kmodel';
    mi.value = e.m || ''; mi.placeholder = 'รุ่นของคีย์นี้ (เว้นว่าง = ตามค่าย)'; mi.title = 'ตั้งรุ่นเฉพาะคีย์นี้';
    mi.addEventListener('input', function () { e.m = mi.value.trim(); });
    row.appendChild(mi);
    box.appendChild(row);
  });
}
$('addKey').addEventListener('click', function () {
  keys.push({ k: '', p: '', m: '' }); drawKeys();
  var ins = $('keyRows').querySelectorAll('input:not(.kmodel)'); ins[ins.length - 1].focus();
});

function save(cb) {
  store.keys = keys.map(function (e) { var o = { k: (e.k || '').trim(), p: e.p || '' }; if ((e.m || '').trim()) o.m = e.m.trim(); return o; }).filter(function (e) { return e.k; });
  store.genre = $('genre').value;
  store.style = $('style').value;
  store.font = $('font').value;
  store.strict = $('strict').checked;
  store.sfx = $('sfx').checked;
  store.failover = $('failover').checked;
  store.auto = $('auto').checked;
  store.fab = $('fab').checked;
  store.notes = $('notes').value;
  store.gloss = $('gloss').value;
  store.banned = $('banned').value;
  store.replace = $('replace').value;
  var out = {};
  SETTING_KEYS.forEach(function (k) { if (store[k] !== undefined) out[k] = store[k]; });
  chrome.storage.local.set(out, function () {
    // แจ้ง content ให้รับค่าใหม่ (ฟอนต์ ฯลฯ)
    chrome.tabs.query({ active: true, currentWindow: true }, function (t) {
      if (t[0]) try { chrome.tabs.sendMessage(t[0].id, { type: 'cfg', cfg: { font: store.font, auto: store.auto, fab: store.fab } }, function () { void chrome.runtime.lastError; }); } catch (e) {}
    });
    if (cb) cb();
  });
}
$('save').addEventListener('click', function () { save(function () { window.close(); }); });
$('go').addEventListener('click', function () {
  save(function () {
    chrome.tabs.query({ active: true, currentWindow: true }, function (t) {
      if (t[0]) chrome.tabs.sendMessage(t[0].id, { type: 'translatePage' });
      window.close();
    });
  });
});

// ใช้จริงวันนี้ (โทเคนที่ค่ายรายงาน × ราคาจาก pricing.js) ประมาณที่ ฿33 ต่อ $1
var FX = 33;
function bahtText(usd) { var b = usd * FX; return b >= 10 ? '฿' + Math.round(b) : b >= 1 ? '฿' + b.toFixed(1) : b >= 0.1 ? '฿' + b.toFixed(2) : (b * 100).toFixed(b * 100 >= 10 ? 0 : 1) + ' สตางค์'; }
chrome.storage.local.get('usage', function (s) {
  var u = s.usage; if (!u) return;
  function sum(b) { var n = 0, i = 0, o = 0, usd = 0, unk = 0; Object.keys(b || {}).forEach(function (k) { var x = b[k], p = k.indexOf('|'); var c = mtCostUsd(k.slice(0, p), k.slice(p + 1), x.i, x.o); n += x.n; i += x.i; o += x.o; usd += c.usd; if (!c.known) unk++; }); return { n: n, i: i, o: o, usd: usd, unk: unk }; }
  var d = u.day === (function () { var t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); })() ? sum(u.today) : sum({}), a = sum(u.total);
  if (!a.n && !u.cache) return;
  $('usage').innerHTML = '<b>ใช้จริงวันนี้</b> ' + d.n + ' ครั้ง · โทเคนเข้า ' + d.i.toLocaleString() + ' ออก ' + d.o.toLocaleString() + ' · ประมาณ <b>' + (d.usd === 0 && d.unk ? '—' : bahtText(d.usd)) + '</b><br>' +
    'ทั้งหมด ' + a.n + ' ครั้ง ประมาณ ' + (a.usd === 0 && a.unk ? '—' : bahtText(a.usd)) + ' (เทียบราคาเต็ม ถ้าใช้ชั้นฟรีไม่เสียเงินจริง' + (a.unk ? ' · รุ่นที่ไม่รู้ราคาไม่นับ' : '') + ')' +
    (u.cache ? '<br>ประหยัดได้ ' + u.cache + ' ครั้ง (ใช้คำแปลที่จำไว้) · <a href="#" id="clearCache">ล้างที่จำไว้</a>' : '');
  var cc = $('clearCache');
  if (cc) cc.addEventListener('click', function (e) { e.preventDefault(); chrome.storage.local.get('cacheIdx', function (r) { chrome.storage.local.remove((r.cacheIdx || []).concat('cacheIdx'), function () { cc.textContent = 'ล้างแล้ว'; }); }); });
});
