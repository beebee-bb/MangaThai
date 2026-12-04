/**
 * ตัวกลางของ MangaThai (Google Apps Script) ทำ 2 อย่าง
 * 1. ดึงหน้าเว็บการ์ตูนและภาพให้เว็บแอป (เบราว์เซอร์ดึงภาพจากเว็บอื่นเองไม่ได้)
 * 2. ซิงก์ประวัติการอ่าน รายชื่อคำเฉพาะ และความจำของ AI ระหว่างแอป Android กับเว็บแอป
 *    ข้อมูลเก็บในชีท "MangaThai ซิงก์ข้อมูล" ใน Google Drive ของคุณ (สร้างให้เองครั้งแรก)
 *
 * วิธีติดตั้ง
 * 1. เปิด https://script.google.com กด "โปรเจ็กต์ใหม่" ลบโค้ดเดิม แล้ววางโค้ดนี้ทั้งหมด
 * 2. (ไม่บังคับ) ตั้งรหัสลับในบรรทัด SECRET ด้านล่าง แล้วใส่รหัสเดียวกันในหน้าตั้งค่าของเว็บแอป
 * 3. กด "ทำให้ใช้งานได้" > "การทำให้ใช้งานได้รายการใหม่" > เลือกประเภท "เว็บแอป"
 *    - เรียกใช้งานในฐานะ: ฉัน
 *    - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน
 * 4. กดอนุญาตสิทธิ์ แล้วคัดลอก "URL ของเว็บแอป" (ลงท้ายด้วย /exec)
 *    - เว็บแอป: วางในช่อง "ตัวกลางดึงภาพ" ในหน้าตั้งค่า
 *    - แอป Android: วางในช่อง "ซิงก์กับ Google Sheet" ในหน้า AI ⚙
 * ถ้าแก้โค้ดนี้ภายหลัง ต้องกด "ทำให้ใช้งานได้ > จัดการการทำให้ใช้งานได้ > แก้ไข > เวอร์ชันใหม่" ลิงก์เดิมจึงจะได้โค้ดใหม่
 *
 * จัดทำโดย Suphason.w
 */
const SECRET = '';   // เช่น 'manga1234' (ว่างไว้ = ไม่ใช้รหัส)

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (SECRET && p.key !== SECRET) return out_({ ok: false, error: 'รหัสลับไม่ถูกต้อง' });
  if (!p.url || !/^https?:\/\//i.test(p.url)) return out_({ ok: true, hello: 'MangaThai proxy พร้อมใช้งาน' });
  try {
    const headers = { 'User-Agent': UA, 'Accept-Language': 'th,en;q=0.8' };
    if (p.ref) headers['Referer'] = p.ref;
    if (p.action === 'img') headers['Accept'] = 'image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5';
    const res = UrlFetchApp.fetch(p.url, { headers: headers, muteHttpExceptions: true, followRedirects: true });
    const code = res.getResponseCode();
    if (code >= 400) {
      const hint = (code === 403 || code === 503) ? ' (เว็บนี้อาจกันบอท ให้ใช้วิธีแคปหน้าจอแทน)' : '';
      return out_({ ok: false, error: 'เว็บตอบกลับ ' + code + hint });
    }
    if (p.action === 'img') {
      const blob = res.getBlob();
      return out_({ ok: true, mime: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) });
    }
    return out_({ ok: true, html: res.getContentText() });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------------------------------------------------------------- ซิงก์
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' }); }
  if (SECRET && body.key !== SECRET) return out_({ ok: false, error: 'รหัสลับไม่ถูกต้อง' });
  if (body.action === 'sync') {
    try { return out_(sync_(body.data || {})); } catch (err) { return out_({ ok: false, error: String(err && err.message || err) }); }
  }
  return out_({ ok: false, error: 'ไม่รู้จักคำสั่งนี้' });
}

function sheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  let ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('MangaThai ซิงก์ข้อมูล');
    props.setProperty('SHEET_ID', ss.getId());
  }
  let sh = ss.getSheetByName('ข้อมูล');
  if (!sh) {
    sh = ss.getSheets()[0];
    sh.setName('ข้อมูล');
    sh.getRange(1, 1, 1, 3).setValues([['คีย์', 'ข้อมูล (JSON)', 'อัปเดตล่าสุด']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function parse_(t) { try { return JSON.parse(t); } catch (x) { return null; } }

/** รวมข้อมูลจากเครื่องกับในชีท: ประวัติใช้ของล่าสุดของแต่ละเรื่อง, รายชื่อคำ/ความจำใช้ฉบับที่แก้ล่าสุด */
function sync_(data) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const last = sh.getLastRow();
    const rows = last > 1 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
    const map = {};
    rows.forEach((r, i) => { if (r[0]) map[r[0]] = { row: i + 2, v: parse_(r[1]) }; });
    const now = new Date();
    const put = (key, v) => {
      const vals = [[key, JSON.stringify(v), now]];
      if (map[key]) sh.getRange(map[key].row, 1, 1, 3).setValues(vals);
      else { sh.appendRow(vals[0]); map[key] = { row: sh.getLastRow(), v }; }
      map[key].v = v;
    };

    const byK = {};
    ((map.history && map.history.v) || []).concat(data.history || []).forEach((h) => {
      if (h && h.k && (!byK[h.k] || (h.at || 0) > (byK[h.k].at || 0))) byK[h.k] = h;
    });
    const hist = Object.keys(byK).map((k) => byK[k]).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 50);
    if (JSON.stringify(hist) !== JSON.stringify((map.history && map.history.v) || [])) put('history', hist);

    const series = {};
    Object.keys(map).forEach((k) => { if (k.indexOf('s:') === 0 && map[k].v) series[k.slice(2)] = map[k].v; });
    Object.keys(data.series || {}).forEach((sk) => {
      const v = data.series[sk], cur = series[sk];
      if (!v) return;
      if (!cur || (v.at || 0) > (cur.at || 0)) { series[sk] = v; put('s:' + sk, v); }
    });
    return { ok: true, data: { history: hist, series } };
  } finally {
    lock.releaseLock();
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
