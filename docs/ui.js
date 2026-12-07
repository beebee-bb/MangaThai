// MangaThai: หน้าจอหลัก (toast, น้องมาสคอต, หน้าแรก, คลังหนังสือ, ตั้งค่า, ดาวน์โหลด)
'use strict';

// ====================================================================== toast
let toastTimer = null;
function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms || 3800);
}

// ====================================================================== น้องมาสคอต (LivingMascot จาก Developer Pack)
let pet = null, petSync = 0, bubbleTimer = 0;
const mascotDefault = () => (window.innerWidth < 800 ? 84 : 110);
const PET_TALK = [
  'ไปอ่านมังงะกันเถอะ~', 'วันนี้อยากอ่านเรื่องไหนดี?', 'น้องช่วยแปลให้เองนะ ✦', 'พักสายตาบ้างนะ',
  'ลองกดค้างที่คำแปลเพื่อแก้คำได้นะ', 'ใส่คีย์สำรองไว้หลายอัน โควต้าจะได้ไม่หมดกลางทาง'
];
function initMascot() {
  const root = $('mascot');
  if (pet) { pet.destroy(); pet = null; }
  if (!ls.get('mascotOn', true) || typeof LivingMascot === 'undefined') { root.classList.add('hidden'); return; }
  root.classList.remove('hidden');
  root.style.setProperty('--mw', ls.get('mascotSize', mascotDefault()) + 'px');
  pet = new LivingMascot(root, { assetBase: './mascot/' });
  mSync();
}
function mSync() {
  if (!pet) return;
  const reading = !$('reader').classList.contains('hidden');
  pet.setState(S.running + S.queue.length > 0 ? 'thinking' : (reading ? 'reading' : 'idle'));
}
function mReact(state, ms) {
  if (!pet) return;
  pet.setState(state);
  clearTimeout(petSync);
  petSync = setTimeout(mSync, ms || 2000);
}
function say(text, ms) {
  if (!pet) return;
  const b = $('bubble');
  b.textContent = text;
  b.classList.remove('hidden');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => b.classList.add('hidden'), ms || 3000);
}
(function petClicks() {
  let down = null;
  const root = $('mascot');
  root.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  root.addEventListener('click', (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    say(PET_TALK[Math.floor(Math.random() * PET_TALK.length)]);
    clearTimeout(petSync);
    petSync = setTimeout(mSync, 1900);
  });
})();

// ====================================================================== หน้าแรก: สถานะคีย์ สถิติ ประวัติ
function usableKeyCount() { return keyPool().filter(usableEntry).length; }
function renderKeyCount() {
  const n = usableKeyCount();
  $('keyCount').textContent = n;
  $('keyShortcut').classList.toggle('warn', n === 0);
  $('keyShortcut').title = n ? 'จัดการคีย์ AI (' + n + ' อัน)' : 'ยังไม่มีคีย์ AI กดเพื่อเพิ่ม';
}

function renderStats() {
  const st = loadStats();
  $('stToday').textContent = st.today.img + st.today.cache;
  $('stTotal').textContent = st.total.img + st.total.cache;
  $('stCache').textContent = st.total.cache;
  const parts = Object.entries(st.today.ai).map(([id, n]) => provider(id).name.replace(/ \(.*\)$/, '') + ' ' + n + ' ครั้ง');
  $('stAi').textContent = parts.length ? 'วันนี้เรียก AI: ' + parts.join(' · ') : 'วันนี้ยังไม่ได้เรียก AI';
  renderUsage(st);
  renderKeyStatus();
}

// ใช้จริง: โทเคนที่ AI รายงานกลับมา คูณราคาจากตารางกลาง (shared/pricing.js)
function usageRows(bucket) {
  return Object.entries((bucket && bucket.tok) || {}).map(([k, r]) => {
    const i = k.indexOf('|'), prov = k.slice(0, i), model = k.slice(i + 1);
    return { prov, model, r, c: mtCostUsd(prov, model, r.i, r.o) };
  }).sort((a, b) => b.r.n - a.r.n);
}
function renderUsage(st) {
  const box = $('stUsage');
  if (!box) return;
  const today = usageRows(st.today), all = usageRows(st.total);
  if (!all.length) { box.innerHTML = ''; return; }
  const sum = (rows) => rows.reduce((a, x) => ({ usd: a.usd + x.c.usd, unk: a.unk + (x.c.known ? 0 : 1) }), { usd: 0, unk: 0 });
  const cell = (c) => (c.free ? 'ฟรี' : c.known ? fmtBaht(c.usd) : '—');
  let h = '';
  if (today.length) {
    h += '<div class="ctwrap"><table class="costtbl usagetbl"><thead><tr><th>วันนี้ ค่าย · รุ่น</th><th>ครั้ง</th><th>โทเคนเข้า</th><th>โทเคนออก</th><th>ประมาณ</th></tr></thead><tbody>';
    for (const x of today) {
      h += '<tr><td><b>' + provider(x.prov).name.replace(/ \(.*\)$/, '') + '</b><br><small>' + x.model + '</small></td><td data-l="ครั้ง">' + x.r.n +
        '</td><td data-l="โทเคนเข้า">' + x.r.i.toLocaleString() + '</td><td data-l="โทเคนออก">' + x.r.o.toLocaleString() + '</td><td data-l="ประมาณ">' + cell(x.c) + '</td></tr>';
    }
    h += '</tbody></table></div>';
  }
  const t = sum(today), a = sum(all);
  h += '<p class="hint">ค่าใช้จ่ายเทียบราคาเต็ม: <b>วันนี้ ' + (t.usd === 0 && t.unk ? '—' : fmtBaht(t.usd)) + '</b> · ทั้งหมดตั้งแต่เริ่มนับ <b>' + (a.usd === 0 && a.unk ? '—' : fmtBaht(a.usd)) + '</b>' +
    ' · คิดจากโทเคนจริงที่ค่ายรายงาน ถ้าคีย์อยู่ในชั้นฟรี (เช่น Gemini ฟรี) จะไม่เสียเงินจริง' + (t.unk + a.unk ? ' · รุ่นที่ยังไม่รู้ราคาไม่ถูกนับ' : '') + '</p>';
  box.innerHTML = h;
}
function renderKeyStatus() {
  const box = $('stKeys');
  if (!box) return;
  const now = Date.now();
  const rows = Object.entries(S.paused || {}).filter(([, t]) => t > now).map(([k, t]) => {
    const parts = k.split('/'), prov = parts[0], tail = parts[parts.length - 1], model = parts.slice(1, -1).join('/');
    return '<li><b>' + provider(prov).name.replace(/ \(.*\)$/, '') + '</b> …' + tail + ' <small>' + model + '</small> พักอีก ' + Math.max(1, Math.round((t - now) / 60000)) + ' นาที</li>';
  });
  box.innerHTML = rows.length
    ? '<p class="hint"><b>คีย์ที่พักอยู่</b> (โควต้าเต็มหรือคีย์มีปัญหา แอปข้ามไปคีย์ถัดไปให้เอง และกลับมาลองใหม่เมื่อครบเวลา)</p><ul class="tips">' + rows.join('') + '</ul>' : '';
}

function agoText(t) {
  const m = Math.round((Date.now() - (t || 0)) / 60000);
  return m < 1 ? 'เมื่อสักครู่' : m < 60 ? m + ' นาทีที่แล้ว' : m < 1440 ? Math.round(m / 60) + ' ชม.ที่แล้ว' : Math.round(m / 1440) + ' วันที่แล้ว';
}
function progOf(url) { const p = (ls.get('prog', {}) || {})[url]; return p && p.n ? Math.min(100, Math.round(((p.pg + (p.off || 0)) / p.n) * 100)) : null; }

// รายการ "อ่านต่อ" (มาจากแอป Android ผ่านการซิงก์ หรือตอนที่เปิดจากลิงก์ในเว็บแอป)
function renderHistory() {
  const h = ls.get('history', []).filter((x) => x && /^https?:/.test(x.u || ''));
  const box = $('histList');
  box.replaceChildren();
  if (!h.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'ยังไม่มีประวัติ เปิดตอนจากลิงก์แล้วจะขึ้นที่นี่ (ซิงก์กับแอป Android ได้ใน ⚙ ข้อมูล)';
    box.appendChild(p);
    return;
  }
  h.slice(0, 8).forEach((x) => {
    const d = document.createElement('div');
    d.className = 'hist';
    const l = document.createElement('div');
    l.style.minWidth = 0;
    const b = document.createElement('b'); b.textContent = x.t || x.k;
    const s = document.createElement('small');
    const pc = progOf(x.u);
    s.textContent = agoText(x.at) + (pc != null ? ' · อ่านค้าง ' + pc + '%' : '');
    l.append(b, s);
    const go = document.createElement('span');
    go.className = 'pct'; go.textContent = 'อ่านต่อ ›';
    d.append(l, go);
    d.onclick = () => openLink(x.u);
    box.appendChild(d);
  });
}
function addHistory(url, title) {
  const k = seriesKeyFromUrl(url);
  const h = ls.get('history', []).filter((x) => x && x.k !== k);
  h.unshift({ k, u: url, t: title || k, at: Date.now() });
  ls.set('history', h.slice(0, 20));
  renderHistory();
}

// ====================================================================== คลังหนังสือ
let libFilter = 'all', libEditKey = null;
const statusName = (s) => (LIB_STATUS.find((x) => x[0] === s) || LIB_STATUS[0])[1];
function libAll() { return ls.get('lib', []).filter((b) => b && b.k); }
function libSave(a) { ls.set('lib', a); renderLibrary(); }
function libUpsert(k, url, title) {
  const a = libAll(), now = Date.now();
  const cur = a.find((b) => b.k === k);
  if (cur) { cur.u = url || cur.u; if (title && title.trim()) cur.t = cur.t || title.trim(); cur.at = now; }
  else a.unshift({ k, u: url || '', t: (title || k).trim(), st: 'reading', at: now, added: now });
  libSave(a);
}
function renderLibrary() {
  const all = libAll();
  const chips = $('libChips');
  chips.replaceChildren();
  [['all', 'ทั้งหมด']].concat(LIB_STATUS).forEach(([code, name]) => {
    const n = code === 'all' ? all.length : all.filter((b) => b.st === code).length;
    const c = document.createElement('button');
    c.className = 'chip' + (libFilter === code ? ' on' : '');
    c.textContent = name + ' ' + n;
    c.onclick = () => { libFilter = code; renderLibrary(); };
    chips.appendChild(c);
  });
  const box = $('libList');
  box.replaceChildren();
  const list = all.filter((b) => libFilter === 'all' || b.st === libFilter).sort((a, b) => (b.at || 0) - (a.at || 0));
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = all.length ? 'ไม่มีเรื่องในหมวดนี้' : 'ยังไม่มีเรื่องในคลัง เปิดตอนจากลิงก์แล้วจะเพิ่มให้เอง หรือกด ＋ เพิ่มเรื่อง';
    box.appendChild(p);
    return;
  }
  list.forEach((b) => {
    const d = document.createElement('div');
    d.className = 'book';
    const m = document.createElement('div');
    m.className = 'meta';
    const t = document.createElement('b');
    t.textContent = b.t || b.k;
    const st = document.createElement('span');
    st.className = 'badge-st'; st.textContent = statusName(b.st);
    t.appendChild(st);
    const s = document.createElement('small');
    const pc = b.u ? progOf(b.u) : null;
    s.textContent = (b.u ? 'อ่านล่าสุด ' + agoText(b.at) : 'ยังไม่มีลิงก์ตอน') + (pc != null ? ' · ค้างที่ ' + pc + '%' : '');
    m.append(t, s);
    const acts = document.createElement('div');
    acts.className = 'acts';
    const ed = document.createElement('button');
    ed.className = 'ghost'; ed.textContent = '✎'; ed.title = 'แก้ไข';
    ed.onclick = (e) => { e.stopPropagation(); openLibEdit(b.k); };
    acts.appendChild(ed);
    d.append(m, acts);
    d.onclick = () => { if (b.u) openLink(b.u); else openLibEdit(b.k); };
    box.appendChild(d);
  });
}
function openLibEdit(k) {
  libEditKey = k || null;
  const b = k ? libAll().find((x) => x.k === k) : null;
  $('lTitleH').textContent = b ? '✎ แก้ไขเรื่อง' : '＋ เพิ่มเรื่อง';
  $('lTitle').value = b ? (b.t || '') : '';
  $('lUrl').value = b ? (b.u || '') : '';
  $('lStatus').value = b ? b.st : 'reading';
  $('lDel').classList.toggle('hidden', !b);
  $('dlgLib').showModal();
}
function saveLibEdit() {
  const title = $('lTitle').value.trim(), url = $('lUrl').value.trim();
  if (!title && !url) { toast('ใส่ชื่อเรื่องหรือลิงก์อย่างน้อยหนึ่งอย่าง'); return; }
  if (url && !/^https?:\/\//i.test(url)) { toast('ลิงก์ต้องขึ้นต้นด้วย http'); return; }
  const a = libAll();
  let b = libEditKey ? a.find((x) => x.k === libEditKey) : null;
  if (!b) {
    const k = url ? seriesKeyFromUrl(url) : 'title:' + title;
    b = a.find((x) => x.k === k);
    if (!b) { b = { k, added: Date.now() }; a.unshift(b); }
  }
  b.t = title || b.t || b.k; b.u = url; b.st = $('lStatus').value; b.at = Date.now();
  libSave(a);
  $('dlgLib').close();
}

// ====================================================================== ดาวน์โหลด / ติดตั้ง
function repoSlug() {
  const o = (ls.get('repo', '') || '').trim();
  if (/^[\w.-]+\/[\w.-]+$/.test(o)) return o;
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? m[1] + '/' + repo : '';
}
function renderInstall() {
  const slug = repoSlug();
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  $('apkCard').classList.toggle('hidden', isIos);
  const base = 'https://github.com/' + slug + '/releases/latest/download/';
  for (const [id, file] of [['apkLink', 'MangaThai.apk'], ['extLink', 'MangaThai-extension.zip']]) {
    const a = $(id);
    if (slug) { a.href = base + file; a.removeAttribute('aria-disabled'); a.style.opacity = ''; }
    else { a.href = '#'; a.setAttribute('aria-disabled', 'true'); a.style.opacity = .5; }
  }
  $('installStatus').textContent = slug ? '' : 'ยังไม่รู้ที่อยู่ GitHub ของโปรเจกต์ ใส่ "ชื่อบัญชี/MangaThai" ได้ใน ⚙ ข้อมูล แล้วลิงก์ดาวน์โหลดจะใช้ได้';
}

// ====================================================================== ตั้งค่า
let editKeys = [], seriesEdits = {}, seriesSel = '', origView = '';
const SPEEDS = ['40', '80', '140', '220'];

function tagFor(e) {
  const id = e.p || detectProvider(e.k);
  if (!(e.k || '').trim()) return ['ยังไม่ได้ใส่คีย์', ''];
  if (!id) return ['ไม่รู้จักรูปแบบคีย์ เลือกค่ายทางขวาเอง', 'bad'];
  return ['✓ ' + provider(id).name.replace(/ \(.*\)$/, '') + (e.p ? ' (เลือกเอง)' : ''), 'ok'];
}
function drawKeys() {
  const box = $('keyRows');
  box.replaceChildren();
  editKeys.forEach((e, i) => {
    const row = document.createElement('div');
    row.className = 'keyrow';
    const n = document.createElement('span');
    n.className = 'n'; n.textContent = i + 1; n.title = i === 0 ? 'คีย์หลัก' : 'คีย์สำรอง';
    const input = document.createElement('input');
    input.type = 'password'; input.autocomplete = 'off'; input.spellcheck = false;
    input.placeholder = i === 0 ? 'API Key หลัก' : 'API Key สำรอง ' + i;
    input.value = e.k;
    const tag = document.createElement('div');
    const upd = () => { const [t, c] = tagFor(e); tag.className = 'tag ' + c; tag.textContent = t; };
    input.oninput = () => { e.k = input.value.trim(); upd(); };
    const sel = document.createElement('select');
    sel.title = 'ค่ายของคีย์นี้';
    sel.add(new Option('ตรวจอัตโนมัติ', ''));
    PROVIDERS.forEach((p) => sel.add(new Option(p.name.replace(/ \(.*\)$/, ''), p.id)));
    sel.value = e.p || '';
    sel.onchange = () => { e.p = sel.value; upd(); };
    const mk = (txt, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.title = title; b.onclick = fn; return b; };
    row.append(n, input, sel,
      mk('ดู', 'แสดง/ซ่อนคีย์', () => { input.type = input.type === 'password' ? 'text' : 'password'; }),
      mk('↑', 'เลื่อนขึ้น (ลองก่อน)', () => { if (i > 0) { [editKeys[i - 1], editKeys[i]] = [editKeys[i], editKeys[i - 1]]; drawKeys(); } }),
      mk('×', 'ลบคีย์นี้', () => { editKeys.splice(i, 1); if (!editKeys.length) editKeys.push({ k: '', p: '', m: '' }); drawKeys(); }));
    upd();
    row.appendChild(tag);
    const mi = document.createElement('input');
    mi.type = 'text'; mi.autocomplete = 'off'; mi.spellcheck = false; mi.className = 'kmodel';
    mi.value = e.m || '';
    mi.placeholder = 'รุ่นของคีย์นี้ (เว้นว่าง = ใช้รุ่นตามค่าย) เช่น claude-haiku-5-5';
    mi.title = 'ตั้งรุ่นเฉพาะคีย์นี้ ใช้ค่ายเดียวกันหลายรุ่นคู่กันได้';
    mi.oninput = () => { e.m = mi.value.trim(); };
    row.appendChild(mi);
    box.appendChild(row);
  });
}

function knownSeries() {
  const set = new Set();
  for (let i = 0; i < localStorage.length; i++) {
    const m = (localStorage.key(i) || '').match(/^mtt:(?:gloss|notes):(.+)$/);
    if (m) set.add(m[1]);
  }
  set.add(seriesKey());
  return Array.from(set);
}
function stashSeries() {
  if (!seriesSel) return;
  seriesEdits[seriesSel] = { gloss: $('sGloss').value, notes: $('sNotes').value };
}
function showSeries(sk) {
  seriesSel = sk;
  const e = seriesEdits[sk];
  $('sGloss').value = e ? e.gloss : ls.get('gloss:' + sk, '');
  $('sNotes').value = e ? e.notes : ls.get('notes:' + sk, '');
}

function settingsTab(name) {
  document.querySelectorAll('#stabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== name));
}
function viewSig() { return [$('vFont').value, $('vSize').value, $('vStroke').checked].join('|'); }

function openSettings(tab) {
  keyPool();
  editKeys = keyPool().map((e) => ({ k: e.k || '', p: e.p || '', m: e.m || '' }));
  if (!editKeys.length) editKeys.push({ k: '', p: '', m: '' });
  $('sAiOn').checked = ls.get('aiOn', true);
  $('sFail').checked = ls.get('failover', true);
  $('sConc').value = String(ls.get('conc', 2));
  drawKeys();
  const mr = $('modelRows');
  mr.replaceChildren();
  PROVIDERS.forEach((p) => {
    const r = document.createElement('div');
    r.className = 'modelrow';
    const s = document.createElement('span'); s.textContent = p.name.replace(/ \(.*\)$/, '');
    const i = document.createElement('input');
    i.id = 'model_' + p.id; i.type = 'text'; i.autocomplete = 'off'; i.value = ls.get('model:' + p.id, ''); i.placeholder = p.model || 'ต้องใส่เอง';
    r.append(s, i);
    mr.appendChild(r);
  });
  $('sBase').value = ls.get('base:custom', '');

  $('sStyle').value = ls.get('style', 'natural');
  $('sCustom').value = ls.get('customGuide', '');
  const g = curGenre();
  $('sRulesLbl').textContent = 'กฎคำของแนว: ' + genre(g).name;
  $('sBanned').value = bannedFor(g);
  $('sReplace').value = replaceFor(g);

  seriesEdits = {};
  const sel = $('sSeries');
  sel.replaceChildren();
  knownSeries().forEach((k) => sel.add(new Option(k.replace(/^title:/, ''), k)));
  sel.value = seriesKey();
  showSeries(sel.value);

  $('vFont').value = ls.get('font', 'itim');
  $('vSize').value = String(ls.get('fsize', 1));
  $('vStroke').checked = !!ls.get('stroke', false);
  $('vMode').value = ls.get('mode', 'v');
  $('vWidth').value = String(ls.get('pw', 900));
  $('vSpeed').value = String(ls.get('speed', 80));
  $('vWake').checked = ls.get('wake', true);
  $('vMascot').checked = ls.get('mascotOn', true);
  $('vMsize').value = String(ls.get('mascotSize', mascotDefault()));
  origView = viewSig();

  $('sProxy').value = ls.get('proxy', '');
  $('sProxyKey').value = ls.get('proxyKey', '');
  $('sRepo').value = ls.get('repo', '');
  cacheCount().then((n) => { $('cacheInfo').textContent = 'จำคำแปลไว้แล้ว ' + (n || 0) + ' ภาพ (เปิดตอนเดิมซ้ำไม่เสียโควต้า เก็บไม่เกิน 3,000 ภาพ / 120 วัน)'; });

  settingsTab(tab || 'ai');
  if (!$('dlg').open) $('dlg').showModal();
}

function saveSettings() {
  const pool = editKeys.map((e) => { const o = { k: (e.k || '').trim(), p: e.p || '' }; if ((e.m || '').trim()) o.m = e.m.trim(); return o; }).filter((e) => e.k || e.p === 'custom');
  ls.set('keys', pool);
  ls.set('aiOn', $('sAiOn').checked);
  ls.set('failover', $('sFail').checked);
  ls.set('conc', Number($('sConc').value));
  PROVIDERS.forEach((p) => { const i = $('model_' + p.id); if (i) ls.set('model:' + p.id, i.value.trim()); });
  ls.set('base:custom', $('sBase').value.trim());

  ls.set('style', $('sStyle').value);
  $('styleSel').value = $('sStyle').value;
  const g = curGenre();
  ls.set('banned:' + g, $('sBanned').value.trim());
  ls.set('replace:' + g, $('sReplace').value.trim());
  ls.set('customGuide', $('sCustom').value.trim());

  stashSeries();
  for (const [sk, v] of Object.entries(seriesEdits)) {
    if (v.gloss !== ls.get('gloss:' + sk, '') || v.notes !== ls.get('notes:' + sk, '')) ls.set('seriesAt:' + sk, Date.now());
    ls.set('gloss:' + sk, v.gloss);
    ls.set('notes:' + sk, v.notes);
  }

  ls.set('font', $('vFont').value);
  ls.set('fsize', Number($('vSize').value));
  ls.set('stroke', $('vStroke').checked);
  ls.set('mode', $('vMode').value);
  ls.set('pw', Number($('vWidth').value));
  ls.set('speed', Number($('vSpeed').value));
  ls.set('wake', $('vWake').checked);
  ls.set('mascotOn', $('vMascot').checked);
  ls.set('mascotSize', Number($('vMsize').value));

  ls.set('proxy', $('sProxy').value.trim());
  ls.set('proxyKey', $('sProxyKey').value.trim());
  ls.set('repo', $('sRepo').value.trim());

  S.paused = {};
  $('dlg').close();
  applyViewSettings();
  initMascot();
  renderKeyCount();
  renderInstall();
  if (viewSig() !== origView && S.pages.some((p) => p.lines)) { toast('กำลังวาดคำแปลใหม่ตามฟอนต์ที่เลือก…'); rerenderAll(); }
  else toast(aiReady() ? 'บันทึกแล้ว ใช้คีย์ AI ' + usableKeyCount() + ' อัน' : 'บันทึกแล้ว (ยังไม่มีคีย์ AI)');
}

// ====================================================================== สำรอง / กู้คืน
function secretKey(k) { return k === 'mtt:keys' || k === 'mtt:proxyKey' || /^mtt:key:/.test(k); }
function backupNow() {
  const withKeys = $('bkKeys').checked, data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('mtt:') && (withKeys || !secretKey(k))) data[k] = localStorage.getItem(k);
  }
  const blob = new Blob([JSON.stringify({ app: 'MangaThai', v: 1, at: Date.now(), keys: withKeys, data })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'MangaThai-backup-' + todayStr() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('สำรองข้อมูลแล้ว' + (withKeys ? ' (มีคีย์ AI อยู่ในไฟล์ เก็บให้ดี)' : ' (ไม่มีคีย์ AI)'));
}
async function restoreFrom(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch (e) { toast('อ่านไฟล์สำรองไม่ได้'); return; }
  if (!j || j.app !== 'MangaThai' || !j.data) { toast('นี่ไม่ใช่ไฟล์สำรองของ MangaThai'); return; }
  const keys = Object.keys(j.data).filter((k) => k.startsWith('mtt:'));
  if (!confirm('กู้คืนข้อมูล ' + keys.length + ' รายการ (ข้อมูลเดิมที่ชื่อซ้ำจะถูกแทนที่) ดำเนินการต่อไหม?')) return;
  keys.forEach((k) => { try { localStorage.setItem(k, j.data[k]); } catch (e) { /* เต็ม */ } });
  toast('กู้คืนแล้ว กำลังโหลดใหม่…');
  setTimeout(() => location.reload(), 900);
}

// ====================================================================== ซิงก์กับชีท (ผ่าน Apps Script ตัวเดียวกับตัวกลาง)
async function syncNow(manual) {
  const base = ls.get('proxy', '').trim();
  if (!base) { if (manual) toast('ใส่ลิงก์ตัวกลาง (Apps Script) ก่อน'); return; }
  if (!manual && Date.now() - ls.get('syncAt', 0) < 120000) return;
  ls.set('syncAt', Date.now());
  const series = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    const m = k && k.match(/^mtt:(gloss|notes):(.+)$/);
    if (m) series[m[2]] = { gloss: ls.get('gloss:' + m[2], ''), notes: ls.get('notes:' + m[2], ''), at: ls.get('seriesAt:' + m[2], 0) };
  }
  const body = { action: 'sync', key: ls.get('proxyKey', '').trim(), data: { history: ls.get('history', []), series } };
  try {
    const r = await fetch(base, { method: 'POST', body: JSON.stringify(body) });   // text/plain: ไม่ต้องขออนุญาตข้ามเว็บก่อน
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('ตัวกลางยังไม่รองรับการซิงก์ (วางโค้ด Code.gs ใหม่แล้วทำให้ใช้งานได้อีกครั้ง)'); }
    if (!j.ok) throw new Error(j.error || 'ซิงก์ไม่สำเร็จ');
    let got = 0;
    for (const [sk, v] of Object.entries(j.data.series || {})) {
      if (!v) continue;
      const local = ls.get('seriesAt:' + sk, -1);
      if ((v.at || 0) > local || local === -1) {
        ls.set('gloss:' + sk, v.gloss || ''); ls.set('notes:' + sk, v.notes || ''); ls.set('seriesAt:' + sk, v.at || 0);
        got++;
      }
    }
    if (Array.isArray(j.data.history)) ls.set('history', j.data.history);
    renderHistory();
    if (manual) toast(got ? 'ซิงก์แล้ว ได้ข้อมูลใหม่ ' + got + ' เรื่อง' : 'ซิงก์แล้ว');
  } catch (e) {
    if (manual) toast('ซิงก์ไม่ได้: ' + e.message, 6000);
  }
}
