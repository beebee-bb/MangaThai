// MangaThai เว็บแอป: ตัวเริ่มต้น และผูกปุ่มต่างๆ เข้ากับฟังก์ชันใน ui.js / reader.js / engine.js
// AI ดูภาพ หาตัวอักษร แปล แล้ววาดภาษาไทยลงในช่องคำพูดแทนของเดิม
// จัดทำโดย Suphason.w
'use strict';

let mode = 'url';          // แท็บของแผงเริ่มแปล: url | image | zip
let pending = null;        // ภาพ/ไฟล์ที่เลือกไว้รอกด "เริ่มแปล"

function setMode(m) {
  mode = m;
  document.querySelectorAll('#startPanel .tabs button').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  $('inUrl').classList.toggle('hidden', m !== 'url');
  $('inFile').classList.toggle('hidden', m === 'url');
  pending = null;
  resetDrop();
}
function resetDrop() {
  const zip = mode === 'zip';
  $('dropText').textContent = zip ? 'แตะเพื่อเลือกไฟล์ CBZ / ZIP หรือลากมาวาง' : 'แตะเพื่อเลือกภาพ หรือลากมาวาง';
  $('dropSub').textContent = zip ? 'ไฟล์ CBZ/ZIP ที่มีภาพการ์ตูนข้างใน เรียงตามชื่อไฟล์' : 'เลือกได้หลายภาพ เรียงตามชื่อไฟล์ · วางภาพจากคลิปบอร์ดด้วย Ctrl+V ก็ได้';
  $('dropIcon') && ($('dropIcon').textContent = zip ? '▤' : '▧');
  $('status').textContent = '';
}
async function choose(files) {
  const list = await filesToList(files);
  if (!list.length) { toast('ไม่พบภาพในไฟล์ที่เลือก'); return; }
  pending = list;
  $('dropText').textContent = 'เลือกแล้ว ' + list.length + ' ภาพ ✓';
  $('dropSub').textContent = 'กด "เริ่มแปลเรื่อง" ได้เลย หรือแตะเพื่อเลือกใหม่';
}
function startNow() {
  if (mode === 'url') { openLink($('url').value); return; }
  if (!pending) {
    $('status').textContent = 'กรุณาเลือกภาพหรือไฟล์ก่อน';
    (mode === 'zip' ? $('zipfile') : $('file')).click();
    return;
  }
  const list = pending;
  pending = null;
  resetDrop();
  loadBlobs(list);
}
async function openDropped(files) {
  const list = await filesToList(files);
  if (list.length) loadBlobs(list);
  else toast('ไม่พบภาพในไฟล์ที่วางมา');
}

function init() {
  // ---------- เติมตัวเลือก
  GENRES.forEach((g) => $('genre').add(new Option(g.name, g.code)));
  STYLES.forEach((s) => { $('styleSel').add(new Option(s[1], s[0])); $('sStyle').add(new Option(s[1], s[0])); });
  FONTS.forEach((f) => $('vFont').add(new Option(f[1], f[0])));
  LIB_STATUS.forEach((s) => $('lStatus').add(new Option(s[1], s[0])));
  $('genre').value = curGenre();
  $('styleSel').value = ls.get('style', 'natural');
  $('strict').checked = ls.get('strict', false);
  $('autoGo').checked = ls.get('autoGo', true);
  $('title').value = ls.get('title', '');

  // ---------- แผงเริ่มแปล
  document.querySelectorAll('#startPanel .tabs button').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
  $('drop').addEventListener('click', (e) => { e.preventDefault(); (mode === 'zip' ? $('zipfile') : $('file')).click(); });
  $('drop').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('drop').click(); } });
  $('file').onchange = () => { choose($('file').files).then(() => { $('file').value = ''; }); };
  $('zipfile').onchange = () => { choose($('zipfile').files).then(() => { $('zipfile').value = ''; }); };
  $('start').onclick = startNow;
  $('url').addEventListener('keydown', (e) => { if (e.key === 'Enter') openLink($('url').value); });
  $('keyShortcut').onclick = () => openSettings('ai');
  $('genre').onchange = () => {
    ls.set('genre', $('genre').value);
    const g = genre($('genre').value);
    if (g.code === 'custom' && !ls.get('customGuide', '')) { toast('เขียนอธิบายสำนวนที่อยากได้ในหน้าตั้งค่า'); openSettings('style'); }
    else if (S.pages.some((p) => p.status === 'ok')) toast('มีผลกับภาพที่แปลต่อจากนี้ กด ⚡ เพื่อแปลใหม่ทั้งตอน');
  };
  $('styleSel').onchange = () => ls.set('style', $('styleSel').value);
  $('strict').onchange = () => {
    ls.set('strict', $('strict').checked);
    const g = genre(curGenre());
    if ($('strict').checked && !g.banned && g.code !== 'custom') toast('แนวนี้ไม่มีคำต้องห้ามตั้งต้น ตั้งเพิ่มได้ใน ⚙ สำนวน', 5000);
  };
  $('autoGo').onchange = () => ls.set('autoGo', $('autoGo').checked);
  $('title').onchange = () => ls.set('title', $('title').value.trim());

  // ---------- ลากวาง / วางจากคลิปบอร์ด
  ['dragenter', 'dragover'].forEach((ev) => window.addEventListener(ev, (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); $('drop').classList.add('over'); }
  }));
  ['dragleave', 'drop'].forEach((ev) => window.addEventListener(ev, () => $('drop').classList.remove('over')));
  window.addEventListener('drop', (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    openDropped(e.dataTransfer.files);
  });
  window.addEventListener('paste', (e) => {
    if (/^(INPUT|TEXTAREA)$/.test((e.target.tagName || ''))) return;
    const fs = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => (f.type || '').startsWith('image/'));
    if (fs.length) { e.preventDefault(); openDropped(fs); }
  });

  // ---------- เมนู
  // กดเมนูแล้วสลับเป็น "หน้า" ทีละหน้า (ไม่เลื่อนลงหน้ายาว) ข้อมูลของแต่ละหน้ายังอยู่ครบ แค่ซ่อนหน้าอื่น
  const VIEW_OF = { home: 'home', library: 'library', history: 'history', guidePanel: 'guidePanel', install: 'install' };
  function showView(g) {
    const v = VIEW_OF[g] || 'home';
    document.querySelectorAll('main#home [data-v]').forEach((el) => el.classList.toggle('vhide', el.dataset.v !== v));
    document.querySelectorAll('#nav button').forEach((x) => x.classList.toggle('active', x.dataset.go === v));
    document.body.dataset.view = v;
    window.scrollTo({ top: 0 });
  }
  window.showView = showView;
  document.querySelectorAll('#nav button').forEach((b) => {
    b.onclick = () => {
      const g = b.dataset.go;
      if (g === 'settings') { openSettings('ai'); return; }
      showView(g);
    };
  });
  showView('home');
  $('btnSettings').onclick = () => openSettings('ai');

  // ---------- คลังหนังสือ
  $('libAdd').onclick = () => openLibEdit(null);
  $('lCancel').onclick = () => $('dlgLib').close();
  $('lSave').onclick = saveLibEdit;
  $('lDel').onclick = () => {
    if (!libEditKey || !confirm('ลบเรื่องนี้ออกจากคลัง?')) return;
    libSave(libAll().filter((b) => b.k !== libEditKey));
    $('dlgLib').close();
  };

  // ---------- หน้าอ่าน
  $('btnBack').onclick = () => history.back();
  $('btnAll').onclick = () => translateAll(false);
  $('btnOrig').onclick = () => {
    S.showOrig = !S.showOrig;
    $('btnOrig').classList.toggle('on', S.showOrig);
    $('btnOrig').textContent = S.showOrig ? '🇹🇭' : '👁';
    S.pages.forEach(showPage);
  };
  $('btnAuto').onclick = () => { if (autoRaf) stopAuto(); else startAuto(); };
  $('btnSave').onclick = openSaveDialog;
  $('btnView').onclick = () => openSettings('view');
  $('svCancel').onclick = () => $('dlgSave').close();
  $('svCbz').onclick = () => { $('dlgSave').close(); saveCbz(); };
  $('svImgs').onclick = () => { $('dlgSave').close(); saveImages(); };
  $('eCancel').onclick = closeEdit;
  $('dlgEdit').addEventListener('close', () => { if (editing) closeEdit(); });
  $('eSave').onclick = () => saveEdit(false);
  $('eReset').onclick = () => saveEdit(true);
  $('eText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveEdit(false); });

  // ---------- ตั้งค่า
  document.querySelectorAll('#stabs button').forEach((b) => { b.onclick = () => settingsTab(b.dataset.tab); });
  $('sCancel').onclick = $('sCancel2').onclick = () => $('dlg').close();
  $('sSave').onclick = saveSettings;
  $('addKey').onclick = () => { editKeys.push({ k: '', p: '', m: '' }); drawKeys(); const ins = $('keyRows').querySelectorAll('input:not(.kmodel)'); ins[ins.length - 1].focus(); };
  $('sSeries').onchange = () => { stashSeries(); showSeries($('sSeries').value); };
  $('sReset').onclick = () => { const g = genre(curGenre()); $('sBanned').value = g.banned; $('sReplace').value = g.replace; };
  $('sSync').onclick = () => { ls.set('proxy', $('sProxy').value.trim()); ls.set('proxyKey', $('sProxyKey').value.trim()); syncNow(true); };
  $('cacheClearBtn').onclick = async () => {
    if (!confirm('ล้างคำแปลที่จำไว้ทั้งหมด? (เปิดตอนเดิมอีกครั้งจะต้องเรียก AI แปลใหม่)')) return;
    await cacheClear();
    $('cacheInfo').textContent = 'ล้างแล้ว';
  };
  $('statReset').onclick = () => { if (confirm('ล้างสถิติการใช้งานทั้งหมด?')) { ls.del('stats'); renderStats(); toast('ล้างสถิติแล้ว'); } };
  $('bkSave').onclick = backupNow;
  $('bkLoad').onclick = () => $('bkFile').click();
  $('bkFile').onchange = () => { const f = $('bkFile').files[0]; $('bkFile').value = ''; if (f) restoreFrom(f); };

  // ---------- ติดตั้งเว็บแอป
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  $('btnInstall').onclick = async () => {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    if (window.matchMedia('(display-mode: standalone)').matches) { toast('ติดตั้งแล้ว เปิดจากไอคอน MangaThai ได้เลย'); return; }
    toast('กดเมนู ⋮ ของ Chrome แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก" (iPhone: Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม)', 7000);
  };
  $('apkLink').addEventListener('click', (e) => {
    if ($('apkLink').getAttribute('aria-disabled')) { e.preventDefault(); toast('ยังไม่รู้ที่อยู่ GitHub ใส่ได้ใน ⚙ ข้อมูล'); return; }
    toast('กำลังดาวน์โหลด… โหลดเสร็จแล้วแตะไฟล์ MangaThai.apk เพื่อติดตั้ง (ครั้งแรกต้องอนุญาตให้ติดตั้งจากแหล่งนี้)', 9000);
  });
  $('extLink').addEventListener('click', (e) => { if ($('extLink').getAttribute('aria-disabled')) { e.preventDefault(); toast('ยังไม่รู้ที่อยู่ GitHub ใส่ได้ใน ⚙ ข้อมูล'); } });

  // ---------- เปิดครั้งแรก: ขอคีย์ Gemini
  $('wLater').onclick = () => { ls.set('keyAsked', true); $('welcome').close(); };
  $('wSave').onclick = () => {
    const k = $('wKey').value.trim();
    if (k.length < 20) { toast('คีย์สั้นเกินไป ลองคัดลอกใหม่อีกครั้ง'); return; }
    const pool = keyPool().filter((e) => e.k !== k);
    pool.unshift({ k, p: '' });
    ls.set('keys', pool); ls.set('aiOn', true); ls.set('keyAsked', true);
    S.paused = {};
    $('welcome').close();
    renderKeyCount();
    toast('บันทึกคีย์ ' + (provider(detectProvider(k) || 'gemini').name.replace(/ \(.*\)$/, '')) + ' แล้ว เลือกภาพการ์ตูนเพื่อเริ่มแปลได้เลย');
  };
  if (!aiReady() && !ls.get('keyAsked', false)) $('welcome').showModal();

  // ---------- เริ่มทำงาน
  applyViewSettings();
  initMascot();
  renderKeyCount();
  renderStats();
  renderHistory();
  renderLibrary();
  renderInstall();
  setMode('url');
  if (!ls.get('proxy', '').trim()) $('proxyNote').classList.remove('hidden');
  else $('proxyNote').textContent = 'วางลิงก์ตอนการ์ตูนแล้วกด "เริ่มแปลเรื่อง" ระบบจะดึงภาพและแปลให้ทั้งตอน';

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  setTimeout(() => syncNow(false), 1500);
  setTimeout(() => cachePrune(3000, 120), 4000);
  setTimeout(() => { if (!ls.get('hello:' + todayStr(), false)) { ls.set('hello:' + todayStr(), true); say('ยินดีต้อนรับกลับมานะ ✦'); } }, 1800);
  receiveShared();
}

init();
